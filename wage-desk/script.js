// The page's own code. It owns the state a visitor edits, renders it, and exposes the
// same operations the assistant calls through site-actions.js, so the page and the
// assistant follow one set of rules.
//
// The page needs no AI key: everything it shows is computed here from wage-rules.js.
import { CITATIONS, RULES } from "./wage-rules.js";
import {
  DEFAULT_PROFILE,
  LIMITS,
  buildLetter,
  computeEntitlements,
  formatWon,
  numberOr,
  validateProfile,
} from "./wage-engine.js";

/**
 * The questions the desk answers, shown on the page and published in the network.
 * Keep this list equal to metadata.sample_queries in wage_desk.hocon.
 */
export const SAMPLE_QUERIES = [
  "I work 20 hours a week at 10,000 won an hour in a shop with 3 staff. Is my pay legal in 2026, and what am I owed each month?",
  "How much weekly holiday pay (주휴수당) does 25 hours a week earn, and how is the paid time worked out?",
  "I have worked 8 months and took none of my leave. How many annual leave days have I accrued and what are they worth?",
  "What severance pay would I get after 2 years at 9,500 won an hour, 30 hours a week?",
  "My employer says a 4-person shop owes no weekly holiday pay. Is that right?",
  "Can you book a tax consultation for me?",
];

/**
 * Today's date as "YYYY-MM-DD", in Korea.
 *
 * :param fixed: A date to use instead of the clock, so tests can pin the day.
 * :return: The date as text.
 */
export function todayInKorea(fixed) {
  const date = fixed ? new Date(fixed) : new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type) => (parts.find((part) => part.type === type) || {}).value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * The page: the visitor's profile, the numbers worked out from it, and the draft message.
 */
export class WagePage {
  /**
   * A fixed clock for tests, such as "2026-12-14T09:00:00". Null means the real clock.
   */
  static fixedNow = null;

  /**
   * Build the page from its form's current values.
   */
  constructor() {
    this.rules = RULES;
    this.profile = {...DEFAULT_PROFILE};
    this.result = computeEntitlements(this.rules, this.profile, todayInKorea(WagePage.fixedNow));
    this.letter = "";
    this.version = 0;
    this.message = "";
    this.fieldAtFault = "";
  }

  /**
   * Read the form into a profile, falling back to the shown defaults for empty fields.
   *
   * :return: A profile, not yet validated.
   */
  readForm() {
    const field = (id) => document.getElementById(id);
    const size = String(field("workplace-size")?.value || "");
    return {
      workplaceSize: LIMITS.workplaceSizes.includes(size) ? size : DEFAULT_PROFILE.workplaceSize,
      hourlyWage: numberOr(field("hourly-wage")?.value, DEFAULT_PROFILE.hourlyWage),
      weeklyHours: numberOr(field("weekly-hours")?.value, DEFAULT_PROFILE.weeklyHours),
      weeklyDays: numberOr(field("weekly-days")?.value, DEFAULT_PROFILE.weeklyDays),
      monthsService: numberOr(field("months-service")?.value, DEFAULT_PROFILE.monthsService),
      unusedLeaveDays: numberOr(field("unused-leave")?.value, DEFAULT_PROFILE.unusedLeaveDays),
      isProbation: field("is-probation") ? Boolean(field("is-probation").checked) : false,
    };
  }

  /**
   * Return the page state as plain JSON, for the assistant and for the page.
   *
   * :return: Copies of the profile, the numbers and the page's facts.
   */
  getState() {
    return {
      asOf: this.result.asOf,
      ruleVersion: this.result.ruleVersion,
      profile: {...this.profile},
      result: JSON.parse(JSON.stringify(this.result)),
      letterDrafted: this.letter.length > 0,
      version: this.version,
      rules: {
        minimumWage2026: this.rules.minimumWage.hourly,
        weeklyHolidayMinHours: this.rules.weeklyHoliday.minWeeklyHours,
        annualLeaveNeedsFiveOrMore: this.rules.annualLeave.requiresFiveOrMore,
        severanceMinMonths: this.rules.severance.minMonths,
      },
      citations: CITATIONS.map((citation) => ({...citation})),
      outOfScope: [...this.rules.outOfScope],
      page: {
        heading: "Wage Desk — 2026 Korean part-time pay, computed from the statutes",
        hasLetter: this.letter.length > 0,
      },
    };
  }

