// Checks that Wage Desk's network, manifest, actions, engine and page work together.
// Run from this folder:
//   node --test "tests/*.test.mjs"
// (Quote the glob: Node 22 does not accept a bare folder.)
// These tests use the real runtime and the real page code, with a scripted model, and
// call no LLM provider. The amounts are checked against numbers worked out by hand.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const NETWORK_NAME = "wage_desk";
const FRONT_AGENT = "wage_desk_guide";
const READ_ACTION = "get_wage_desk_state";
const WRITE_ACTION = "set_worker_profile";
const COMPUTE_ACTION = "compute_entitlements";
const LETTER_ACTION = "draft_correction_letter";
const BASE = "http://127.0.0.1:8090";
// Most characters one model call may send: the system prompt and every tool definition.
const CALL_BUDGET = 16000;

// The page script touches the DOM when it loads, so give it a stand-in first. It knows
// the ids in index.html, so a mistyped id fails instead of passing silently.
const PAGE_HTML = await readFile(new URL("../index.html", import.meta.url), "utf8");
globalThis.document = StubDocument.fromHtml(PAGE_HTML, `${BASE}/`);
const { App } = await import("../script.js");
const { registerActions } = await import("../site-actions.js");
const { registerActions: registerBridgeActions } = await import("../bridge/bridge-actions.js");
const { AssistantMount } = await import("../site.js");
const { computeEntitlements, validateProfile, buildLetter } = await import("../wage-engine.js");
const { RULES } = await import("../wage-rules.js");

// Pin the clock, so the answer does not depend on the day the test runs.
App.fixedNow = "2026-12-14T09:00:00";
// The page reads its form. The stand-in returns "" for every field, so the page falls
// back to the defaults a visitor first sees: 5+ staff, 10,000 won, 20 hours, 4 days,
// 8 months, no unused leave, no probation.
App.page.start();

/**
 * Drives the published bundle the way the browser would.
 */
class DeskTest {
  /**
   * Read the published network and manifest.
   *
   * :return: The config, the manifest and the parsed network.
   */
  static async load() {
    const config = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
    const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
    return {config, manifest, network: new AgentNetwork(config, NETWORK_NAME)};
  }

  /**
   * The scope the page's actions are registered under.
   */
  static scope() {
    return {base: BASE, network: NETWORK_NAME};
  }

  /**
   * A registry with the page's actions registered.
   *
   * :return: The registry.
   */
  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({register: registry.register.bind(registry, DeskTest.scope())});
    return registry;
  }

  /**
   * The runner context the engine would pass to runAgent.
   */
  static context(loaded, registry, model) {
    return {
      network: loaded.network,
      manifest: loaded.manifest,
      actions: registry,
      baseOrigin: BASE,
      displayOrigin: new URL(BASE).host,
      trace: new TraceBus(),
      isTop: true,
      frontMan: loaded.network.findFrontMan(),
      history: [],
      llm: model,
    };
  }

  /**
   * Call one website action the way the model would.
   *
   * :param name: The action name, without "website_".
   * :param args: The arguments.
   * :return: The receipt.
   */
  static async call(name, args) {
    const loaded = await DeskTest.load();
    const registry = await DeskTest.registry();
    const ctx = DeskTest.context(loaded, registry, new ScriptedModel([]));
    const spec = loaded.network.getAgentSpec(loaded.network.findFrontMan());
    const table = await buildToolTable(ctx, spec, [], null);
    const entry = table.toolByName.get(`website_${name}`);
    assert.ok(entry, `The front agent is not offered website_${name}.`);
    return dispatchToolCall(ctx, entry, args, null, []);
  }

  /**
   * The action catalog of the page's registry.
   */
  static async catalog() {
    const registry = await DeskTest.registry();
    return registry.catalog(DeskTest.scope());
  }
}

test("the published network is valid and every listed action is a local-only tool", async () => {
  const loaded = await DeskTest.load();
  const checked = validateNetwork(loaded.network);
  assert.deepEqual(checked.errors, []);
  assert.deepEqual(checked.warnings, []);
  assert.equal(loaded.manifest.networks[0].name, NETWORK_NAME);
  assert.deepEqual(loaded.manifest.actions.agentTools, [READ_ACTION, WRITE_ACTION, COMPUTE_ACTION, LETTER_ACTION]);

  const catalog = await DeskTest.catalog();
  const byName = new Map(catalog.map((entry) => [entry.name, entry]));
  for (const name of loaded.manifest.actions.agentTools) {
    assert.ok(byName.has(name), `${name} is not registered.`);
    assert.equal(byName.get(name).availability, "local-only", `${name} must be local-only to become a website_ tool.`);
  }
  assert.equal(byName.get(READ_ACTION).effect, "read");
  assert.equal(byName.get(COMPUTE_ACTION).effect, "read");
  assert.equal(byName.get(WRITE_ACTION).effect, "write");
  assert.equal(byName.get(LETTER_ACTION).effect, "write");
  // Nothing here sends, books or charges, so nothing needs a confirmation dialog.
  assert.deepEqual(Object.keys(AssistantMount.DIALOGS), []);
});

