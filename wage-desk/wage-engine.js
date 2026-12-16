// The desk's arithmetic. Every amount here is worked out in plain code from wage-rules.js,
// so the page, the assistant and any other agent get the same answer, and a judge can
// recompute each line by hand. No model writes a number.

/**
 * The bounds the form and the actions share. The site's own functions check values only
 * a visitor can give, so both the page and the assistant get the same refusal message.
 */
export const LIMITS = {
  hourlyWage: {min: 1, max: 1000000},
  weeklyHours: {min: 0, max: 52},
  weeklyDays: {min: 1, max: 7},
  monthsService: {min: 0, max: 480},
  unusedLeaveDays: {min: 0, max: 30},
  workplaceSizes: ["five-or-more", "under-five"],
};

/**
 * A profile nobody has edited yet, shown on a first visit.
 */
export const DEFAULT_PROFILE = {
  workplaceSize: "five-or-more",
  hourlyWage: 10000,
  weeklyHours: 20,
  weeklyDays: 4,
  monthsService: 8,
  unusedLeaveDays: 0,
  isProbation: false,
};

/**
 * Round to whole won, the way a payslip shows it.
 *
 * :param value: A number.
 * :return: The nearest whole number.
 */
export function won(value) {
  return Math.round(value);
}

/**
 * Write an amount the way a Korean payslip does, with a group separator.
 *
 * :param value: A number of won.
 * :return: The amount as text, such as "1,234,567원".
 */
export function formatWon(value) {
  const rounded = won(value);
  const sign = rounded < 0 ? "-" : "";
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${digits}원`;
}

/**
 * Read a whole number from a form field, falling back when the field is empty or absurd.
 *
 * :param raw: The field's value as text.
 * :param fallback: The number to use when the text is not a usable number.
 * :return: A whole number.
 */
export function numberOr(raw, fallback) {
  const parsed = Number.parseInt(String(raw ?? "").replace(/[,\s]/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Check a profile before anything is changed or computed.
 *
 * The site refuses by returning, never by throwing, so the visitor and the assistant get
 * the same message and nothing changes.
 *
 * :param profile: The values the visitor gave.
 * :return: {ok: true}, or {ok: false, reason, field} naming the first field at fault.
 */
export function validateProfile(profile) {
  if (!LIMITS.workplaceSizes.includes(profile.workplaceSize)) {
    return {ok: false, field: "workplaceSize", reason: "Choose how many people the workplace employs: five or more, or fewer than five."};
  }
  if (!Number.isInteger(profile.hourlyWage) || profile.hourlyWage < LIMITS.hourlyWage.min || profile.hourlyWage > LIMITS.hourlyWage.max) {
    return {ok: false, field: "hourlyWage", reason: "Enter the hourly wage in won, from 1 to 1,000,000."};
  }
  if (!Number.isInteger(profile.weeklyHours) || profile.weeklyHours < LIMITS.weeklyHours.min || profile.weeklyHours > LIMITS.weeklyHours.max) {
    return {ok: false, field: "weeklyHours", reason: "Enter the agreed hours per week as a whole number, from 0 to 52."};
  }
  if (!Number.isInteger(profile.weeklyDays) || profile.weeklyDays < LIMITS.weeklyDays.min || profile.weeklyDays > LIMITS.weeklyDays.max) {
    return {ok: false, field: "weeklyDays", reason: "Enter the agreed days per week, from 1 to 7."};
  }
  if (profile.weeklyHours > 0 && profile.weeklyDays > profile.weeklyHours) {
    return {ok: false, field: "weeklyDays", reason: "The days per week cannot be more than the hours per week: every working day has at least one hour."};
  }
  if (!Number.isInteger(profile.monthsService) || profile.monthsService < LIMITS.monthsService.min || profile.monthsService > LIMITS.monthsService.max) {
    return {ok: false, field: "monthsService", reason: "Enter how many months you have worked there, from 0 to 480."};
  }
  if (!Number.isInteger(profile.unusedLeaveDays) || profile.unusedLeaveDays < LIMITS.unusedLeaveDays.min || profile.unusedLeaveDays > LIMITS.unusedLeaveDays.max) {
    return {ok: false, field: "unusedLeaveDays", reason: "Enter the unused leave days this year, from 0 to 30; use 0 if you have used it all."};
  }
  if (typeof profile.isProbation !== "boolean") {
    return {ok: false, field: "isProbation", reason: "Say whether you are in the first 3 months of a probation period on a contract of a year or more."};
  }
  return {ok: true};
}

/**
 * Work out the lowest hourly wage that may be paid to this worker.
 *
 * :param rules: The desk's rules.
 * :param profile: A validated profile.
 * :return: The hourly amount, whether the probation rate was used, and why.
 */
export function minimumHourlyWage(rules, profile) {
  const minimum = rules.minimumWage;
  const reduced = won(minimum.hourly * (1 - minimum.probation.reductionRate));
  const canReduce = profile.isProbation
    && profile.monthsService <= minimum.probation.maxMonths
    && minimum.probation.requiresContractOfOneYearOrMore === true
    && minimum.probation.excludesSimpleLaborJobs === true;
  if (profile.isProbation && !canReduce) {
    return {
      hourly: minimum.hourly,
      reducedHourly: reduced,
      probationApplied: false,
      reason: `The 90% probation rate applies only in the first ${minimum.probation.maxMonths} months of a contract of a year or more, and never to simple labour jobs. You entered ${profile.monthsService} months, so the full minimum applies.`,
    };
  }
  return {
    hourly: canReduce ? reduced : minimum.hourly,
    reducedHourly: reduced,
    probationApplied: canReduce,
    reason: canReduce
      ? `Probation: 90% of the 2026 minimum for the first ${minimum.probation.maxMonths} months of a contract of a year or more. Simple labour jobs cannot use it.`
      : "The full 2026 minimum applies.",
  };
}

/**
 * Work out the paid hours of the weekly holiday.
 *
 * :param rules: The desk's rules.
 * :param profile: A validated profile.
 * :return: The paid holiday hours a week, and whether the holiday applies at all.
 */
export function weeklyHoliday(rules, profile) {
  const rule = rules.weeklyHoliday;
  if (profile.weeklyHours < rule.minWeeklyHours) {
    return {
      applies: false,
      holidayHours: 0,
      weeklyPay: 0,
      monthlyPay: 0,
      reason: `Weekly holiday pay needs 15 hours or more a week. You entered ${profile.weeklyHours}, so there is none.`,
    };
  }
  const rawHours = (profile.weeklyHours * rule.standardHolidayHours) / rule.standardWeeklyHours;
  const holidayHours = Math.min(rule.standardHolidayHours, Math.round(rawHours * 100) / 100);
  const weeklyPay = won(holidayHours * profile.hourlyWage);
  const monthlyPay = won(weeklyPay * rule.weeksPerMonth);
  return {
    applies: true,
    holidayHours,
    weeklyPay,
    monthlyPay,
    reason: `${profile.weeklyHours} hours a week × 8 ÷ 40 = ${holidayHours} paid hours for the week's holiday${rule.appliesUnder5 ? ", and workplaces under 5 employees owe it too" : ""}.`,
  };
}

