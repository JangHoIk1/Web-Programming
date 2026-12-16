// Writes wage-rules-2026.json from wage-rules.js, so the rule card other agents read can
// never drift from the rules the page computes with. Run from this folder:
//   node scripts/make_rules_json.mjs
import { writeFile } from "node:fs/promises";
import { CITATIONS, RULES, RULE_VERSION } from "../wage-rules.js";

const card = {
  ...RULES,
  ruleVersion: RULE_VERSION,
  citations: CITATIONS,
};

const target = new URL("../wage-rules-2026.json", import.meta.url);
await writeFile(target, `${JSON.stringify(card, null, 2)}\n`, "utf8");
console.log(`Wrote ${target.pathname} (rule version ${RULE_VERSION}).`);