test("the assistant reads the page state through the runtime and sends a small prompt", async () => {
  const loaded = await DeskTest.load();
  const registry = await DeskTest.registry();
  const model = new ScriptedModel([{tool: `website_${READ_ACTION}`}, {text: "Here are the amounts your hours earn."}]);
  const ctx = DeskTest.context(loaded, registry, model);
  const result = await runAgent(ctx, ctx.frontMan, "What am I owed for 20 hours a week at 10,000 won in a shop with three staff?", null, []);

  assert.ok(model.toolNames(0).includes(`website_${READ_ACTION}`));
  const receipt = model.toolResults(1)[0];
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.rules.minimumWage2026, 10320);
  assert.equal(receipt.result.result.pay.monthlyTotal, 1042800);
  assert.equal(result.text.includes("amounts"), true);
  const sent = model.calls[0];
  const prompt = sent.messages[0].content.length;
  const tools = JSON.stringify(sent.tools).length;
  assert.ok(prompt + tools <= CALL_BUDGET, `One model call sends ${prompt + tools} characters, more than ${CALL_BUDGET}.`);
});

test("the default profile is computed by hand, line by line", () => {
  const result = App.page.getState().result;
  // 10,000 won against the 10,320 won minimum, over 20 worked + 4 holiday hours a week.
  assert.equal(result.minimum.hourly, 10320);
  assert.equal(result.minimum.meetsMinimum, false);
  assert.equal(result.minimum.hourlyGap, 320);
  assert.equal(result.minimum.monthlyShortfall, Math.round(320 * 24 * 4.345));
  // 20 hours × 8 ÷ 40 = 4 paid holiday hours; 4 × 10,000 = 40,000 a week.
  assert.equal(result.weeklyHoliday.holidayHours, 4);
  assert.equal(result.weeklyHoliday.weeklyPay, 40000);
  assert.equal(result.weeklyHoliday.monthlyPay, Math.round(40000 * 4.345));
  // 10,000 × 20 × 4.345 = 869,000; plus 40,000 × 4.345 = 173,800.
  assert.equal(result.pay.basePay, 869000);
  assert.equal(result.pay.monthlyTotal, 1042800);
  assert.equal(result.pay.dailyOrdinaryHours, 5);
  assert.equal(result.pay.dailyOrdinaryWage, 50000);
  // 8 months, so 8 days of leave; 8 months of service, so no severance yet.
  assert.equal(result.annualLeave.days, 8);
  assert.equal(result.annualLeave.pay, 0);
  assert.equal(result.severance.applies, false);
  assert.match(result.severance.reason, /1 year/);
});