  /**
   * Replace the profile with the visitor's values, then recompute and re-render.
   *
   * :param values: The profile fields; missing fields keep their current value.
   * :return: The new state, or {ok: false, reason, field} when the values are refused.
   */
  setProfile(values) {
    const next = {
      ...this.profile,
      ...values,
    };
    const check = validateProfile(next);
    if (!check.ok) {
      this.message = check.reason;
      this.fieldAtFault = check.field;
      this.renderMessage();
      return {ok: false, reason: check.reason, field: check.field};
    }
    this.profile = next;
    this.version += 1;
    this.result = computeEntitlements(this.rules, next, todayInKorea(WagePage.fixedNow));
    this.message = "";
    this.fieldAtFault = "";
    this.render();
    return this.getState();
  }

  /**
   * Compute the numbers for a profile without touching this page. Another agent uses this
   * through the action bridge; the page uses it for a "what if" answer.
   *
   * :param values: A complete profile.
   * :return: The numbers, or {ok: false, reason, field}.
   */
  computeFor(values) {
    const profile = {...DEFAULT_PROFILE, ...values};
    const check = validateProfile(profile);
    if (!check.ok) {
      return {ok: false, reason: check.reason, field: check.field};
    }
    return {
      ok: true,
      asOf: todayInKorea(WagePage.fixedNow),
      ruleVersion: this.rules.ruleVersion,
      result: computeEntitlements(this.rules, profile, todayInKorea(WagePage.fixedNow)),
    };
  }

  /**
   * Write the message to the employer from the current numbers.
   *
   * :return: The state and the message, or a refusal.
   */
  draftLetter() {
    this.letter = buildLetter(this.rules, this.result);
    this.renderLetter();
    this.message = "The message is ready below. The desk has not sent it: read it and send it yourself.";
    this.fieldAtFault = "";
    this.renderMessage();
    return {ok: true, letter: this.letter, state: this.getState()};
  }

  /**
   * Draw every part of the page from the current state.
   */
  render() {
    const result = this.result;
    WagePage.setText("result-asof", `As of ${result.asOf} · rule card ${result.ruleVersion}`);
    WagePage.setText("summary-total", formatWon(result.pay.monthlyTotal));
    WagePage.setText(
      "summary-detail",
      `${result.pay.weeklyHours} hours a week at ${formatWon(result.profile.hourlyWage)}`
        + ` + ${result.pay.holidayHours} paid holiday hours = ${formatWon(result.pay.monthlyTotal)} a month`
        + " (4.345 weeks a month).",
    );

    WagePage.setText(
      "card-minimum",
      result.minimum.meetsMinimum
        ? `OK · ${formatWon(result.minimum.hourly)} minimum`
        : `${formatWon(result.minimum.monthlyShortfall)} short a month`,
    );
    WagePage.setText(
      "card-minimum-reason",
      result.minimum.meetsMinimum
        ? `Your ${formatWon(result.profile.hourlyWage)} an hour is at or above the ${formatWon(result.minimum.hourly)} that applies. ${result.minimum.reason}`
        : `${formatWon(result.minimum.hourlyGap)} an hour below the ${formatWon(result.minimum.hourly)} that applies, over `
          + `${formatWon(result.pay.weeklyHours + result.pay.holidayHours)} paid hours a month. ${result.minimum.reason}`,
    );

    WagePage.setText(
      "card-holiday",
      result.weeklyHoliday.applies ? `${formatWon(result.weeklyHoliday.monthlyPay)} a month` : "None",
    );
    WagePage.setText("card-holiday-reason", result.weeklyHoliday.reason);

    WagePage.setText(
      "card-leave",
      result.annualLeave.applies
        ? `${result.annualLeave.days} day(s) · ${formatWon(result.annualLeave.pay)} unused`
        : "Not applicable",
    );
    WagePage.setText(
      "card-leave-reason",
      result.annualLeave.applies
        ? `${result.annualLeave.reason} One day is worth ${formatWon(result.annualLeave.dailyOrdinaryWage)}.`
        : result.annualLeave.reason,
    );

    WagePage.setText(
      "card-severance",
      result.severance.applies ? `${formatWon(result.severance.amount)} today` : "Not yet",
    );
    WagePage.setText("card-severance-reason", result.severance.reason);

    const notes = [result.recoverable.unpaidHolidayNote, result.recoverable.leaveNote, result.recoverable.severanceNote]
      .filter((note) => note.length > 0);
    WagePage.setText(
      "result-note",
      result.minimum.meetsMinimum && notes.length === 0
        ? "Nothing is missing at these hours and this rate."
        : notes.join(" "),
    );
    WagePage.setText(
      "result-scope",
      `Not included: ${result.outOfScope.slice(0, 3).join("; ")}. See Rules & sources.`,
    );
    this.renderMessage();
  }