/**
 * Work out the annual leave that has accrued.
 *
 * :param rules: The desk's rules.
 * :param profile: A validated profile.
 * :param dailyOrdinaryHours: The worker's paid hours in a day.
 * :return: The days accrued, what they are worth, and whether Article 60 applies at all.
 */
export function annualLeave(rules, profile, dailyOrdinaryHours) {
  const rule = rules.annualLeave;
  if (rule.requiresFiveOrMore && profile.workplaceSize === "under-five") {
    return {
      applies: false,
      days: 0,
      dailyOrdinaryWage: 0,
      unusedDays: 0,
      pay: 0,
      reason: "Annual leave (제60조) does not apply in a workplace with fewer than 5 employees.",
    };
  }
  const months = profile.monthsService;
  let days;
  if (months < 12) {
    days = Math.min(rule.under1YearMaxDays, months * rule.under1YearDaysPerMonth);
  } else {
    const years = Math.floor(months / 12);
    const extra = years >= rule.extraDayEveryTwoYearsFrom ? Math.floor((years - 1) / 2) : 0;
    days = Math.min(rule.maxDays, rule.after1YearDays + extra);
  }
  const dailyOrdinaryWage = won(dailyOrdinaryHours * profile.hourlyWage);
  const unusedDays = Math.min(profile.unusedLeaveDays, days);
  return {
    applies: true,
    days,
    dailyOrdinaryWage,
    unusedDays,
    pay: won(unusedDays * dailyOrdinaryWage),
    reason: months < 12
      ? `${months} full months attended × ${rule.under1YearDaysPerMonth} day a month, up to ${rule.under1YearMaxDays} days.`
      : `${Math.floor(months / 12)} years of service: ${rule.after1YearDays} days${days > rule.after1YearDays ? ` plus ${days - rule.after1YearDays} for long service` : ""}.`,
  };
}