test("the boundary cases of each rule are what the statute says", () => {
  const base = {
    workplaceSize: "five-or-more",
    hourlyWage: 10320,
    weeklyHours: 15,
    weeklyDays: 5,
    monthsService: 12,
    unusedLeaveDays: 0,
    isProbation: false,
  };
  // Just under 15 hours: no weekly holiday pay. At 15 hours: 3 paid hours.
  const under = computeEntitlements(RULES, {...base, weeklyHours: 14}, "2026-12-14");
  assert.equal(under.weeklyHoliday.applies, false);
  assert.equal(under.weeklyHoliday.monthlyPay, 0);
  const onTheLine = computeEntitlements(RULES, base, "2026-12-14");
  assert.equal(onTheLine.weeklyHoliday.applies, true);
  assert.equal(onTheLine.weeklyHoliday.holidayHours, 3);
  // 40 hours: 8 paid hours, the maximum.
  const full = computeEntitlements(RULES, {...base, weeklyHours: 40, weeklyDays: 5}, "2026-12-14");
  assert.equal(full.weeklyHoliday.holidayHours, 8);

  // Annual leave: 11 days at 11 months, 15 after a year, 16 after three, 25 at the cap.
  assert.equal(computeEntitlements(RULES, {...base, monthsService: 11}, "d").annualLeave.days, 11);
  assert.equal(computeEntitlements(RULES, {...base, monthsService: 12}, "d").annualLeave.days, 15);
  assert.equal(computeEntitlements(RULES, {...base, monthsService: 35}, "d").annualLeave.days, 15);
  assert.equal(computeEntitlements(RULES, {...base, monthsService: 36}, "d").annualLeave.days, 16);
  assert.equal(computeEntitlements(RULES, {...base, monthsService: 480}, "d").annualLeave.days, 25);

  // A workplace under 5 employees owes the weekly holiday but no annual leave.
  const smallShop = computeEntitlements(RULES, {...base, workplaceSize: "under-five"}, "d");
  assert.equal(smallShop.weeklyHoliday.applies, true);
  assert.equal(smallShop.annualLeave.applies, false);
  assert.equal(smallShop.annualLeave.days, 0);

  // Probation: 90% of the minimum for 3 months, never after.
  const probation = computeEntitlements(RULES, {...base, isProbation: true, monthsService: 2, hourlyWage: 9288}, "d");
  assert.equal(probation.minimum.hourly, 9288);
  assert.equal(probation.minimum.probationApplied, true);
  assert.equal(probation.minimum.meetsMinimum, true);
  const tooLate = computeEntitlements(RULES, {...base, isProbation: true, monthsService: 4, hourlyWage: 9288}, "d");
  assert.equal(tooLate.minimum.hourly, 10320);
  assert.equal(tooLate.minimum.probationApplied, false);
  assert.equal(tooLate.minimum.meetsMinimum, false);
});

test("severance pay matches the formula in the statute", () => {
  const profile = {
    workplaceSize: "five-or-more",
    hourlyWage: 9500,
    weeklyHours: 30,
    weeklyDays: 5,
    monthsService: 24,
    unusedLeaveDays: 0,
    isProbation: false,
  };
  const result = computeEntitlements(RULES, profile, "2026-12-14");
  // 9,500 × 30 × 4.345 = 1,238,325; holiday 6 × 9,500 = 57,000 × 4.345 = 247,665.
  assert.equal(result.pay.monthlyTotal, 1485990);
  // (1,485,990 × 3) ÷ 91 = 48,989 a day; × 30 × 730 ÷ 365.
  assert.equal(result.severance.averageDailyWage, Math.round((1485990 * 3) / 91));
  assert.equal(result.severance.serviceDays, 730);
  assert.equal(result.severance.amount, Math.round(result.severance.averageDailyWage * 30 * 2));
  // One day short of a year: no severance pay.
  const almost = computeEntitlements(RULES, {...profile, monthsService: 11}, "2026-12-14");
  assert.equal(almost.severance.applies, false);
});

test("the profile write changes the page and refuses a bad value without changing it", async () => {
  const before = App.page.getState();
  const receipt = await DeskTest.call(WRITE_ACTION, {weeklyHours: 25, hourlyWage: 10320});
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.version, before.version + 1);
  assert.equal(receipt.result.profile.weeklyHours, 25);
  // 25 hours × 8 ÷ 40 = 5 paid holiday hours, and the rate now meets the minimum.
  assert.equal(receipt.result.result.weeklyHoliday.holidayHours, 5);
  assert.equal(receipt.result.result.minimum.meetsMinimum, true);
  assert.equal(document.getElementById("card-minimum").textContent.startsWith("OK"), true);

  const afterWrite = App.page.getState();
  // Two hours over five days is not a week anyone can work: the site refuses it itself,
  // because only the site's own rule can compare the two fields.
  const refused = await DeskTest.call(WRITE_ACTION, {weeklyHours: 2, weeklyDays: 5});
  assert.equal(refused.status, "succeeded");
  assert.equal(refused.result.ok, false);
  assert.match(refused.result.reason, /days per week cannot be more than the hours/);
  const afterRefusal = App.page.getState();
  assert.equal(afterRefusal.version, afterWrite.version);
  assert.deepEqual(afterRefusal.profile, afterWrite.profile);
});

test("a what-if read changes nothing on the page", async () => {
  const before = document.snapshot();
  const receipt = await DeskTest.call(COMPUTE_ACTION, {
    workplaceSize: "under-five",
    hourlyWage: 12000,
    weeklyHours: 40,
    weeklyDays: 5,
    monthsService: 36,
    unusedLeaveDays: 3,
    isProbation: false,
  });
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.ok, true);
  // A 40-hour week in a small shop: the holiday applies, annual leave does not.
  assert.equal(receipt.result.result.weeklyHoliday.holidayHours, 8);
  assert.equal(receipt.result.result.annualLeave.applies, false);
  assert.equal(receipt.result.result.minimum.meetsMinimum, true);
  assert.deepEqual(document.snapshot(), before);
});