  /**
   * Put the draft message on the page, or hide its section when there is none.
   */
  renderLetter() {
    const section = document.getElementById("letter");
    if (!section) {
      return;
    }
    section.hidden = this.letter.length === 0;
    WagePage.setText("letter-text", this.letter);
  }

  /**
   * Show, or clear, the page's own message under the form.
   */
  renderMessage() {
    WagePage.setText("form-message", this.message);
  }

  /**
   * Draw the rule list, the scope note and the sample questions once.
   */
  renderStatic() {
    const list = document.getElementById("rules-list");
    if (list) {
      const rows = [];
      for (const citation of CITATIONS) {
        const row = document.createElement("div");
        row.setAttribute("class", "rule-row");
        const head = document.createElement("p");
        head.setAttribute("class", "rule-head");
        head.textContent = citation.label;
        const statute = document.createElement("span");
        statute.setAttribute("class", "rule-statute");
        statute.textContent = citation.statute;
        const says = document.createElement("p");
        says.setAttribute("class", "rule-says");
        says.textContent = citation.says;
        const link = document.createElement("a");
        link.setAttribute("href", citation.url);
        link.setAttribute("rel", "noopener");
        link.textContent = "Check the source";
        const linkLine = document.createElement("p");
        linkLine.setAttribute("class", "rule-link");
        linkLine.append(link);
        row.append(head, statute, says, linkLine);
        rows.push(row);
      }
      list.replaceChildren(...rows);
    }
    const scope = document.getElementById("scope-list");
    if (scope) {
      const items = this.rules.outOfScope.map((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        return li;
      });
      scope.replaceChildren(...items);
    }
    const samples = document.getElementById("sample-queries");
    if (samples) {
      const items = SAMPLE_QUERIES.map((question) => {
        const li = document.createElement("li");
        li.textContent = question;
        return li;
      });
      samples.replaceChildren(...items);
    }
    WagePage.setText("rules-checked", RULES.checkedOn);
    WagePage.setText("network-url", `${new URL(".", document.baseURI).href}wage_desk`);
  }

  /**
   * Connect the form and its buttons.
   */
  bind() {
    const form = document.getElementById("check-form");
    if (form) {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const state = this.setProfile(this.readForm());
        if (state && state.ok === false) {
          WagePage.setText("form-message", state.reason);
        }
      });
    }
    const draft = document.getElementById("draft-letter");
    if (draft) {
      draft.addEventListener("click", () => {
        const written = this.draftLetter();
        if (written.ok) {
          document.getElementById("letter")?.scrollIntoView?.({block: "start"});
        }
      });
    }
    const copy = document.getElementById("copy-letter");
    if (copy) {
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(this.letter);
          WagePage.setText("copy-status", "Copied. Paste it into your message app and check it before sending.");
        } catch (error) {
          WagePage.setText("copy-status", "Copying was blocked. Select the text above and copy it by hand.");
        }
      });
    }
  }

  /**
   * Start the page: read the form, draw everything, and listen.
   */
  start() {
    this.profile = this.readForm();
    const check = validateProfile(this.profile);
    if (!check.ok) {
      this.profile = {...DEFAULT_PROFILE};
    }
    this.result = computeEntitlements(this.rules, this.profile, todayInKorea(WagePage.fixedNow));
    this.renderStatic();
    this.render();
    this.renderLetter();
    this.bind();
  }

  /**
   * Write text into an element, if the page has it.
   *
   * :param id: The element's id.
   * :param text: The text to show.
   */
  static setText(id, text) {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = text;
    }
  }
}

/**
 * The page object the actions module and site.js use.
 */
export class App {
  /**
   * A fixed clock for tests, forwarded to the page. Null means the real clock.
   */
  static get fixedNow() {
    return WagePage.fixedNow;
  }

  static set fixedNow(value) {
    WagePage.fixedNow = value;
  }

  /**
   * This page's one instance.
   */
  static page = new WagePage();
}

// A browser starts the page here. Node tests call App.page.start() themselves.
if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.start());
  } else {
    App.page.start();
  }
}
