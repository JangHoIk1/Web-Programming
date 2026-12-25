/*!
 * MoneyTools 계산 엔진 (순수 계산 · DOM 의존 없음 · ES5 호환)
 * - 브라우저: <script src="js/engine.js"> 로 로드하면 window.MoneyEngine 사용 가능
 * - 테스트: tests/test_calculators.py 가 dukpy(JS 인터프리터)로 이 파일을 그대로 실행해 검증
 *
 * 기준일: 2026-12-25 (2026년 귀속 연말정산 / 2026·2027년 4대보험 요율 / 2026년 이직자 구직급여)
 * 주의: 모든 결과는 참고용 추정치입니다. 실제 세금·수수료·정산액과 다를 수 있습니다.
 */
(function (root) {
  'use strict';

  /* =====================================================================
   * 0. 공통 유틸
   * ===================================================================== */

  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    if (!isFinite(n)) { return d === undefined ? 0 : d; }
    return n;
  }

  function nonNeg(v) {
    var n = num(v, 0);
    return n < 0 ? 0 : n;
  }

  // 10원 단위 절사 (보험료 고지서 관행). 부동소수점 오차 가드 포함.
  function floor10(x) {
    return Math.floor(x / 10 + 1e-7) * 10;
  }

  function roundWon(x) {
    return Math.round(x);
  }

  function round100(x) {
    return Math.round(x / 100) * 100;
  }

  function clamp01(x) {
    if (!isFinite(x)) { return 0; }
    if (x < 0) { return 0; }
    if (x > 1) { return 1; }
    return x;
  }

  /* =====================================================================
   * 1. 셀러 마진율·순이익·권장 판매가 & 부가세 계산기
   * ===================================================================== */

  // 채널별 기본 수수료율(예시값) · 정산 소요일(달력일). 실제 정산서 기준으로 수정해 사용.
  var CHANNELS = [
    { key: 'coupang',    name: '쿠팡',         fee: 0.1080, days: 15, note: '카테고리별 약 4~10.8% (정산서 기준으로 수정)' },
    { key: 'smartstore', name: '스마트스토어', fee: 0.0663, days: 3,  note: '매출연동 5.63% + 주문관리 1% 예시' },
    { key: 'eleven',     name: '11번가',       fee: 0.1200, days: 7,  note: '카테고리별 상이' },
    { key: 'gmarket',    name: 'G마켓/옥션',   fee: 0.1300, days: 7,  note: '카테고리별 상이' },
    { key: 'own',        name: '자사몰',       fee: 0.0330, days: 5,  note: 'PG 결제수수료 등 기준' },
    { key: 'custom',     name: '직접입력',     fee: 0.1000, days: 7,  note: '실제 정산 수수료율을 직접 입력' }
  ];

  function getChannel(key) {
    for (var i = 0; i < CHANNELS.length; i++) {
      if (CHANNELS[i].key === key) { return CHANNELS[i]; }
    }
    return CHANNELS[0];
  }

  /**
   * calcSeller(input)
   * input: {
   *   channelKey: 'coupang' | 'smartstore' | 'eleven' | 'gmarket' | 'own' | 'custom',
   *   feeRate: 0.108,            // 마켓 수수료율 (소수). 생략 시 채널 기본값
   *   taxType: 'simple' | 'general',
   *   simpleTaxRate: 0.015,      // 간이과세 부가세율 (소매 1.5%, 업종별 1.5~4%)
   *   price: 19900,              // VAT 포함 판매가 (단가)
   *   qty: 1,                    // 수량
   *   cost: 7200,                // 매입원가 (VAT 포함, 단가)
   *   packaging: 500,            // 포장·부자재비 (단가)
   *   shipping: 2500,            // 내 부담 배송비 (단가)
   *   adCost: 0,                 // 건당 광고비 (단가)
   *   targetMargin: 0.25         // 목표 순마진율 (소수)
   * }
   * 계산 규칙 (연계 엑셀 '셀러 정산·마진 자동 대시보드 2027'과 동일):
   *   매출 = 판매가 × 수량
   *   마켓수수료 = round(매출 × 수수료율)
   *   정산예정액 = 매출 − 마켓수수료
   *   예상부가세 = 일반: round(매출 ÷ 11), 간이: round(매출 × 간이부가세율)
   *   순이익 = 정산예정액 − 매입원가 − 포장·배송비 − 광고비 − 예상부가세
   *   마진율 = 순이익 ÷ 매출
   *   손익분기 판매가 = (원가+포장+배송+광고) ÷ (1 − 수수료율 − 부가세율)  [올림]
   *   권장 판매가 = (원가+포장+배송+광고) ÷ (1 − 수수료율 − 부가세율 − 목표마진율)  [100원 단위 반올림]
   */
  function calcSeller(input) {
    input = input || {};

    var ch = getChannel(input.channelKey || 'coupang');
    var feeRate = (input.feeRate === undefined || input.feeRate === null || input.feeRate === '')
      ? ch.fee : nonNeg(input.feeRate);
    if (feeRate > 1) { feeRate = feeRate / 100; }

    var taxType = input.taxType === 'general' ? 'general' : 'simple';
    var simpleTaxRate = (input.simpleTaxRate === undefined || input.simpleTaxRate === null || input.simpleTaxRate === '')
      ? 0.015 : nonNeg(input.simpleTaxRate);
    if (simpleTaxRate > 1) { simpleTaxRate = simpleTaxRate / 100; }
    var vatRate = taxType === 'general' ? (1 / 11) : simpleTaxRate;

    var qty = num(input.qty, 1);
    if (qty <= 0) { qty = 1; }

    var price = nonNeg(input.price);
    var unitCost = nonNeg(input.cost);
    var unitPack = nonNeg(input.packaging);
    var unitShip = nonNeg(input.shipping);
    var unitAd = nonNeg(input.adCost);
    var targetMargin = nonNeg(input.targetMargin);
    if (targetMargin > 1) { targetMargin = targetMargin / 100; }

    var revenue = price * qty;
    var fee = roundWon(revenue * feeRate);
    var settlement = revenue - fee;

    var cost = unitCost * qty;
    var packaging = unitPack * qty;
    var shipping = unitShip * qty;
    var ad = unitAd * qty;

    var vat = taxType === 'general' ? roundWon(revenue / 11) : roundWon(revenue * simpleTaxRate);

    var totalCost = cost + packaging + shipping + ad + fee + vat;
    var netProfit = settlement - cost - packaging - shipping - ad - vat;
    var marginRate = revenue > 0 ? netProfit / revenue : 0;

    var unitFixed = unitCost + unitPack + unitShip + unitAd;
    var baseDenom = 1 - feeRate - vatRate;

    var breakevenPrice = null;
    if (baseDenom > 0) {
      breakevenPrice = Math.ceil(unitFixed / baseDenom);
    }

    var targetDenom = baseDenom - targetMargin;
    var recommendedPrice = null;
    if (targetDenom > 0) {
      recommendedPrice = round100(unitFixed / targetDenom);
    }

    // 매출 대비 비중(막대 그래프용, 0~1로 클램프)
    var shares = {
      cost: revenue > 0 ? clamp01(cost / revenue) : 0,
      packaging: revenue > 0 ? clamp01(packaging / revenue) : 0,
      shipping: revenue > 0 ? clamp01(shipping / revenue) : 0,
      ad: revenue > 0 ? clamp01(ad / revenue) : 0,
      fee: revenue > 0 ? clamp01(fee / revenue) : 0,
      vat: revenue > 0 ? clamp01(vat / revenue) : 0,
      profit: revenue > 0 && netProfit > 0 ? clamp01(netProfit / revenue) : 0
    };

    return {
      channelKey: ch.key,
      channelName: input.channelKey === 'custom' ? '직접입력' : ch.name,
      settlementDays: ch.days,
      feeRate: feeRate,
      taxType: taxType,
      vatRate: vatRate,
      simpleTaxRate: simpleTaxRate,
      qty: qty,
      price: price,
      revenue: roundWon(revenue),
      fee: fee,
      settlement: roundWon(settlement),
      cost: roundWon(cost),
      packaging: roundWon(packaging),
      shipping: roundWon(shipping),
      ad: roundWon(ad),
      vat: vat,
      totalCost: roundWon(totalCost),
      netProfit: roundWon(netProfit),
      marginRate: marginRate,
      breakevenPrice: breakevenPrice,
      recommendedPrice: recommendedPrice,
      targetMargin: targetMargin,
      shares: shares
    };
  }

  /* =====================================================================
   * 2. 연말정산 환급 체크 (2026년 귀속 기준)
   *    - 신용카드 등 소득공제 (조특법 §126의2)
   *    - 연금계좌(연금저축·IRP) 세액공제 (소득세법 §59조의3)
   *    - 기부금 세액공제 (소득세법 §59조의4)
   * ===================================================================== */

  var CARD = {
    thresholdRate: 0.25,          // 최저사용금액 = 총급여 × 25%
    rateCredit: 0.15,             // 신용카드
    rateCheck: 0.30,              // 체크카드·현금영수증 (+문화체육)
    rateMarketTransit: 0.40,      // 전통시장·대중교통
    rateCulture: 0.30,            // 문화체육 (총급여 7천만 이하만)
    grossThreshold: 70000000,     // 총급여 7천만원 이하/초과 구분
    baseLimitLow: 3000000,        // 기본한도 (7천만 이하, 자녀 없음)
    baseLimitHigh: 2500000,       // 기본한도 (7천만 초과, 자녀 없음)
    extraLimitLow: 3000000,       // 추가공제 한도 (7천만 이하)
    extraLimitHigh: 2000000       // 추가공제 한도 (7천만 초과)
  };

  var PENSION = {
    savingsLimit: 6000000,        // 연금저축 단독 한도
    combinedLimit: 9000000,       // 연금저축 + IRP(퇴직연금) 합산 한도
    rateLow: 0.15,                // 총급여 5,500만 이하
    rateHigh: 0.12,               // 총급여 5,500만 초과
    grossThreshold: 55000000
  };

  var DONATION = {
    rateFirst: 0.15,              // 1,000만원 이하분
    rateOver: 0.30,               // 1,000만원 초과분
    firstBracket: 10000000,
    incomeLimitRate: 0.30         // 일반기부금 한도: 소득금액의 30%
  };

  // 근로소득공제 (소득세법 §47)
  function earnedIncomeDeduction(gross) {
    var g = nonNeg(gross);
    if (g <= 5000000) { return g * 0.70; }
    if (g <= 15000000) { return 3500000 + (g - 5000000) * 0.40; }
    if (g <= 45000000) { return 7500000 + (g - 15000000) * 0.15; }
    if (g <= 100000000) { return 12000000 + (g - 45000000) * 0.05; }
    return Math.min(20000000, 14750000 + (g - 100000000) * 0.02);
  }

  // 종합소득세 과세표준 구간 (소득세법 §55, 2023~ 개정 구간)
  var TAX_BRACKETS = [
    { limit: 14000000,   rate: 0.06, deduction: 0 },
    { limit: 50000000,   rate: 0.15, deduction: 1260000 },
    { limit: 88000000,   rate: 0.24, deduction: 5760000 },
    { limit: 150000000,  rate: 0.35, deduction: 15440000 },
    { limit: 300000000,  rate: 0.38, deduction: 19940000 },
    { limit: 500000000,  rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity,   rate: 0.45, deduction: 65940000 }
  ];

  function bracketTax(taxable) {
    var t = Math.max(0, num(taxable, 0));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i].limit) {
        var v = t * TAX_BRACKETS[i].rate - TAX_BRACKETS[i].deduction;
        return v > 0 ? v : 0;
      }
    }
    return 0;
  }

  function bracketRate(taxable) {
    var t = Math.max(0, num(taxable, 0));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i].limit) { return TAX_BRACKETS[i].rate; }
    }
    return 0.45;
  }

  // 소득공제 1원이 줄여주는 세금 비율(국세 기준 한계세율) 추정
  function estimateMarginalRate(gross, dependents) {
    var g = nonNeg(gross);
    var earned = Math.max(0, g - earnedIncomeDeduction(g));
    var dep = dependents == null ? 0 : nonNeg(dependents);
    var monthly = Math.min(g / 12, 6590000);
    var pensionDed = monthly * 0.0475 * 12;
    var taxable = Math.max(0, earned - 1500000 * (1 + dep) - pensionDed);
    return bracketRate(taxable);
  }

  /**
   * calcYearEnd(input)
   * input: {
   *   gross: 60000000,          // 총급여 (연간, 비과세 제외)
   *   dependents: 0,            // 부양가족 수 (본인 제외)
   *   children: 0,              // 자녀등 수 (기본한도 상향: 1명 +50만, 2명 이상 +100만)
   *   credit: 15000000,         // 신용카드 사용액
   *   checkCard: 5000000,       // 체크카드·현금영수증 사용액
   *   marketTransit: 2000000,   // 전통시장·대중교통 사용액 (공제율 40%)
   *   culture: 0,               // 문화체육 사용액 (공제율 30%, 총급여 7천만 이하만)
   *   pension: 3000000,         // 연금저축 납입액
   *   irp: 2000000,             // IRP(퇴직연금) 납입액
   *   donation: 1000000         // 기부금 (일반기부금)
   * }
   */
  function calcYearEnd(input) {
    input = input || {};

    var gross = nonNeg(input.gross);
    var dependents = nonNeg(input.dependents);
    var children = Math.floor(nonNeg(input.children));

    var credit = nonNeg(input.credit);
    var checkCard = nonNeg(input.checkCard);
    var marketTransit = nonNeg(input.marketTransit);
    var culture = nonNeg(input.culture);

    var over70 = gross > CARD.grossThreshold;

    // 총급여 7천만원 초과자는 문화체육 사용분을 별도 우대하지 않음 → 신용카드 사용분으로 합산(보수적 처리)
    var cultureEligible = over70 ? 0 : culture;
    if (over70 && culture > 0) {
      credit += culture;
      culture = 0;
    }

    var threshold = gross * CARD.thresholdRate; // 최저사용금액 (25%)
    var totalSpend = credit + checkCard + marketTransit + culture;
    var rawDeduction = credit * CARD.rateCredit
      + checkCard * CARD.rateCheck
      + marketTransit * CARD.rateMarketTransit
      + culture * CARD.rateCulture;

    // 최저사용금액 차감 순서: 신용카드(15%) → 체크·현금+문화체육(30%) → 전통시장·대중교통(40%)
    var remain = threshold;
    var takeCredit = Math.min(credit, remain);
    remain -= takeCredit;
    var checkBucket = checkCard + culture;
    var takeCheck = Math.min(checkBucket, remain);
    remain -= takeCheck;
    var takeMT = Math.min(marketTransit, remain);
    remain -= takeMT;

    var afterThreshold = rawDeduction
      - (takeCredit * CARD.rateCredit + takeCheck * CARD.rateCheck + takeMT * CARD.rateMarketTransit);
    if (afterThreshold < 0) { afterThreshold = 0; }

    // 기본한도 (2026년 귀속: 자녀 수에 따라 상향)
    var baseLimit;
    if (children >= 2) {
      baseLimit = over70 ? 3000000 : 4000000;
    } else if (children === 1) {
      baseLimit = over70 ? 2750000 : 3500000;
    } else {
      baseLimit = over70 ? CARD.baseLimitHigh : CARD.baseLimitLow;
    }
    var extraLimit = over70 ? CARD.extraLimitHigh : CARD.extraLimitLow;

    // 추가공제 대상: 전통시장·대중교통(+7천만 이하 문화체육) 사용분 × 공제율
    var extraCategoryDeduction = marketTransit * CARD.rateMarketTransit + culture * CARD.rateCulture;
    void cultureEligible;

    var basePart = Math.min(afterThreshold, baseLimit);
    var excessOverBase = Math.max(afterThreshold - baseLimit, 0);
    var extraPart = Math.min(excessOverBase, extraCategoryDeduction, extraLimit);
    var cardDeduction = roundWon(basePart + extraPart);

    var passed = totalSpend > threshold;
    var shortfall = Math.max(threshold - totalSpend, 0);
    var exceeded = Math.max(totalSpend - threshold, 0);
    var extraCategorySpend = marketTransit + (over70 ? 0 : culture);

    // ---- 연금계좌 세액공제 ----
    var pension = nonNeg(input.pension);
    var irp = nonNeg(input.irp);
    var pensionEligible = Math.min(pension, PENSION.savingsLimit);
    var irpEligible = Math.min(irp, Math.max(0, PENSION.combinedLimit - pensionEligible));
    var pensionCreditBase = pensionEligible + irpEligible;
    var pensionRate = gross <= PENSION.grossThreshold ? PENSION.rateLow : PENSION.rateHigh;
    var pensionCredit = pensionCreditBase * pensionRate;
    var pensionHeadroom = Math.max(0, PENSION.combinedLimit - pensionCreditBase);

    // ---- 기부금 세액공제 ----
    var donation = nonNeg(input.donation);
    var earnedIncome = Math.max(0, gross - earnedIncomeDeduction(gross));
    var donationLimit = earnedIncome * DONATION.incomeLimitRate;
    var donationEligible = Math.min(donation, donationLimit);
    var donationCredit = Math.min(donationEligible, DONATION.firstBracket) * DONATION.rateFirst
      + Math.max(donationEligible - DONATION.firstBracket, 0) * DONATION.rateOver;
    var donationCapApplied = donation > donationLimit;

    var taxCreditNational = pensionCredit + donationCredit;
    var localRate = 0.10;
    var taxCreditWithLocal = taxCreditNational * (1 + localRate);

    var marginalRate = estimateMarginalRate(gross, dependents);
    var marginalRateWithLocal = marginalRate * (1 + localRate);
    var cardDeductionSaving = cardDeduction * marginalRateWithLocal;

    return {
      gross: gross,
      dependents: dependents,
      children: children,
      over70: over70,
      // 카드 소득공제
      threshold: roundWon(threshold),
      totalSpend: roundWon(totalSpend),
      passed: passed,
      shortfall: roundWon(shortfall),
      exceeded: roundWon(exceeded),
      rawDeduction: roundWon(rawDeduction),
      afterThreshold: roundWon(afterThreshold),
      baseLimit: baseLimit,
      extraLimit: extraLimit,
      basePart: roundWon(basePart),
      extraPart: roundWon(extraPart),
      extraCategoryDeduction: roundWon(extraCategoryDeduction),
      extraCategorySpend: roundWon(extraCategorySpend),
      cardDeduction: cardDeduction,
      cardDeductionSaving: roundWon(cardDeductionSaving),
      // 연금계좌
      pensionEligible: roundWon(pensionEligible),
      irpEligible: roundWon(irpEligible),
      pensionCreditBase: roundWon(pensionCreditBase),
      pensionRate: pensionRate,
      pensionCredit: roundWon(pensionCredit),
      pensionHeadroom: roundWon(pensionHeadroom),
      // 기부금
      donation: donation,
      donationLimit: roundWon(donationLimit),
      donationEligible: roundWon(donationEligible),
      donationCredit: roundWon(donationCredit),
      donationCapApplied: donationCapApplied,
      // 합계
      taxCreditNational: roundWon(taxCreditNational),
      taxCreditWithLocal: roundWon(taxCreditWithLocal),
      marginalRate: marginalRate,
      marginalRateWithLocal: marginalRateWithLocal,
      estimatedTotalSaving: roundWon(cardDeductionSaving + taxCreditWithLocal)
    };
  }

  /**
   * simulateExtraSpend(input, amount, method)
   * 추가 결제를 가정했을 때 카드 소득공제 증가분과 예상 절세액을 계산.
   * method: 'check' (체크·현금 30%) | 'marketTransit' (전통시장·대중교통 40%) | 'credit' (신용카드 15%)
   */
  function simulateExtraSpend(input, amount, method) {
    input = input || {};
    var amt = nonNeg(amount);
    var base = calcYearEnd(input);
    var next = {};
    for (var k in input) {
      if (Object.prototype.hasOwnProperty.call(input, k)) { next[k] = input[k]; }
    }
    if (method === 'credit') {
      next.credit = nonNeg(input.credit) + amt;
    } else if (method === 'marketTransit') {
      next.marketTransit = nonNeg(input.marketTransit) + amt;
    } else {
      next.checkCard = nonNeg(input.checkCard) + amt;
    }
    var after = calcYearEnd(next);
    var deltaDeduction = after.cardDeduction - base.cardDeduction;
    var deltaSaving = deltaDeduction * base.marginalRateWithLocal;
    return {
      method: method === 'credit' || method === 'marketTransit' ? method : 'check',
      amount: roundWon(amt),
      baseDeduction: base.cardDeduction,
      afterDeduction: after.cardDeduction,
      deltaDeduction: roundWon(deltaDeduction),
      deltaSaving: roundWon(deltaSaving)
    };
  }

  /* =====================================================================
   * 3. 연봉·월급 실수령액 간이 계산기 (2026 / 2027 비교)
   * ===================================================================== */

  // 4대보험 근로자 본인 부담률 (2026-12-24 기준 공표·발표 자료)
  //  - 국민연금: 2026년 9.5%(근로자 4.75%) → 2027년 10.0%(근로자 5.0%) [국민연금법 개정, 매년 +0.5%p]
  //  - 건강보험: 2026년 7.19%(근로자 3.595%) → 2027년 7.19% 동결 (건정심 2026.9.8)
  //  - 장기요양: 2026년 0.9448% → 2027년 0.9994% (근로자 절반 부담 → 0.4724% / 0.4997%)
  //  - 고용보험(실업급여 계정): 2026년 1.8%(근로자 0.9%) → 2027년 2.0%(근로자 1.0%) 인상안 (시행령 개정 전)
  var SALARY_PROFILES = {
    '2026': {
      year: '2026',
      pension: 0.0475,       // 국민연금 근로자 부담
      health: 0.03595,       // 건강보험 근로자 부담
      ltc: 0.004724,         // 장기요양 근로자 부담 (0.9448% ÷ 2)
      employment: 0.0090,    // 고용보험 근로자 부담
      pensionCap: 6590000,   // 기준소득월액 상한 (2026.7~2027.6)
      employmentLabel: '2026년 1.8%의 절반'
    },
    '2027': {
      year: '2027',
      pension: 0.0500,
      health: 0.03595,       // 2027년 동결
      ltc: 0.004997,         // 0.9994% ÷ 2
      employment: 0.0100,    // 인상안 (2026.9 발표 · 시행령 개정 전)
      pensionCap: 6590000,
      employmentLabel: '인상안(2.0%) 반영 · 시행령 개정 전'
    }
  };

  var SALARY = {
    basicDeductionPerPerson: 1500000,  // 기본공제 1명당 150만원
    standardTaxCredit: 130000,         // 표준세액공제 13만원
    localTaxRate: 0.10,                // 지방소득세 10%
    workCreditLimitLow: 740000,
    workCreditLimitMid: 660000,
    workCreditLimitHigh: 500000,
    workCreditLimitTop: 200000
  };

  // 근로소득세액공제 (소득세법 §59의2)
  function calcWorkTaxCredit(computedTax) {
    var t = Math.max(0, computedTax);
    if (t <= 1300000) { return t * 0.55; }
    return 715000 + (t - 1300000) * 0.30;
  }

  // 근로소득세액공제 한도 (총급여 기준)
  function workTaxCreditLimit(gross) {
    var g = nonNeg(gross);
    if (g <= 33000000) { return SALARY.workCreditLimitLow; }
    if (g <= 70000000) { return Math.max(SALARY.workCreditLimitMid, 740000 - (g - 33000000) * 0.008); }
    if (g <= 120000000) { return Math.max(SALARY.workCreditLimitHigh, 660000 - (g - 70000000) * 0.005); }
    return Math.max(SALARY.workCreditLimitTop, 500000 - (g - 120000000) * 0.005);
  }

  /**
   * calcSalary(input)
   * input: {
   *   year: '2026' | '2027',
   *   annualSalary: 60000000,       // 연봉 (세전, 비과세 포함)
   *   nontaxable: 2400000,          // 연간 비과세액 (예: 식대 월 20만 × 12 = 240만)
   *   dependents: 0                 // 부양가족 수 (본인 제외 — 본인 기본공제는 자동 포함)
   * }
   */
  function calcSalary(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var p = SALARY_PROFILES[year];

    var annual = nonNeg(input.annualSalary);
    var nontaxable = Math.min(nonNeg(input.nontaxable), annual);
    var taxable = annual - nontaxable;
    var dependents = Math.floor(nonNeg(input.dependents));
    var monthlyTaxable = taxable / 12;

    // 월 보험료 (10원 단위 절사)
    var mPension = floor10(Math.min(monthlyTaxable, p.pensionCap) * p.pension);
    var mHealth = floor10(monthlyTaxable * p.health);
    var mLtc = floor10(monthlyTaxable * p.ltc);
    var mEmployment = floor10(monthlyTaxable * p.employment);

    var pension = mPension * 12;
    var health = mHealth * 12;
    var ltc = mLtc * 12;
    var employment = mEmployment * 12;
    var insuranceTotal = pension + health + ltc + employment;

    var earnedDeduction = earnedIncomeDeduction(taxable);
    var basicDeduction = SALARY.basicDeductionPerPerson * (1 + dependents);
    var taxableIncome = Math.max(0, taxable - earnedDeduction - basicDeduction - pension);

    var computedTax = bracketTax(taxableIncome);
    var workCredit = Math.min(calcWorkTaxCredit(computedTax), workTaxCreditLimit(taxable));
    var standardCredit = SALARY.standardTaxCredit;
    var incomeTax = Math.max(0, Math.round(computedTax - workCredit - standardCredit));
    var localTax = Math.round(incomeTax * SALARY.localTaxRate);

    var totalDeductions = insuranceTotal + incomeTax + localTax;
    var annualNet = annual - totalDeductions;
    var monthlyNet = Math.round(annualNet / 12 / 10) * 10;

    return {
      year: year,
      annualSalary: annual,
      nontaxable: nontaxable,
      taxable: taxable,
      monthlyTaxable: roundWon(monthlyTaxable),
      dependents: dependents,
      rates: {
        pension: p.pension,
        health: p.health,
        ltc: p.ltc,
        employment: p.employment,
        employmentLabel: p.employmentLabel
      },
      monthly: {
        pension: mPension,
        health: mHealth,
        ltc: mLtc,
        employment: mEmployment
      },
      pension: pension,
      health: health,
      ltc: ltc,
      employment: employment,
      insuranceTotal: insuranceTotal,
      earnedIncomeDeduction: roundWon(earnedDeduction),
      basicDeduction: basicDeduction,
      taxableIncome: roundWon(taxableIncome),
      computedTax: roundWon(computedTax),
      workTaxCredit: roundWon(workCredit),
      standardTaxCredit: standardCredit,
      incomeTax: incomeTax,
      localTax: localTax,
      totalDeductions: totalDeductions,
      annualNet: roundWon(annualNet),
      monthlyNet: monthlyNet,
      takeHomeRate: annual > 0 ? annualNet / annual : 0
    };
  }

  // 2026 vs 2027 비교
  function calcSalaryCompare(input) {
    input = input || {};
    var base = {};
    for (var k in input) {
      if (Object.prototype.hasOwnProperty.call(input, k)) { base[k] = input[k]; }
    }
    base.year = '2026';
    var y2026 = calcSalary(base);
    base.year = '2027';
    var y2027 = calcSalary(base);
    return {
      y2026: y2026,
      y2027: y2027,
      diffMonthly: y2027.monthlyNet - y2026.monthlyNet,
      diffAnnual: y2027.annualNet - y2026.annualNet
    };
  }

  /* =====================================================================
   * 4. 퇴직금 · 주휴수당 계산기
   *    - 퇴직금: 근로자퇴직급여보장법 §8, 근로기준법 시행령 §2
   *    - 주휴수당: 근로기준법 §55, 같은 법 시행령 §30
   * ===================================================================== */

  var SEVERANCE = {
    minServiceDays: 365,     // 계속근로 1년 이상
    minWeeklyHours: 15       // 1주 소정근로시간 15시간 이상 (주휴수당 대상)
  };

  /**
   * calcSeverance(input)
   * input: {
   *   serviceDays: 1461,        // 총 근속일수 (입사일~퇴사일, 양끝 포함)
   *   threeMonthPay: 9000000,   // 퇴직 전 3개월 지급 임금 총액
   *   threeMonthDays: 92        // 그 3개월의 달력 일수
   * }
   * 계산 규칙:
   *   1일 평균임금 = 최근 3개월 임금 총액 ÷ 3개월 일수
   *   퇴직금 = 1일 평균임금 × 30일 × (총 근속일수 ÷ 365)
   *   계속근로 1년(365일) 미만이면 법정 퇴직금 없음 → 0
   */
  function calcSeverance(input) {
    input = input || {};
    var serviceDays = Math.floor(nonNeg(input.serviceDays));
    var threeMonthPay = nonNeg(input.threeMonthPay);
    var threeMonthDays = nonNeg(input.threeMonthDays);
    var avgDailyWage = threeMonthDays > 0 ? threeMonthPay / threeMonthDays : 0;
    var serviceYears = serviceDays / 365;
    var eligible = serviceDays >= SEVERANCE.minServiceDays;
    var severance = eligible ? avgDailyWage * 30 * serviceYears : 0;

    return {
      serviceDays: serviceDays,
      serviceYears: serviceYears,
      eligible: eligible,
      threeMonthPay: roundWon(threeMonthPay),
      threeMonthDays: threeMonthDays,
      avgDailyWage: roundWon(avgDailyWage),
      severance: roundWon(severance)
    };
  }

  /**
   * calcWeeklyAllowance(input)
   * input: { hourlyWage: 10320, weeklyHours: 20 }
   * 계산 규칙:
   *   1주 소정근로시간 15시간 이상 + 소정근로일 개근 → 지급 대상
   *   주휴수당(1주) = min(주 소정근로시간, 40) ÷ 40 × 8시간 × 시급
   *   월 환산 = 1주 주휴수당 × 365 ÷ 84 (평균 4.345주)
   *   연 환산 = 1주 주휴수당 × 52주
   */
  function calcWeeklyAllowance(input) {
    input = input || {};
    var hourlyWage = nonNeg(input.hourlyWage);
    var weeklyHours = nonNeg(input.weeklyHours);
    var cappedHours = Math.min(weeklyHours, 40);
    var eligible = weeklyHours >= SEVERANCE.minWeeklyHours;
    var raw = eligible ? (cappedHours / 40) * 8 * hourlyWage : 0;

    return {
      hourlyWage: hourlyWage,
      weeklyHours: weeklyHours,
      cappedHours: cappedHours,
      eligible: eligible,
      weeklyAllowance: roundWon(raw),
      monthlyAllowance: roundWon(raw * 365 / 84),
      annualAllowance: roundWon(raw * 52)
    };
  }

  /* =====================================================================
   * 5. 대출 이자 · 원리금 상환 계산기
   *    - 원리금균등 / 원금균등 / 만기일시 3종 비교
   * ===================================================================== */

  var LOAN_METHODS = {
    equalPayment: '원리금균등',
    equalPrincipal: '원금균등',
    bullet: '만기일시'
  };

  /**
   * amortizeLoan(principal, monthlyRate, months, method)
   *   月 이자 = 남은 원금 × 월 이율(연 이율 ÷ 12)
   *   원리금균등: 매월 같은 상환액 A = P × r × (1+r)^n ÷ ((1+r)^n − 1), 마지막 달 잔액 정리
   *   원금균등: 매월 원금 P ÷ n 상환, 이자는 남은 원금에 비례해 감소
   *   만기일시: 매월 이자만 납부, 마지막 달에 원금 전액 상환
   *   schedule: 24개월 이하면 월별, 25개월 이상이면 연차별 요약
   */
  function amortizeLoan(principal, monthlyRate, months, method) {
    var totalInterest = 0;
    var totalPayment = 0;
    var firstPayment = 0;
    var lastPayment = 0;
    var fixedPayment = 0;
    var unit = months <= 24 ? 'month' : 'year';
    var groups = [];
    var current = null;

    if (method === 'equalPayment') {
      if (monthlyRate === 0) {
        fixedPayment = principal / months;
      } else {
        var growth = Math.pow(1 + monthlyRate, months);
        fixedPayment = principal * monthlyRate * growth / (growth - 1);
      }
    } else if (method === 'bullet') {
      fixedPayment = principal * monthlyRate; // 매월 이자만
    }

    var balance = principal;
    var equalPrincipalPart = principal / months;
    for (var k = 1; k <= months; k++) {
      var interest = balance * monthlyRate;
      var principalPart;
      var payment;
      if (method === 'equalPayment') {
        principalPart = k === months ? balance : fixedPayment - interest;
        payment = principalPart + interest;
      } else if (method === 'equalPrincipal') {
        principalPart = k === months ? balance : equalPrincipalPart;
        payment = principalPart + interest;
      } else {
        principalPart = k === months ? balance : 0;
        payment = principalPart + interest;
      }
      balance -= principalPart;
      if (balance < 0 && balance > -1e-6) { balance = 0; }

      totalInterest += interest;
      totalPayment += payment;
      if (k === 1) { firstPayment = payment; }
      lastPayment = payment;

      var idx = unit === 'month' ? k : Math.ceil(k / 12);
      if (!current || current.period !== idx) {
        if (current) { groups.push(current); }
        current = { period: idx, payment: 0, interest: 0, principal: 0, balance: 0 };
      }
      current.payment += payment;
      current.interest += interest;
      current.principal += principalPart;
      current.balance = balance;
    }
    if (current) { groups.push(current); }

    var schedule = [];
    for (var g = 0; g < groups.length; g++) {
      schedule.push({
        period: groups[g].period,
        payment: roundWon(groups[g].payment),
        interest: roundWon(groups[g].interest),
        principal: roundWon(groups[g].principal),
        balance: roundWon(groups[g].balance)
      });
    }

    return {
      monthlyPayment: method === 'equalPrincipal' ? null : roundWon(fixedPayment),
      firstPayment: roundWon(firstPayment),
      lastPayment: roundWon(lastPayment),
      totalInterest: roundWon(totalInterest),
      totalPayment: roundWon(totalPayment),
      scheduleUnit: unit,
      schedule: schedule
    };
  }

  /**
   * calcLoan(input)
   * input: {
   *   principal: 300000000,   // 대출 원금
   *   annualRate: 0.045,      // 연 이자율 (소수, 4.5% = 0.045)
   *   months: 360,            // 상환 기간(개월)
   *   method: 'equalPayment' | 'equalPrincipal' | 'bullet'
   * }
   */
  function calcLoan(input) {
    input = input || {};
    var principal = nonNeg(input.principal);
    var annualRate = nonNeg(input.annualRate);
    if (annualRate > 1) { annualRate = annualRate / 100; }
    var months = Math.floor(nonNeg(input.months));
    var method = LOAN_METHODS[input.method] ? input.method : 'equalPayment';
    var monthlyRate = annualRate / 12;

    if (months < 1 || principal <= 0) {
      return {
        principal: principal,
        annualRate: annualRate,
        months: months,
        monthlyRate: monthlyRate,
        method: method,
        monthlyPayment: 0,
        firstPayment: 0,
        lastPayment: 0,
        totalInterest: 0,
        totalPayment: 0,
        scheduleUnit: 'month',
        schedule: [],
        methods: {}
      };
    }

    var methods = {
      equalPayment: amortizeLoan(principal, monthlyRate, months, 'equalPayment'),
      equalPrincipal: amortizeLoan(principal, monthlyRate, months, 'equalPrincipal'),
      bullet: amortizeLoan(principal, monthlyRate, months, 'bullet')
    };
    var sel = methods[method];

    return {
      principal: principal,
      annualRate: annualRate,
      months: months,
      monthlyRate: monthlyRate,
      method: method,
      monthlyPayment: sel.monthlyPayment,
      firstPayment: sel.firstPayment,
      lastPayment: sel.lastPayment,
      totalInterest: sel.totalInterest,
      totalPayment: sel.totalPayment,
      scheduleUnit: sel.scheduleUnit,
      schedule: sel.schedule,
      methods: methods
    };
  }

  /* =====================================================================
   * 6. 적금 · 복리 · 배당 세후 계산기
   *    - 일반과세 15.4% (소득세 14% + 지방소득세 1.4%) vs ISA 9.9% 분리과세
   *    - ISA: 일반형 비과세 200만 원 / 서민형·농어민 400만 원, 초과분 9.9%
   * ===================================================================== */

  var SAVINGS_TAX = {
    generalRate: 0.154,        // 이자·배당소득세 (지방소득세 포함)
    isaRate: 0.099,            // ISA 분리과세 (지방소득세 포함)
    isaExemptGeneral: 2000000, // ISA 일반형 비과세 한도
    isaExemptLow: 4000000      // ISA 서민형·농어민 비과세 한도
  };

  /**
   * calcSavings(input)
   * input: {
   *   mode: 'installment' | 'lump' | 'dividend',
   *   monthly: 1000000,       // 적금 월 납입액
   *   principal: 10000000,    // 예금 원금 / 배당 투자금
   *   annualRate: 0.04,       // 연 이율 · 연 배당수익률 (소수, 4% = 0.04)
   *   months: 36,             // 기간(개월)
   *   compound: 'annual' | 'monthly' | 'simple',  // 예금 복리 방식
   *   reinvest: true,         // 배당 재투자 여부
   *   isaExempt: 2000000      // ISA 비과세 한도 (200만 / 400만)
   * }
   * 계산 규칙:
   *   적금(단리): 매월 초 납입 · 만기 일시 지급 → 월 납입액 × (연이율÷12) × n(n+1)÷2
   *   예금·복리: 연복리 P×((1+r)^(n/12)−1) / 월복리 P×((1+r/12)^n−1) / 단리 P×r×(n/12)
   *   배당: 재투자 시 연복리, 현금 수령 시 단리
   *   일반과세 = 수익 × 15.4%
   *   ISA = max(0, 수익 − 비과세 한도) × 9.9%
   *   비과세 = 0%
   */
  function calcSavings(input) {
    input = input || {};
    var mode = (input.mode === 'lump' || input.mode === 'dividend') ? input.mode : 'installment';
    var annualRate = nonNeg(input.annualRate);
    if (annualRate > 1) { annualRate = annualRate / 100; }
    var months = Math.max(0, Math.floor(nonNeg(input.months)));
    var monthly = nonNeg(input.monthly);
    var principal = nonNeg(input.principal);
    var compound = (input.compound === 'monthly' || input.compound === 'simple') ? input.compound : 'annual';
    var reinvest = input.reinvest === undefined ? true : !!input.reinvest;
    var isaExempt = nonNeg(input.isaExempt);
    if (isaExempt <= 0) { isaExempt = SAVINGS_TAX.isaExemptGeneral; }

    var invest = 0;
    var income = 0;
    var years = months / 12;

    if (mode === 'installment') {
      invest = monthly * months;
      income = monthly * (annualRate / 12) * months * (months + 1) / 2;
    } else if (mode === 'lump') {
      invest = principal;
      if (compound === 'simple') {
        income = principal * annualRate * years;
      } else if (compound === 'monthly') {
        income = principal * (Math.pow(1 + annualRate / 12, months) - 1);
      } else {
        income = principal * (Math.pow(1 + annualRate, years) - 1);
      }
    } else {
      invest = principal;
      if (reinvest) {
        income = principal * (Math.pow(1 + annualRate, years) - 1);
      } else {
        income = principal * annualRate * years;
      }
    }
    if (!(income > 0)) { income = 0; }

    function scenario(taxRate, exempt) {
      var exemptAmount = Math.min(income, exempt);
      var taxable = Math.max(0, income - exempt);
      var tax = taxable * taxRate;
      var netIncome = income - tax;
      return {
        exemptAmount: roundWon(exemptAmount),
        taxableIncome: roundWon(taxable),
        tax: roundWon(tax),
        netIncome: roundWon(netIncome),
        netTotal: roundWon(invest + netIncome),
        netYield: invest > 0 ? netIncome / invest : 0
      };
    }

    var general = scenario(SAVINGS_TAX.generalRate, 0);
    var isa = scenario(SAVINGS_TAX.isaRate, isaExempt);
    var exempt = scenario(0, income);

    return {
      mode: mode,
      annualRate: annualRate,
      months: months,
      years: years,
      compound: compound,
      reinvest: reinvest,
      isaExempt: isaExempt,
      invest: roundWon(invest),
      grossIncome: roundWon(income),
      grossTotal: roundWon(invest + income),
      grossYield: invest > 0 ? income / invest : 0,
      general: general,
      isa: isa,
      exempt: exempt,
      isaSaving: roundWon(general.tax - isa.tax)
    };
  }

  /* =====================================================================
   * 7. 주택 청약 가점 계산기 (84점 만점)
   *    - 무주택기간(최대 32점) + 부양가족 수(최대 35점) + 청약통장 가입기간(최대 17점)
   *    - 근거: 「주택공급에 관한 규칙」 제2조·별표 1 가점제 적용기준 (2026.11.24. 개정)
   * ===================================================================== */

  var HOUSING = {
    maxNoHouse: 32,
    maxDependents: 35,
    maxAccount: 17,
    maxTotal: 84,
    spouseAccountCap: 3,
    noHouseMaxYears: 15,
    accountMaxYears: 15
  };

  // 무주택기간 점수: 0 = 만 30세 미만 미혼 또는 유주택(0점), 1년 미만 2점, 1년마다 +2점, 15년 이상 32점
  function housingNoHouseScore(years) {
    var y = nonNeg(years);
    if (y <= 0) { return 0; }
    if (y < 1) { return 2; }
    if (y >= HOUSING.noHouseMaxYears) { return 32; }
    return 2 * Math.floor(y) + 2;
  }

  // 부양가족 수 점수: 0명 5점, 1명마다 +5점, 6명 이상 35점
  function housingDependentsScore(count) {
    var d = Math.floor(nonNeg(count));
    var s = 5 + 5 * d;
    return s > HOUSING.maxDependents ? HOUSING.maxDependents : s;
  }

  // 청약통장 가입기간 점수: 0 = 미가입(0점), 6개월 미만 1점, 6개월~1년 2점, 1년 이상 1년마다 +1점(3점~), 15년 이상 17점
  function housingAccountScore(years) {
    var y = nonNeg(years);
    if (y <= 0) { return 0; }
    if (y < 0.5) { return 1; }
    if (y < 1) { return 2; }
    if (y >= HOUSING.accountMaxYears) { return 17; }
    return Math.floor(y) + 2;
  }

  /**
   * calcHousingScore(input)
   * input: {
   *   noHouseYears: 5,          // 무주택기간(년). 0 = 만 30세 미만 미혼 또는 유주택(0점)
   *   dependents: 0,            // 부양가족 수 (본인 제외)
   *   accountYears: 5,          // 본인 청약통장 가입기간(년)
   *   spouseAccountYears: 0     // 배우자 청약통장 가입기간(년) — 50% 인정, 최대 3점
   * }
   * 계산 규칙:
   *   무주택기간 점수 + 부양가족 점수 + min(17, 본인 통장 점수 + min(3, 배우자 가입기간×50% 점수))
   */
  function calcHousingScore(input) {
    input = input || {};
    var noHouseYears = nonNeg(input.noHouseYears);
    var dependents = Math.floor(nonNeg(input.dependents));
    var accountYears = nonNeg(input.accountYears);
    var spouseAccountYears = nonNeg(input.spouseAccountYears);

    var noHouseScore = housingNoHouseScore(noHouseYears);
    var dependentsScore = housingDependentsScore(dependents);
    var ownAccountScore = housingAccountScore(accountYears);

    // 배우자 통장: 가입기간의 50%에 해당하는 기간을 점수표로 계산하고 최대 3점
    var spouseAccountScore = housingAccountScore(spouseAccountYears * 0.5);
    if (spouseAccountScore > HOUSING.spouseAccountCap) { spouseAccountScore = HOUSING.spouseAccountCap; }

    var accountRaw = ownAccountScore + spouseAccountScore;
    var accountScore = accountRaw > HOUSING.maxAccount ? HOUSING.maxAccount : accountRaw;

    return {
      noHouseYears: noHouseYears,
      noHouseScore: noHouseScore,
      noHouseMax: HOUSING.maxNoHouse,
      dependents: dependents,
      dependentsScore: dependentsScore,
      dependentsMax: HOUSING.maxDependents,
      accountYears: accountYears,
      ownAccountScore: ownAccountScore,
      spouseAccountYears: spouseAccountYears,
      spouseAccountScore: spouseAccountScore,
      accountScore: accountScore,
      accountMax: HOUSING.maxAccount,
      totalScore: noHouseScore + dependentsScore + accountScore,
      maxScore: HOUSING.maxTotal
    };
  }

  /* =====================================================================
   * 8. 자동차 취득세 · 할부 월납입금 계산기
   *    - 지방세법 §12①2: 비영업용 승용 7%, 경차 4%, 비영업용 승합·화물 5%, 영업용 4%
   *    - 취득세 과세표준 = 부가세 제외 차량가 (공장도가 + 개별소비세 + 교육세)
   *      → 부가세 포함 출고가 ÷ 1.1
   *    - 감면: 경차 75만 원 한도(2027.12.31까지), 전기·수소차 140만 원 한도(2026년 등록분)
   * ===================================================================== */

  var AUTO_TAX = {
    vatDivisor: 1.1,
    types: {
      passenger: { name: '승용차 (가솔린·디젤·하이브리드)', rate: 0.07, cap: 0 },
      compact:   { name: '경차 (경형 승용)',                rate: 0.04, cap: 750000 },
      eco:       { name: '전기·수소차 (승용)',              rate: 0.07, cap: 1400000 },
      van_truck: { name: '승합·화물차 (비영업용)',          rate: 0.05, cap: 0 },
      business:  { name: '영업용 자동차',                    rate: 0.04, cap: 0 }
    }
  };

  function getAutoType(key) {
    return AUTO_TAX.types[key] ? key : 'passenger';
  }

  /**
   * calcAutoTax(input)
   * input: {
   *   price: 30000000,       // 차량 가격 (부가세 포함 출고가)
   *   carType: 'passenger',  // passenger | compact | eco | van_truck | business
   *   downPayment: 3000000,  // 선수금(계약금)
   *   annualRate: 0.055,     // 연 할부금리 (소수)
   *   months: 60             // 할부 기간(개월)
   * }
   * 계산 규칙:
   *   과세표준 = 차량가 ÷ 1.1 (부가세 제외)
   *   산출 취득세 = 과세표준 × 세율
   *   감면액 = min(산출 취득세, 감면 한도) · 실납부 취득세 = 산출 취득세 − 감면액
   *   할부 원금 = 차량가 − 선수금
   *   월 납입금(원리금균등) = P × r × (1+r)^n ÷ ((1+r)^n − 1), r = 연금리 ÷ 12
   */
  function calcAutoTax(input) {
    input = input || {};
    var price = nonNeg(input.price);
    var carType = getAutoType(input.carType);
    var t = AUTO_TAX.types[carType];
    var downPayment = nonNeg(input.downPayment);
    var annualRate = nonNeg(input.annualRate);
    if (annualRate > 1) { annualRate = annualRate / 100; }
    var months = Math.floor(nonNeg(input.months));
    if (months > 120) { months = 120; }

    var taxBaseRaw = price / AUTO_TAX.vatDivisor;
    var taxBase = roundWon(taxBaseRaw);
    var grossTax = roundWon(taxBaseRaw * t.rate);
    var reduction = Math.min(grossTax, t.cap);
    var acquisitionTax = grossTax - reduction;

    var principal = Math.max(0, price - downPayment);
    var monthlyRate = annualRate / 12;
    var monthlyPayment = 0;
    var totalPayment = 0;
    var totalInterest = 0;
    if (principal > 0 && months >= 1) {
      var fixedPayment;
      if (monthlyRate === 0) {
        fixedPayment = principal / months;
      } else {
        var growth = Math.pow(1 + monthlyRate, months);
        fixedPayment = principal * monthlyRate * growth / (growth - 1);
      }
      monthlyPayment = roundWon(fixedPayment);
      totalPayment = roundWon(fixedPayment * months);
      totalInterest = roundWon(fixedPayment * months - principal);
    }

    var upfrontCost = downPayment + acquisitionTax;
    var totalOutlay = upfrontCost + totalPayment;

    return {
      price: roundWon(price),
      carType: carType,
      carTypeName: t.name,
      rate: t.rate,
      reductionCap: t.cap,
      taxBase: taxBase,
      grossTax: grossTax,
      reduction: reduction,
      acquisitionTax: acquisitionTax,
      downPayment: roundWon(downPayment),
      installmentPrincipal: roundWon(principal),
      annualRate: annualRate,
      months: months,
      monthlyPayment: monthlyPayment,
      totalInterest: totalInterest,
      totalPayment: totalPayment,
      upfrontCost: roundWon(upfrontCost),
      totalOutlay: roundWon(totalOutlay)
    };
  }

  /* =====================================================================
   * 9. 증여세 간이 계산기 (상속세 및 증여세법 §53·§55·§56·§69)
   *    - 증여재산공제(10년 합산): 배우자 6억 / 성인 자녀 5천만 / 미성년 자녀 2천만 / 기타 친족 1천만
   *    - 증여세 누진세율 10~50%, 과세표준 50만 원 미만 비과세, 신고세액공제 3%
   * ===================================================================== */

  var GIFT = {
    minimumTaxable: 500000,      // 과세최저한: 과세표준 50만 원 미만
    filingCreditRate: 0.03,      // 기한 내 신고 시 신고세액공제 3%
    relations: {
      spouse:     { name: '배우자',                            deduction: 600000000 },
      childAdult: { name: '성인 자녀 (직계존속→직계비속)',      deduction: 50000000 },
      childMinor: { name: '미성년 자녀 (만 19세 미만)',         deduction: 20000000 },
      descendant: { name: '직계비속(자녀·손자녀) → 부모·조부모', deduction: 50000000 },
      relative:   { name: '기타 친족 (4촌 이내 혈족·3촌 이내 인척)', deduction: 10000000 },
      other:      { name: '그 외 (공제 없음)',                  deduction: 0 }
    },
    brackets: [
      { limit: 100000000,  rate: 0.10, deduction: 0 },
      { limit: 500000000,  rate: 0.20, deduction: 10000000 },
      { limit: 1000000000, rate: 0.30, deduction: 60000000 },
      { limit: 3000000000, rate: 0.40, deduction: 160000000 },
      { limit: Infinity,   rate: 0.50, deduction: 460000000 }
    ]
  };

  function giftBracket(taxable) {
    for (var i = 0; i < GIFT.brackets.length; i++) {
      if (taxable <= GIFT.brackets[i].limit) { return GIFT.brackets[i]; }
    }
    return GIFT.brackets[GIFT.brackets.length - 1];
  }

  /**
   * calcGiftTax(input)
   * input: {
   *   relation: 'childAdult',       // spouse | childAdult | childMinor | descendant | relative | other
   *   giftAmount: 100000000         // 증여가액 (10년 내 같은 대상에게 받은 증여가 있으면 합산 금액)
   * }
   * 계산 규칙:
   *   과세표준 = max(0, 증여가액 − 증여재산공제)
   *   산출세액 = 과세표준 × 세율 − 누진공제 (과세표준 50만 원 미만이면 0)
   *   신고세액공제 = 산출세액 × 3% · 납부세액 = 산출세액 − 신고세액공제
   */
  function calcGiftTax(input) {
    input = input || {};
    var relation = GIFT.relations[input.relation] ? input.relation : 'childAdult';
    var rel = GIFT.relations[relation];
    var gift = nonNeg(input.giftAmount);

    var deduction = Math.min(gift, rel.deduction);
    var taxable = Math.max(0, gift - deduction);
    var belowMinimum = taxable > 0 && taxable < GIFT.minimumTaxable;
    var br = giftBracket(taxable);
    var appliedRate = taxable > 0 ? br.rate : 0;
    var progressiveDeduction = taxable > 0 ? br.deduction : 0;
    var computedTax = (taxable === 0 || belowMinimum)
      ? 0
      : Math.max(0, taxable * br.rate - br.deduction);
    computedTax = roundWon(computedTax);
    var filingCredit = roundWon(computedTax * GIFT.filingCreditRate);
    var payableTax = computedTax - filingCredit;
    var effectiveRate = gift > 0 ? payableTax / gift : 0;

    return {
      relation: relation,
      relationName: rel.name,
      giftAmount: roundWon(gift),
      deductionLimit: rel.deduction,
      deduction: roundWon(deduction),
      taxable: roundWon(taxable),
      appliedRate: appliedRate,
      progressiveDeduction: progressiveDeduction,
      belowMinimum: belowMinimum,
      computedTax: computedTax,
      filingCreditRate: GIFT.filingCreditRate,
      filingCredit: filingCredit,
      payableTax: payableTax,
      effectiveRate: effectiveRate
    };
  }

  /* =====================================================================
   * 10. 실업급여(구직급여) 모의 계산기 (2026년 이직자 기준)
   *    - 고용보험법 §45(최저기초일액)·§46(구직급여일액)·§50·별표 1(소정급여일수)
   *    - 같은 법 시행령 §68(기초일액 상한 113,500원, 2026.1.1. 이후 이직자)
   *    - 1일 구직급여 = 기초일액(평균임금) × 60%, 상한 68,100원 / 하한 최저임금 × 1일 소정근로시간 × 80%
   *    - 소정급여일수: 피보험기간·이직일 당시 연령(50세 이상 및 장애인)에 따라 120~270일
   * ===================================================================== */

  var UNEMPLOYMENT = {
    year: '2026',
    rate: 0.60,             // 구직급여일액 = 기초일액 × 60% (고용보험법 §46①1)
    baseDailyCap: 113500,   // 기초일액 상한 (시행령 §68, 2026.1.1. 이후 이직자)
    dailyCap: 68100,        // 1일 구직급여 상한 = 113,500 × 60%
    minWageHourly: 10320,   // 2026년 최저임금 시간급 (고용노동부 고시 제2025-47호)
    lowerRate: 0.80,        // 하한 = 최저임금 × 1일 소정근로시간 × 80% (고용보험법 §45④·§46①2)
    waitingDays: 7,         // 대기기간 (고용보험법 §49)
    monthDays: 30,          // 월 환산 30일
    cycleDays: 28,          // 실업인정 4주(28일) 단위
    // 소정급여일수 표 (고용보험법 별표 1): 피보험기간 하한 이상 ~ maxYears 미만
    durationTable: [
      { maxYears: 1,        under50: 120, over50: 120 },
      { maxYears: 3,        under50: 150, over50: 180 },
      { maxYears: 5,        under50: 180, over50: 210 },
      { maxYears: 10,       under50: 210, over50: 240 },
      { maxYears: Infinity, under50: 240, over50: 270 }
    ]
  };

  // 피보험기간(년)·50세 이상(장애인 포함) 여부 → 소정급여일수
  function unemploymentDays(insuredYears, over50) {
    var y = nonNeg(insuredYears);
    for (var i = 0; i < UNEMPLOYMENT.durationTable.length; i++) {
      var row = UNEMPLOYMENT.durationTable[i];
      if (y < row.maxYears) { return over50 ? row.over50 : row.under50; }
    }
    return over50 ? 270 : 240;
  }

  /**
   * calcUnemployment(input)
   * input: {
   *   dailyWage: 120000,      // 퇴직 전 3개월 일평균임금 = 기초일액 (원)
   *   insuredYears: 5,        // 고용보험 피보험기간 (년)
   *   over50: false,          // 이직일 현재 만 50세 이상 또는 장애인
   *   dailyHours: 8           // 1일 소정근로시간 (하한 계산용, 최대 8시간)
   * }
   * 계산 규칙:
   *   구직급여일액 = clamp(기초일액 × 60%, 하한, 상한)
   *   하한 = 최저임금 시간급 × 1일 소정근로시간 × 80%  (8시간 → 10,320 × 8 × 80% = 66,048원)
   *   상한 = 68,100원 (기초일액 상한 113,500원 × 60%)
   *   예상 총 수령액 = 구직급여일액 × 소정급여일수
   */
  function calcUnemployment(input) {
    input = input || {};
    var dailyWage = nonNeg(input.dailyWage);
    var insuredYears = nonNeg(input.insuredYears);
    var over50 = !!input.over50;
    var dailyHours = nonNeg(input.dailyHours);
    if (dailyHours <= 0) { dailyHours = 8; }
    if (dailyHours > 8) { dailyHours = 8; }

    var rawDaily = dailyWage * UNEMPLOYMENT.rate;
    var floorDaily = UNEMPLOYMENT.minWageHourly * dailyHours * UNEMPLOYMENT.lowerRate;
    var capDaily = UNEMPLOYMENT.dailyCap;
    var valid = dailyWage > 0;

    var daily = 0;
    var basis = 'none';
    if (valid) {
      daily = rawDaily;
      if (daily < floorDaily) { daily = floorDaily; }
      if (daily > capDaily) { daily = capDaily; }
      if (rawDaily >= capDaily) { basis = 'cap'; }
      else if (rawDaily <= floorDaily) { basis = 'floor'; }
      else { basis = 'rate'; }
    }

    var durationDays = unemploymentDays(insuredYears, over50);
    var totalBenefit = daily * durationDays;

    return {
      year: UNEMPLOYMENT.year,
      valid: valid,
      dailyWage: roundWon(dailyWage),
      rawDaily: roundWon(rawDaily),
      floorDaily: roundWon(floorDaily),
      capDaily: capDaily,
      dailyBenefit: roundWon(daily),
      basis: basis,
      over50: over50,
      insuredYears: insuredYears,
      dailyHours: dailyHours,
      durationDays: durationDays,
      totalBenefit: roundWon(totalBenefit),
      monthlyAmount: roundWon(daily * UNEMPLOYMENT.monthDays),
      fourWeekAmount: roundWon(daily * UNEMPLOYMENT.cycleDays),
      waitingDays: UNEMPLOYMENT.waitingDays,
      durationMonths: durationDays / UNEMPLOYMENT.monthDays
    };
  }

  /* =====================================================================
   * 11. 대환대출 갈아타기·중도상환수수료 손익 계산기
   *    - 원리금균등 상환 가정, 신규 대출 기간 = 기존 대출의 남은 기간
   *    - 중도상환수수료 = 잔액 × 수수료율 (실제 은행: 잔액 × 수수료율 × 잔존일수 ÷ 대출기간, 최대 3년)
   *    - 손익분기 = 월별 이자 절감 누적액이 (중도상환수수료 + 부대비용)을 넘는 개월 수
   * ===================================================================== */

  var REFINANCE = {
    defaultMonths: 240,
    prepayFeeNote: '잔액 × 수수료율 (실제 은행은 잔존일수 ÷ 대출기간, 최대 3년 기준으로 비례 계산)'
  };

  // 원리금균등 월 상환액
  function monthlyPaymentOf(principal, monthlyRate, months) {
    if (months <= 0) { return 0; }
    if (monthlyRate <= 0) { return principal / months; }
    var growth = Math.pow(1 + monthlyRate, months);
    return principal * monthlyRate * growth / (growth - 1);
  }

  /**
   * calcRefinance(input)
   * input: {
   *   balance: 300000000,     // 기존 대출 잔액
   *   oldRate: 0.048,         // 기존 연 금리 (소수, 4.8% = 0.048)
   *   newRate: 0.043,         // 신규 연 금리
   *   remainMonths: 240,      // 남은 기간(개월)
   *   prepayRate: 0.006,      // 중도상환수수료율 (소수, 0.6% = 0.006)
   *   newCost: 300000         // 신규 대출 부대비용 (인지세·근저당 설정비·취급수수료 등)
   * }
   * 계산 규칙:
   *   기존·신규 월 상환액 = P × r × (1+r)^n ÷ ((1+r)^n − 1)  (r = 연 금리 ÷ 12)
   *   총 이자 절감 = 기존 총이자 − 신규 총이자
   *   갈아타기 총비용 = 잔액 × 중도상환수수료율 + 신규 부대비용
   *   순절감액 = 총 이자 절감 − 갈아타기 총비용  (> 0 이면 갈아타기 유리)
   */
  function calcRefinance(input) {
    input = input || {};
    var balance = nonNeg(input.balance);
    var oldRate = nonNeg(input.oldRate);
    if (oldRate > 1) { oldRate = oldRate / 100; }
    var newRate = nonNeg(input.newRate);
    if (newRate > 1) { newRate = newRate / 100; }
    var months = Math.floor(nonNeg(input.remainMonths));
    var prepayRate = nonNeg(input.prepayRate);
    if (prepayRate > 1) { prepayRate = prepayRate / 100; }
    var newCost = nonNeg(input.newCost);

    var valid = balance > 0 && months > 0;
    var oldMonthlyRate = oldRate / 12;
    var newMonthlyRate = newRate / 12;
    var oldPayment = valid ? monthlyPaymentOf(balance, oldMonthlyRate, months) : 0;
    var newPayment = valid ? monthlyPaymentOf(balance, newMonthlyRate, months) : 0;
    var oldTotalInterest = valid ? oldPayment * months - balance : 0;
    var newTotalInterest = valid ? newPayment * months - balance : 0;
    var monthlySaving = oldPayment - newPayment;
    var interestSaved = oldTotalInterest - newTotalInterest;
    var prepayFee = balance * prepayRate;
    var totalCost = prepayFee + newCost;
    var netSaving = interestSaved - totalCost;

    // 손익분기: 월별 amortization으로 이자 절감 누적액을 계산
    var breakEvenMonths = null;
    if (valid && netSaving > 0) {
      if (totalCost <= 0) {
        breakEvenMonths = 0;
      } else {
        var cumSaved = 0;
        var bOld = balance;
        var bNew = balance;
        for (var m = 1; m <= months; m++) {
          var iOld = bOld * oldMonthlyRate;
          var iNew = bNew * newMonthlyRate;
          var pOld = oldPayment - iOld;
          var pNew = newPayment - iNew;
          if (m === months) { pOld = bOld; pNew = bNew; }
          bOld -= pOld;
          bNew -= pNew;
          if (bOld < 0 && bOld > -1e-6) { bOld = 0; }
          if (bNew < 0 && bNew > -1e-6) { bNew = 0; }
          cumSaved += (iOld - iNew);
          if (breakEvenMonths === null && cumSaved >= totalCost) { breakEvenMonths = m; }
        }
      }
    }

    return {
      valid: valid,
      balance: roundWon(balance),
      oldRate: oldRate,
      newRate: newRate,
      rateDiffPp: (oldRate - newRate) * 100,
      remainMonths: months,
      prepayRate: prepayRate,
      newCost: roundWon(newCost),
      prepayFee: roundWon(prepayFee),
      totalCost: roundWon(totalCost),
      oldMonthly: roundWon(oldPayment),
      newMonthly: roundWon(newPayment),
      monthlySaving: roundWon(monthlySaving),
      oldTotalInterest: roundWon(oldTotalInterest),
      newTotalInterest: roundWon(newTotalInterest),
      interestSaved: roundWon(interestSaved),
      netSaving: roundWon(netSaving),
      breakEvenMonths: breakEvenMonths,
      breakEvenYears: breakEvenMonths === null ? null : breakEvenMonths / 12,
      verdict: netSaving > 0 ? 'benefit' : 'stay'
    };
  }

  /* =====================================================================
   * 12. 2027 연말정산(2026년 귀속) 카드·월세·의료비 공제 간이 계산기
   *    - 신용카드 등 소득공제 (조세특례제한법 §126의2) — calcYearEnd의 카드 로직 재사용
   *    - 월세액 세액공제 (조세특례제한법 §95의2): 총급여 8,000만 이하, 5,500만 이하 17% / 초과 15%, 연 1,000만 한도
   *    - 의료비 세액공제 (소득세법 §59의4②): 총급여 3% 초과분 15%, 본인·6세 이하·65세 이상·장애인 등은 3% 문턱 없이 15%
   *    - 지방소득세 10% 포함 환산 (세액공제·소득공제 절세효과 × 1.1)
   * ===================================================================== */

  var YEAREND2027 = {
    taxYear: '2026',            // 2026년 귀속 (2027년 1~2월 연말정산)
    rent: {
      grossLimit: 80000000,     // 총급여 8,000만 원 이하
      rateThreshold: 55000000,  // 총급여 5,500만 원 이하 17%
      rateLow: 0.17,
      rateHigh: 0.15,
      annualLimit: 10000000    // 월세액 연 1,000만 원 한도
    },
    medical: {
      thresholdRate: 0.03,      // 총급여 3%
      rate: 0.15,               // 일반 의료비 15%
      generalPerPersonCap: 7000000 // 일반 부양가족 의료비 1인당 700만 원 한도
    },
    localRate: 0.10
  };

  /**
   * calcYearEnd2027(input)
   * input: {
   *   gross: 60000000,           // 총급여
   *   credit: 15000000,          // 신용카드 사용액
   *   checkCard: 5000000,        // 체크카드·현금영수증 사용액
   *   children: 0,               // 자녀 수 (카드 기본한도 상향)
   *   rentAnnual: 6000000,       // 연간 월세 지출액
   *   rentEligible: true,        // 무주택 세대주·전입신고 등 월세 공제 요건 충족
   *   medicalGeneral: 1000000,   // 일반 의료비 (총급여 3% 문턱 적용, 1인당 700만 한도)
   *   medicalSelf: 0             // 본인·6세 이하·65세 이상·장애인 의료비 (3% 문턱 없음)
   * }
   */
  function calcYearEnd2027(input) {
    input = input || {};
    var gross = nonNeg(input.gross);
    var credit = nonNeg(input.credit);
    var checkCard = nonNeg(input.checkCard);
    var children = Math.floor(nonNeg(input.children));
    var rentAnnual = nonNeg(input.rentAnnual);
    var rentUserEligible = input.rentEligible === undefined ? true : !!input.rentEligible;
    var medicalGeneral = nonNeg(input.medicalGeneral);
    var medicalSelf = nonNeg(input.medicalSelf);

    // 1) 신용카드 등 소득공제 — calcYearEnd 카드 로직 재사용 (연금·기부금 0)
    var card = calcYearEnd({
      gross: gross,
      dependents: 0,
      children: children,
      credit: credit,
      checkCard: checkCard
    });

    // 2) 월세액 세액공제
    var rentGrossOk = gross > 0 && gross <= YEAREND2027.rent.grossLimit;
    var rentEligible = rentGrossOk && rentUserEligible && rentAnnual > 0;
    var rentBase = Math.min(rentAnnual, YEAREND2027.rent.annualLimit);
    var rentRate = gross <= YEAREND2027.rent.rateThreshold ? YEAREND2027.rent.rateLow : YEAREND2027.rent.rateHigh;
    var rentCredit = rentEligible ? rentBase * rentRate : 0;

    // 3) 의료비 세액공제
    var medThreshold = gross * YEAREND2027.medical.thresholdRate;
    var medGeneralCapped = Math.min(medicalGeneral, YEAREND2027.medical.generalPerPersonCap);
    var medGeneralEligible = Math.max(0, medGeneralCapped - medThreshold);
    var medShortfall = Math.max(0, medThreshold - medGeneralCapped);
    var medSelfEligible = Math.max(0, medicalSelf - medShortfall);
    var medCredit = (medGeneralEligible + medSelfEligible) * YEAREND2027.medical.rate;

    var localFactor = 1 + YEAREND2027.localRate;
    var rentCreditWithLocal = rentCredit * localFactor;
    var medCreditWithLocal = medCredit * localFactor;
    var totalRefund = card.cardDeductionSaving + rentCreditWithLocal + medCreditWithLocal;

    return {
      taxYear: YEAREND2027.taxYear,
      gross: gross,
      children: children,
      credit: credit,
      checkCard: checkCard,
      threshold: card.threshold,
      totalSpend: card.totalSpend,
      passed: card.passed,
      shortfall: card.shortfall,
      exceeded: card.exceeded,
      rawDeduction: card.rawDeduction,
      afterThreshold: card.afterThreshold,
      baseLimit: card.baseLimit,
      extraLimit: card.extraLimit,
      cardDeduction: card.cardDeduction,
      marginalRate: card.marginalRate,
      marginalRateWithLocal: card.marginalRateWithLocal,
      cardSaving: card.cardDeductionSaving,
      rent: {
        annual: roundWon(rentAnnual),
        grossOk: rentGrossOk,
        userEligible: rentUserEligible,
        eligible: rentEligible,
        base: roundWon(rentBase),
        rate: rentRate,
        credit: roundWon(rentCredit),
        creditWithLocal: roundWon(rentCreditWithLocal)
      },
      medical: {
        threshold: roundWon(medThreshold),
        general: roundWon(medicalGeneral),
        generalCapped: roundWon(medGeneralCapped),
        generalEligible: roundWon(medGeneralEligible),
        self: roundWon(medicalSelf),
        selfEligible: roundWon(medSelfEligible),
        shortfallApplied: roundWon(medShortfall),
        rate: YEAREND2027.medical.rate,
        credit: roundWon(medCredit),
        creditWithLocal: roundWon(medCreditWithLocal)
      },
      totalRefund: roundWon(totalRefund)
    };
  }

  /* =====================================================================
   * 공개 API
   * ===================================================================== */

  var api = {
    // 상수
    CHANNELS: CHANNELS,
    SALARY_PROFILES: SALARY_PROFILES,
    CARD: CARD,
    PENSION: PENSION,
    DONATION: DONATION,
    TAX_BRACKETS: TAX_BRACKETS,
    SEVERANCE: SEVERANCE,
    LOAN_METHODS: LOAN_METHODS,
    SAVINGS_TAX: SAVINGS_TAX,
    HOUSING: HOUSING,
    AUTO_TAX: AUTO_TAX,
    GIFT: GIFT,
    UNEMPLOYMENT: UNEMPLOYMENT,
    REFINANCE: REFINANCE,
    YEAREND2027: YEAREND2027,
    // 함수
    getChannel: getChannel,
    calcSeller: calcSeller,
    calcYearEnd: calcYearEnd,
    simulateExtraSpend: simulateExtraSpend,
    calcSalary: calcSalary,
    calcSalaryCompare: calcSalaryCompare,
    calcSeverance: calcSeverance,
    calcWeeklyAllowance: calcWeeklyAllowance,
    calcLoan: calcLoan,
    calcSavings: calcSavings,
    calcHousingScore: calcHousingScore,
    calcAutoTax: calcAutoTax,
    calcGiftTax: calcGiftTax,
    calcUnemployment: calcUnemployment,
    calcRefinance: calcRefinance,
    calcYearEnd2027: calcYearEnd2027,
    // 보조
    unemploymentDays: unemploymentDays,
    monthlyPaymentOf: monthlyPaymentOf,
    housingNoHouseScore: housingNoHouseScore,
    housingDependentsScore: housingDependentsScore,
    housingAccountScore: housingAccountScore,
    giftBracket: giftBracket,
    earnedIncomeDeduction: earnedIncomeDeduction,
    bracketTax: bracketTax,
    bracketRate: bracketRate,
    estimateMarginalRate: estimateMarginalRate,
    workTaxCreditLimit: workTaxCreditLimit,
    calcWorkTaxCredit: calcWorkTaxCredit
  };

  root.MoneyEngine = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
