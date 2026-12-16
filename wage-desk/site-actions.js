// Registers Wage Desk's operations with the agent runtime. agent-manifest.json loads this
// module through "actions.module"; the names in "actions.agentTools" become model tools
// called website_<name>. Each one wraps the page's own method, so the assistant and the
// page follow one set of rules and one set of numbers.
import { App } from "./script.js";
import { LIMITS } from "./wage-engine.js";

/**
 * The page's operations, as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.stateAction());
    actions.register(SiteActions.setProfileAction());
    actions.register(SiteActions.computeAction());
    actions.register(SiteActions.letterAction());
  }

  /**
   * The fields a profile has, as a JSON schema fragment.
   *
   * :param required: Whether every field is required, as for a what-if calculation.
   * :return: The schema properties and the required list.
   */
  static profileSchema(required) {
    const properties = {
      workplaceSize: {
        type: "string",
        enum: LIMITS.workplaceSizes,
        description: "five-or-more when the workplace has 5 or more employees; under-five below that.",
      },
      hourlyWage: {
        type: "integer",
        minimum: LIMITS.hourlyWage.min,
        maximum: LIMITS.hourlyWage.max,
        description: "Hourly wage in won, as the visitor gave it.",
      },
      weeklyHours: {
        type: "integer",
        minimum: LIMITS.weeklyHours.min,
        maximum: LIMITS.weeklyHours.max,
        description: "Contractual hours a week, not the hours actually worked.",
      },
      weeklyDays: {
        type: "integer",
        minimum: LIMITS.weeklyDays.min,
        maximum: LIMITS.weeklyDays.max,
        description: "Contractual days a week.",
      },
      monthsService: {
        type: "integer",
        minimum: LIMITS.monthsService.min,
        maximum: LIMITS.monthsService.max,
        description: "Whole months worked at this workplace.",
      },
      unusedLeaveDays: {
        type: "integer",
        minimum: LIMITS.unusedLeaveDays.min,
        maximum: LIMITS.unusedLeaveDays.max,
        description: "Annual leave days this year that were not taken; 0 if none or unknown.",
      },
      isProbation: {
        type: "boolean",
        description: "True only in the first 3 months of probation on a contract of a year or more.",
      },
    };
    return {
      properties,
      required: required ? Object.keys(properties) : [],
    };
  }

  /**
   * Describe the read that returns the rules, the page's numbers and their sources.
   *
   * :return: The action definition.
   */
  static stateAction() {
    return {
      name: "get_wage_desk_state",
      description: "Read the 2026 rules, the visitor's current profile, every amount worked out from it, and the citations. Call it before answering about this visitor's pay, and again in each turn that needs the current numbers: the visitor can also edit the page. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.state,
    };
  }

  /**
   * Return the page state.
   *
   * :return: The rules, profile, amounts and citations.
   */
  static state() {
    return App.page.getState();
  }

  /**
   * Describe the write that puts the visitor's details on the page.
   *
   * :return: The action definition.
   */
  static setProfileAction() {
    return {
      name: "set_worker_profile",
      description: "Put the visitor's work details on the page and recompute every amount. Call it when the visitor gives or changes a detail. Pass each field you are changing and leave out the rest; the page keeps its own. Returns the new state and version, or {ok:false, reason} when the site refuses a value, in which case nothing changed.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: SiteActions.profileSchema(false).properties,
        additionalProperties: false,
      },
      execute: SiteActions.setProfile,
    };
  }

  /**
   * Put the details on the page.
   *
   * :param args: The fields to change.
   * :return: The new state, or the site's refusal.
   */
  static setProfile(args) {
    return App.page.setProfile(args);
  }

  /**
   * Describe the read that computes a what-if without changing the page.
   *
   * :return: The action definition.
   */
  static computeAction() {
    const schema = SiteActions.profileSchema(true);
    return {
      name: "compute_entitlements",
      description: "Compute the minimum-wage gap, weekly holiday pay, annual leave and severance pay for a complete profile, without changing this page. Use it to answer a what-if about other hours or another rate. Every field is required. Returns the amounts with the rule behind each, or {ok:false, reason}.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: schema.properties,
        required: schema.required,
        additionalProperties: false,
      },
      execute: SiteActions.compute,
    };
  }

  /**
   * Compute a what-if.
   *
   * :param args: A complete profile.
   * :return: The amounts, or the site's refusal.
   */
  static compute(args) {
    return App.page.computeFor(args);
  }

  /**
   * Describe the write that drafts the message to the employer.
   *
   * :return: The action definition.
   */
  static letterAction() {
    return {
      name: "draft_correction_letter",
      description: "Write the message to the employer from the numbers on the page, in Korean, and show it on the page. Call it only when the visitor asks for the wording. It sends nothing: the visitor decides. Returns the message, or {ok:false, reason}.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.letter,
    };
  }

  /**
   * Draft the message.
   *
   * :return: The message and the new state.
   */
  static letter() {
    return App.page.draftLetter();
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