/**
 * Estimate the severance pay owed when the employment ends today.
 *
 * :param rules: The desk's rules.
 * :param profile: A validated profile.
 * :param monthlyWage: The pay for a month, before deductions.
 * :return: The amount, and whether the right to severance pay applies.
 */
export function severance(rules, profile, monthlyWage) {
  const rule = rules.severance;
  if (profile.monthsService < rule.minMonths) {
    return {
      applies: false,
      amount: 0,
      serviceDays: 0,
      averageDailyWage: 0,
      reason: `Severance pay needs 1 year of continuous service. You entered ${profile.monthsService} months.`,
    };
  }
  if (profile.weeklyHours < rule.minWeeklyHours) {
    return {
      applies: false,
      amount: 0,
      serviceDays: 0,
      averageDailyWage: 0,
      reason: `Severance pay needs 15 hours or more a week. You entered ${profile.weeklyHours}.`,
    };
  }
  const averageDailyWage = won((monthlyWage * rule.averageWageMonths) / rule.averageWageDays);
  const serviceDays = Math.round((profile.monthsService * 365) / 12);
  const amount = won(averageDailyWage * rule.daysPerYear * (serviceDays / 365));
  return {
    applies: true,
    amount,
    serviceDays,
    averageDailyWage,
    reason: `${rule.averageWageMonths} months' wage ÷ ${rule.averageWageDays} days = ${formatWon(averageDailyWage)} a day; × ${rule.daysPerYear} days × ${serviceDays} ÷ 365 days of service.`,
  };
}

/**
 * Compute everything the desk knows about one profile.
 *
 * :param rules: The desk's rules.
 * :param profile: A validated profile.
 * :param today: The date the answer is for, as "YYYY-MM-DD".
 * :return: The amounts, each with the rule it rests on.
 */
export function computeEntitlements(rules, profile, today) {
  const minimum = minimumHourlyWage(rules, profile);
  const weeks = rules.weeklyHoliday.weeksPerMonth;
  const basePay = won(profile.hourlyWage * profile.weeklyHours * weeks);
  const holiday = weeklyHoliday(rules, profile);
  const monthlyWage = basePay + holiday.monthlyPay;
  const dailyOrdinaryHours = profile.weeklyDays > 0
    ? Math.min(8, Math.round((profile.weeklyHours / profile.weeklyDays) * 100) / 100)
    : 0;
  const leave = annualLeave(rules, profile, dailyOrdinaryHours);
  const exit = severance(rules, profile, monthlyWage);
  const meetsMinimum = profile.hourlyWage >= minimum.hourly;
  const hourlyGap = meetsMinimum ? 0 : minimum.hourly - profile.hourlyWage;
  const monthlyShortfall = meetsMinimum
    ? 0
    : won(hourlyGap * (profile.weeklyHours + holiday.holidayHours) * weeks);

  return {
    asOf: today,
    ruleVersion: rules.ruleVersion,
    profile: {...profile},
    minimum: {
      hourly: minimum.hourly,
      statutoryHourly: rules.minimumWage.hourly,
      probationApplied: minimum.probationApplied,
      meetsMinimum,
      hourlyGap,
      monthlyShortfall,
      reason: minimum.reason,
    },
    pay: {
      basePay,
      holidayPay: holiday.monthlyPay,
      monthlyTotal: monthlyWage,
      weeksPerMonth: weeks,
      weeklyHours: profile.weeklyHours,
      holidayHours: holiday.holidayHours,
      dailyOrdinaryHours,
      dailyOrdinaryWage: won(dailyOrdinaryHours * profile.hourlyWage),
    },
    weeklyHoliday: holiday,
    annualLeave: leave,
    severance: exit,
    recoverable: {
      monthlyShortfall,
      annualShortfall: won(monthlyShortfall * 12),
      unpaidHolidayNote: holiday.applies && holiday.monthlyPay > 0
        ? `If the holiday pay was never paid, ${formatWon(holiday.monthlyPay)} a month has been withheld.`
        : "",
      leaveNote: leave.applies && leave.pay > 0
        ? `${formatWon(leave.pay)} for ${leave.unusedDays} unused day(s) is owed when the leave is not taken.`
        : "",
      severanceNote: exit.applies
        ? `${formatWon(exit.amount)} would be owed on leaving today.`
        : "",
    },
    outOfScope: rules.outOfScope,
  };
}

