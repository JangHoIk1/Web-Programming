// The rules the desk computes with, as data. This module is the single source of truth:
// scripts/make_rules_json.mjs turns it into wage-rules-2026.json, which other agents read.
// Every value here was read on 2026-12-14 from the source named next to it. When a rule
// changes, change it here, update RULE_VERSION, and run the script again.
//
// Nothing in this file is computed. The arithmetic lives in wage-engine.js, so a reader
// can check each number against the statute it cites.

/**
 * The date these rules were last checked against their sources.
 */
export const RULE_VERSION = "2026-12-14";

/**
 * The desk's published rules, in the shape an agent or a person can read.
 */
export const RULES = {
  jurisdiction: "Republic of Korea",
  ruleVersion: RULE_VERSION,
  checkedOn: RULE_VERSION,
  currency: "KRW",
  appliesTo: "Hourly-paid part-time and short-hour employees, and the small businesses that employ them.",

  minimumWage: {
    hourly: 10320,
    daily8h: 82560,
    monthly209h: 2156880,
    effectiveFrom: "2026-01-01",
    effectiveTo: "2026-12-31",
    instrument: "고용노동부고시 제2025-47호 (2025-08-05)",
    statute: "최저임금법 제6조, 제10조",
    sourceUrl: "https://www.minimumwage.go.kr/",
    checkUrl: "https://labor.moel.go.kr/minwonSysInfo/minwagesys.do",
    probation: {
      reductionRate: 0.1,
      maxMonths: 3,
      requiresContractOfOneYearOrMore: true,
      excludesSimpleLaborJobs: true,
      note: "A 1-year-or-longer contract in its first 3 months of probation may pay 90% of the minimum. Simple labour jobs (KSCO major group 9) never get this reduction.",
      sourceUrl: "https://labor.moel.go.kr/minwonSysInfo/minwagesys.do",
    },
  },

  weeklyHoliday: {
    statute: "근로기준법 제55조 제1항, 제18조 제3항, 같은 법 시행령 제30조 제1항, 시행령 별표 2",
    minWeeklyHours: 15,
    standardWeeklyHours: 40,
    standardHolidayHours: 8,
    appliesUnder5: true,
    weeksPerMonth: 4.345,
    note: "One paid holiday a week for an employee who works 15 hours or more a week on average over 4 weeks and attends every scheduled day. The paid hours are the part-timer's daily hours on the standard 40-hour week: weekly hours × 8 ÷ 40, at most 8. Article 55(1) applies in workplaces with fewer than 5 employees too.",
    sourceUrl: "https://www.law.go.kr/법령/근로기준법",
  },

  annualLeave: {
    statute: "근로기준법 제60조",
    requiresFiveOrMore: true,
    under1YearDaysPerMonth: 1,
    under1YearMaxDays: 11,
    after1YearDays: 15,
    extraDayEveryTwoYearsFrom: 3,
    maxDays: 25,
    note: "One day for each full month attended in the first year, up to 11; 15 days after one year, plus one day for every two further years from the third, up to 25. Article 60 does not apply in workplaces with fewer than 5 employees.",
    sourceUrl: "https://www.law.go.kr/법령/근로기준법",
  },

  severance: {
    statute: "근로자퇴직급여 보장법 제8조, 제3조; 근로기준법 제2조 (평균임금)",
    minMonths: 12,
    minWeeklyHours: 15,
    daysPerYear: 30,
    averageWageMonths: 3,
    averageWageDays: 91,
    appliesUnder5: true,
    note: "30 days' average wage for each year of continuous service, for someone employed 1 year or more who worked 15 hours or more a week. The severance law applies to every workplace regardless of size. The average wage is the last 3 months' total wage divided by the calendar days in those months.",
    sourceUrl: "https://www.law.go.kr/법령/근로자퇴직급여보장법",
    officialCalculator: "https://moel.go.kr/retirementpayCal.do",
  },

  fiveEmployeeRule: {
    statute: "근로기준법 제11조 제1항·제2항, 같은 법 시행령 별표 1",
    notApplied: [
      "Annual paid leave (제60조)",
      "Overtime, night and holiday premiums (제56조)",
      "Paid public holidays (제55조 제2항)",
    ],
    stillApplied: [
      "Weekly paid holiday (제55조 제1항)",
      "Minimum wage (최저임금법)",
      "Severance pay (근로자퇴직급여 보장법)",
      "Notice of dismissal and the rules on paying wages",
    ],
    note: "The 5-employee count is the average number of employees in the month before the event, counting part-timers and fixed-term staff.",
    sourceUrl: "https://www.law.go.kr/법령/근로기준법",
  },

  outOfScope: [
    "Four social-insurance contributions and income tax withheld from pay",
    "Overtime, night and holiday premium pay (50% or 100%)",
    "A retirement pension plan (DB or DC) instead of a severance payment",
    "Bonuses and unused-leave pay inside the 3-month average wage",
    "Whether a contract term, a fixed allowance or a dismissal is lawful",
  ],
};

/**
 * The pages a visitor or an agent can check each number against.
 */
export const CITATIONS = [
  {
    id: "minimum-wage-2026",
    label: "2026 minimum wage",
    statute: "최저임금법 제6조 · 고용노동부고시 제2025-47호",
    says: "₩10,320 an hour for all industries, 1 January to 31 December 2026.",
    url: "https://www.minimumwage.go.kr/",
  },
  {
    id: "probation-90",
    label: "Probation reduction",
    statute: "최저임금법 제5조 제2항",
    says: "90% of the minimum for up to 3 months on a contract of 1 year or more, never for simple labour.",
    url: "https://labor.moel.go.kr/minwonSysInfo/minwagesys.do",
  },
  {
    id: "weekly-holiday",
    label: "Weekly holiday pay",
    statute: "근로기준법 제55조 제1항 · 시행령 제30조 제1항",
    says: "One paid holiday a week for 15 hours or more and full attendance; it applies under 5 employees too.",
    url: "https://www.law.go.kr/법령/근로기준법",
  },
  {
    id: "weekly-holiday-hours",
    label: "Paid hours of the holiday",
    statute: "근로기준법 시행령 별표 2",
    says: "For a part-timer, the paid holiday hours are weekly hours × 8 ÷ 40 (the standard 40-hour week).",
    url: "https://www.law.go.kr/법령/근로기준법시행령",
  },
  {
    id: "annual-leave",
    label: "Annual leave",
    statute: "근로기준법 제60조",
    says: "1 day a month in the first year (up to 11), then 15 days, plus 1 every 2 years from the third, up to 25.",
    url: "https://www.law.go.kr/법령/근로기준법",
  },
  {
    id: "small-workplace",
    label: "Workplaces under 5 employees",
    statute: "근로기준법 제11조 · 시행령 별표 1",
    says: "Annual leave and premium pay do not apply; weekly holiday pay, minimum wage and severance pay do.",
    url: "https://www.law.go.kr/법령/근로기준법",
  },
  {
    id: "severance",
    label: "Severance pay",
    statute: "근로자퇴직급여 보장법 제8조",
    says: "30 days' average wage per year of service after 1 year, paid within 14 days of leaving.",
    url: "https://www.law.go.kr/법령/근로자퇴직급여보장법",
  },
  {
    id: "average-wage",
    label: "Average wage",
    statute: "근로기준법 제2조",
    says: "The last 3 months' total wage divided by the calendar days in those 3 months.",
    url: "https://www.law.go.kr/법령/근로기준법",
  },
];