test("the letter is written from the numbers and asks for the difference", async () => {
  App.page.setProfile({workplaceSize: "five-or-more", hourlyWage: 10000, weeklyHours: 20, weeklyDays: 4, monthsService: 8, unusedLeaveDays: 0, isProbation: false});
  const receipt = await DeskTest.call(LETTER_ACTION, {});
  assert.equal(receipt.status, "succeeded");
  const letter = receipt.result.letter;
  assert.match(letter, /10,320원/);
  assert.match(letter, /320원 부족/);
  assert.match(letter, /주휴수당/);
  assert.match(letter, /근로기준법 제55조/);
  assert.match(letter, /법률 자문이 아닙니다/);
  assert.equal(document.getElementById("letter").hidden, false);
  assert.equal(document.getElementById("letter-text").textContent, letter);
  // The desk sends nothing, the letter holds no personal detail, and every line is Korean.
  assert.equal(/@|010-/.test(letter), false);
  assert.equal(/[A-Za-z]{4,} [A-Za-z]{3,} [A-Za-z]{3,}/.test(letter), false, "the letter must not carry an English sentence");
});

test("the bridge shares the two reads with every site and nothing else", async () => {
  const shared = [];
  await registerBridgeActions({register: (definition) => shared.push(definition)});
  assert.deepEqual(shared.map((definition) => definition.name).sort(), ["compute_entitlements", "get_rules"]);
  for (const definition of shared) {
    assert.equal(definition.effect, "read");
    assert.equal(definition.availability, "bridge");
    assert.deepEqual(definition.callerOrigins, ["*"]);
  }
  // A site on another origin gets the rule card, and an amount for its own arguments.
  const registry = new ActionRegistry();
  const scope = {base: "https://someone-else.example", network: NETWORK_NAME};
  await registerBridgeActions({register: registry.register.bind(registry, scope)});
  const entries = registry.catalog(scope);
  const rules = await registry.execute(
    registry.prepare({kind: "action", action: entries.find((entry) => entry.name === "get_rules").ref, arguments: {}}),
    async () => true,
    "test",
  );
  assert.equal(rules[0].result.minimumWage.hourly, 10320);
  assert.ok(rules[0].result.citations.length >= 8);
  const computed = await registry.execute(
    registry.prepare({
      kind: "action",
      action: entries.find((entry) => entry.name === "compute_entitlements").ref,
      arguments: {workplaceSize: "under-five", hourlyWage: 9000, weeklyHours: 16, weeklyDays: 2, monthsService: 14, unusedLeaveDays: 0, isProbation: false},
    }),
    async () => true,
    "test",
  );
  assert.equal(computed[0].result.ok, true);
  assert.equal(computed[0].result.result.weeklyHoliday.holidayHours, 3.2);
  assert.equal(computed[0].result.result.annualLeave.applies, false);
});

test("a refusal shows the site's message, and the next good value clears it", () => {
  // Two hours over five days is refused by the site's own check, so the form shows why.
  const refused = App.page.setProfile({weeklyHours: 2, weeklyDays: 5});
  assert.equal(refused.ok, false);
  assert.match(document.getElementById("form-message").textContent, /cannot be more than the hours/);
  // A value that passes leaves no stale error next to the new result.
  const accepted = App.page.setProfile({weeklyHours: 20, weeklyDays: 4});
  assert.notEqual(accepted.ok, false);
  assert.equal(document.getElementById("form-message").textContent, "");
  assert.equal(document.getElementById("card-holiday").textContent.includes("173,800"), true);
});

test("the engine refuses impossible input before anything is computed", () => {
  const bad = validateProfile({workplaceSize: "five-or-more", hourlyWage: 0, weeklyHours: 20, weeklyDays: 4, monthsService: 8, unusedLeaveDays: 0, isProbation: false});
  assert.equal(bad.ok, false);
  assert.equal(bad.field, "hourlyWage");
  const tooManyDays = validateProfile({workplaceSize: "five-or-more", hourlyWage: 10000, weeklyHours: 3, weeklyDays: 5, monthsService: 8, unusedLeaveDays: 0, isProbation: false});
  assert.equal(tooManyDays.ok, false);
  assert.equal(tooManyDays.field, "weeklyDays");
  const letterSource = buildLetter(RULES, App.page.getState().result);
  assert.match(letterSource, /\[2\] 계산 결과/);
});