/**
 * Draft a message the worker can send to the employer, using only the numbers computed
 * here. The desk writes the words; the visitor decides whether to send them.
 *
 * :param rules: The desk's rules.
 * :param result: The result of computeEntitlements().
 * :return: The message as plain text.
 */
export function buildLetter(rules, result) {
  const p = result.profile;
  const lines = [];
  const sizeText = p.workplaceSize === "five-or-more" ? "상시 5인 이상" : "상시 5인 미만";
  lines.push("사장님, 안녕하세요. 근무 조건과 법정 수당을 확인해 아래와 같이 정산을 요청드립니다.");
  lines.push("");
  lines.push("[1] 제가 확인한 근무 조건");
  lines.push(`- 사업장 규모: ${sizeText}`);
  lines.push(`- 시급: ${formatWon(p.hourlyWage)}`);
  lines.push(`- 1주 소정근로시간: ${p.weeklyHours}시간 (주 ${p.weeklyDays}일)`);
  lines.push(`- 근무 기간: ${p.monthsService}개월`);
  if (p.isProbation) {
    lines.push("- 수습 기간 여부: 해당 (1년 이상 계약의 최초 3개월)");
  }
  lines.push("");
  lines.push("[2] 계산 결과");
  if (result.minimum.meetsMinimum) {
    lines.push(`- 최저임금: 2026년 최저임금 ${formatWon(result.minimum.statutoryHourly)} 이상으로, 문제가 없습니다.`);
  } else {
    lines.push(`- 최저임금 미달: 시급 ${formatWon(result.minimum.hourly)} 기준이므로 ${formatWon(result.minimum.hourlyGap)} 부족합니다.`);
    lines.push(`  한 달 기준 ${formatWon(result.minimum.monthlyShortfall)}입니다.`);
  }
  if (result.weeklyHoliday.applies) {
    lines.push(`- 주휴수당: 1주 ${result.weeklyHoliday.holidayHours}시간분 ${formatWon(result.weeklyHoliday.weeklyPay)}, 한 달 ${formatWon(result.weeklyHoliday.monthlyPay)}`);
  } else {
    lines.push(`- 주휴수당: 1주 ${rules.weeklyHoliday.minWeeklyHours}시간 미만이어서 발생하지 않습니다.`);
  }
  if (result.annualLeave.applies) {
    lines.push(`- 연차: ${result.annualLeave.days}일 발생(1일 통상임금 ${formatWon(result.annualLeave.dailyOrdinaryWage)})${result.annualLeave.unusedDays > 0 ? `, 미사용 ${result.annualLeave.unusedDays}일분 ${formatWon(result.annualLeave.pay)}` : ""}`);
  } else {
    lines.push("- 연차: 상시 5인 미만 사업장에는 근로기준법 제60조가 적용되지 않습니다.");
  }
  if (result.severance.applies) {
    lines.push(`- 퇴직금(오늘 퇴사 기준): ${formatWon(result.severance.amount)}`);
  } else if (p.monthsService < rules.severance.minMonths) {
    lines.push(`- 퇴직금: 계속근로 1년 이상부터 발생합니다(현재 ${p.monthsService}개월).`);
  } else {
    lines.push(`- 퇴직금: 1주 소정근로시간이 ${rules.severance.minWeeklyHours}시간 미만이면 대상이 아닙니다.`);
  }
  lines.push("");
  lines.push("[3] 근거");
  lines.push(`- 최저임금법 제6조, ${rules.minimumWage.instrument} (${rules.minimumWage.effectiveFrom} ~ ${rules.minimumWage.effectiveTo})`);
  lines.push("- 근로기준법 제55조 제1항, 같은 법 시행령 제30조 제1항 (주휴수당)");
  if (result.annualLeave.applies) {
    lines.push("- 근로기준법 제60조 (연차유급휴가)");
  }
  if (result.severance.applies) {
    lines.push("- 근로자퇴직급여 보장법 제8조 (퇴직금)");
  }
  lines.push("");
  lines.push("확인 부탁드립니다. 감사합니다.");
  lines.push("");
  lines.push(`(2026년 기준 · Wage Desk 계산 · ${result.asOf} · 이 문서는 법률 자문이 아닙니다)`);
  return lines.join("\n");
}
