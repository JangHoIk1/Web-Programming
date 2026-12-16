// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this desk, the bridge loads it in a hidden frame on this site's origin, which has
// no page and no visitor data.
//
// Both reads return only what the public page already shows: the published rule card and
// an amount computed from the arguments the caller passed. Nothing about this site's own
// visitor, and nothing they typed, is reachable from here, so any site may call them.
import { CITATIONS, RULES } from "../wage-rules.js";
import { computeEntitlements, validateProfile } from "../wage-engine.js";

/**
 * Shares this desk's answer with the partner sites that call its network.
 */
class BridgeActions {
  /**
   * Every site on the web. Both reads return published rules or a computation of the
   * caller's own arguments, never this site's visitor data.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.computeAction());
    actions.register(BridgeActions.rulesAction());
  }

  /**
   * Describe the shared computation.
   *
   * :return: The action definition.
   */
  static computeAction() {
    return {
      // The page's own action has the same name and arguments, so the network's
      // instructions fit both.
      name: "compute_entitlements",
      description: "Compute Korea's 2026 minimum-wage gap, weekly holiday pay, annual leave and severance pay for the profile you pass. Changes nothing on the site and reads no visitor data. Every field is required. Returns the amounts with the rule behind each, or {ok:false, reason}.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["workplaceSize", "hourlyWage", "weeklyHours", "weeklyDays", "monthsService", "unusedLeaveDays", "isProbation"],
        properties: {
          workplaceSize: {type: "string", enum: ["five-or-more", "under-five"], description: "five-or-more when the workplace has 5 or more employees."},
          hourlyWage: {type: "integer", minimum: 1, maximum: 1000000, description: "Hourly wage in won."},
          weeklyHours: {type: "integer", minimum: 0, maximum: 52, description: "Contractual hours a week."},
          weeklyDays: {type: "integer", minimum: 1, maximum: 7, description: "Contractual days a week."},
          monthsService: {type: "integer", minimum: 0, maximum: 480, description: "Whole months worked."},
          unusedLeaveDays: {type: "integer", minimum: 0, maximum: 30, description: "Unused annual leave days this year."},
          isProbation: {type: "boolean", description: "First 3 months of probation on a contract of a year or more."},
        },
      },
      execute: BridgeActions.compute,
    };
  }

  /**
   * Compute the amounts for the caller's profile.
   *
   * :param args: A complete profile.
   * :return: The amounts, or the desk's refusal.
   */
  static compute(args) {
    const check = validateProfile(args);
    if (!check.ok) {
      return {ok: false, reason: check.reason, field: check.field};
    }
    const asOf = new Date().toISOString().slice(0, 10);
    return {
      ok: true,
      asOf,
      ruleVersion: RULES.ruleVersion,
      result: computeEntitlements(RULES, args, asOf),
    };
  }

  /**
   * Describe the shared rule card.
   *
   * :return: The action definition.
   */
  static rulesAction() {
    return {
      name: "get_rules",
      description: "Read the desk's published 2026 rule card for Korea: the minimum wage, weekly holiday hours, annual leave days and severance terms, with the statute and source link behind each. Changes nothing. Call it before explaining a rule.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.rules,
    };
  }

  /**
   * Return the rule card and its citations.
   *
   * :return: The published rules.
   */
  static rules() {
    return {
      ruleVersion: RULES.ruleVersion,
      checkedOn: RULES.checkedOn,
      jurisdiction: RULES.jurisdiction,
      currency: RULES.currency,
      minimumWage: {...RULES.minimumWage},
      weeklyHoliday: {...RULES.weeklyHoliday},
      annualLeave: {...RULES.annualLeave},
      severance: {...RULES.severance},
      fiveEmployeeRule: {...RULES.fiveEmployeeRule},
      outOfScope: [...RULES.outOfScope],
      citations: CITATIONS.map((citation) => ({...citation})),
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
