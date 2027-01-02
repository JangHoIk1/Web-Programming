/*!
 * MoneyTools 계산 엔진 (순수 계산 · DOM 의존 없음 · ES5 호환)
 * - 브라우저: <script src="js/engine.js"> 로 로드하면 window.MoneyEngine 사용 가능
 * - 테스트: tests/test_calculators.py 가 dukpy(JS 인터프리터)로 이 파일을 그대로 실행해 검증
 *
 * 기준일: 2026-12-27 (2026년 귀속 연말정산 / 2026·2027년 4대보험 요율 / 2026년 이직자 구직급여 / 중개보수·취득세 / 2025년 귀속 근로·자녀장려금)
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
   * 10. 실업급여(구직급여) 모의 계산기 (2026·2027년 이직자 기준)
   *    - 고용보험법 §45(최저기초일액)·§46(구직급여일액)·§46②·§47②·§50·별표 1(소정급여일수)
   *    - 같은 법 시행령 §68(기초일액 상한 113,500원, 2026.1.1. 이후 이직자)
   *    - 1일 구직급여 = 기초일액(평균임금) × 60%, 상한·하한 적용 (상한 < 하한이면 하한 우선 — 법 §46②)
   *    - 2026년 이직: 최저임금 10,320원 → 하한 66,048원, 상한 68,100원(113,500 × 60%)
   *    - 2027년 이직: 최저임금 10,700원(고용노동부 고시 제2026-60호) → 하한 68,480원
   *        · 상한 개정안: 기초일액 상한 10,700 × 8 × 1.374 = 117,614원 × 60% = 70,568원
   *          (고용노동부 공고 제2026-446호, 2026-09-22 입법예고 · 2026-12-27 기준 공포 전)
   *        · 현행 시행령 유지 시: 상한 68,100원 < 하한 68,480원 → 법 §46②에 따라 하한 우선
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
    // 2027년 상한 개정안: 기초일액 상한 = 이직일 최저임금 × 8시간 × 1,000분의 1,374
    //   10,700 × 8 × 1.374 = 117,614.4원 → 원 미만 버림 117,614원 × 60% = 70,568.64원 → 원 미만 버림 70,568원
    capAmendFactor: 1374,
    capAmendDivisor: 1000,
    capAmendBaseCap: 117614,
    capAmendDailyCap: 70568,
    // 소정급여일수 표 (고용보험법 별표 1): 피보험기간 하한 이상 ~ maxYears 미만
    durationTable: [
      { maxYears: 1,        under50: 120, over50: 120 },
      { maxYears: 3,        under50: 150, over50: 180 },
      { maxYears: 5,        under50: 180, over50: 210 },
      { maxYears: 10,       under50: 210, over50: 240 },
      { maxYears: Infinity, under50: 240, over50: 270 }
    ]
  };

  // 이직 연도별 최저임금·상한 기준 (2026 = 현행, 2027 = 최저임금 확정 + 상한 개정안)
  var UNEMPLOYMENT_PROFILES = {
    '2026': {
      year: '2026',
      minWageHourly: 10320,        // 고용노동부 고시 제2025-47호
      baseDailyCap: 113500,        // 시행령 §68 (2026.1.1. 이후 이직자 적용)
      dailyCap: 68100,             // 113,500 × 60%
      capStatus: 'current',
      capStatusLabel: '현행 시행령 시행 중'
    },
    '2027': {
      year: '2027',
      minWageHourly: 10700,        // 고용노동부 고시 제2026-60호 (2027.1.1. 시행)
      baseDailyCap: 113500,        // 현행 시행령 유지 시
      dailyCap: 68100,             // 현행 시행령 유지 시 상한 (하한 68,480원보다 낮아 하한 우선)
      amendedBaseDailyCap: 117614, // 개정안: 10,700 × 8 × 1.374 = 117,614.4 → 원 미만 버림
      amendedDailyCap: 70568,      // 개정안: 117,614.4 × 60% = 70,568.64 → 원 미만 버림
      capStatus: 'proposed',
      capStatusLabel: '개정안 · 공포 전 참고'
    }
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
   *   year: '2026' | '2027',  // 이직 연도 기준 (기본 2026)
   *   dailyWage: 120000,      // 퇴직 전 3개월 일평균임금 = 기초일액 (원)
   *   insuredYears: 5,        // 고용보험 피보험기간 (년)
   *   over50: false,          // 이직일 현재 만 50세 이상 또는 장애인
   *   dailyHours: 8           // 1일 소정근로시간 (하한 계산용, 최대 8시간)
   * }
   * 계산 규칙:
   *   1일 구직급여 = min(상한, max(하한, 기초일액 × 60%))  (상한 < 하한이면 하한 — 법 §46②)
   *   2026년 이직: 하한 = 10,320 × 소정근로시간 × 80% (8시간 66,048원) · 상한 = 113,500 × 60% = 68,100원
   *   2027년 이직: 하한 = 10,700 × 소정근로시간 × 80% (8시간 68,480원) · 상한 = 개정안 117,614 × 60% = 70,568원
   *     개정안은 2026-12-27 기준 공포 전. 현행 시행령(상한 68,100원) 유지 시 8시간은 하한 68,480원 우선.
   *   예상 총 수령액 = 구직급여일액 × 소정급여일수
   */
  function unemploymentApply(rawDaily, floorDaily, cap, valid) {
    if (!valid) { return { daily: 0, basis: 'none' }; }
    var adjusted = rawDaily < cap ? rawDaily : cap;
    var daily = adjusted < floorDaily ? floorDaily : adjusted;
    var basis = 'rate';
    if (floorDaily > cap) { basis = 'floor-overrides-cap'; }
    else if (rawDaily >= cap) { basis = 'cap'; }
    else if (rawDaily <= floorDaily) { basis = 'floor'; }
    return { daily: daily, basis: basis };
  }

  function calcUnemployment(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var profile = UNEMPLOYMENT_PROFILES[year];
    var dailyWage = nonNeg(input.dailyWage);
    var insuredYears = nonNeg(input.insuredYears);
    var over50 = !!input.over50;
    var dailyHours = nonNeg(input.dailyHours);
    if (dailyHours <= 0) { dailyHours = 8; }
    if (dailyHours > 8) { dailyHours = 8; }

    var rawDaily = dailyWage * UNEMPLOYMENT.rate;
    var floorDaily = profile.minWageHourly * dailyHours * UNEMPLOYMENT.lowerRate;
    var valid = dailyWage > 0;
    var is2027 = year === '2027';
    // 2027년 기본 계산은 상한 개정안(70,568원 · 공포 전 참고) 적용, 2026년은 현행 상한 68,100원
    var capDaily = is2027 ? profile.amendedDailyCap : profile.dailyCap;
    var baseCap = is2027 ? profile.amendedBaseDailyCap : profile.baseDailyCap;

    var main = unemploymentApply(rawDaily, floorDaily, capDaily, valid);
    var durationDays = unemploymentDays(insuredYears, over50);
    var daily = main.daily;
    var totalBenefit = daily * durationDays;

    var out = {
      year: profile.year,
      valid: valid,
      dailyWage: roundWon(dailyWage),
      rawDaily: roundWon(rawDaily),
      floorDaily: roundWon(floorDaily),
      capDaily: capDaily,
      baseDailyCap: baseCap,
      minWageHourly: profile.minWageHourly,
      capStatus: profile.capStatus,
      capStatusLabel: profile.capStatusLabel,
      dailyBenefit: roundWon(daily),
      basis: main.basis,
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

    if (is2027) {
      // 현행 시행령(상한 68,100원) 유지 시 — 하한 68,480원이 더 높으면 법 §46②에 따라 하한 지급
      var cur = unemploymentApply(rawDaily, floorDaily, profile.dailyCap, valid);
      out.currentCapDaily = profile.dailyCap;
      out.currentBasis = cur.basis;
      out.currentDailyBenefit = roundWon(cur.daily);
      out.currentTotalBenefit = roundWon(cur.daily * durationDays);
      out.floorOverridesCap = floorDaily > profile.dailyCap;
    }

    return out;
  }

  // 이직 연도 2026 vs 2027 비교 (같은 조건) — 2027년은 상한 개정안 기준
  function calcUnemploymentCompare(input) {
    input = input || {};
    var base = {};
    for (var k in input) {
      if (Object.prototype.hasOwnProperty.call(input, k)) { base[k] = input[k]; }
    }
    base.year = '2026';
    var y2026 = calcUnemployment(base);
    base.year = '2027';
    var y2027 = calcUnemployment(base);
    return {
      y2026: y2026,
      y2027: y2027,
      diffDaily: y2027.dailyBenefit - y2026.dailyBenefit,
      diffTotal: y2027.totalBenefit - y2026.totalBenefit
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
   * 13. 종합소득세 간이 계산기 (2026·2027년 귀속)
   *    - 기본세율: 소득세법 §55① 8단계 초과누진세율 6~45% (2023년 귀속 이후 동일, 2027년 시행판도 변경 없음)
   *    - 근로소득공제(§47)·근로소득세액공제(§59의2)·기본공제 1명당 150만원(§50)
   *    - 국민연금보험료 소득공제(§51의3), 표준세액공제 13만원(근로소득 있는 경우)/7만원(사업소득만)
   *      (소득세법 §59의4⑨ — 사업소득만 있는 경우 7만원, 성실사업자 12만원)
   *    - 인적용역 사업소득 원천징수(기납부세액): 2026년 지급분 3.3%(3%+0.3%)
   *      → 2027년 1월 1일 지급분부터 2.2%(2%+0.2%) [소득세법 §129①3, 법률 제22151호(2026.12.22 공포), 부칙 §16]
   *      (의료보건 용역·보험모집인·방문판매원·음료품 계약배달원은 3.3% 유지 → 입력에서 직접 조정)
   *    - 기본공제 대상 부양가족 소득요건: 2026년 귀속 소득금액 100만원(근로만 총급여 500만원)
   *      → 2027년 귀속부터 300만원(총급여 750만원) [소득세법 §50①, 법률 제22151호]
   *    - 지방소득세: 결정세액의 10% (지방세법 §92)
   * ===================================================================== */

  var INCOME_TAX = {
    basicDeductionPerPerson: 1500000,   // 기본공제 1명당 150만원
    standardCreditWithWork: 130000,     // 표준세액공제 — 근로소득 있는 경우 13만원
    standardCreditBusiness: 70000,      // 표준세액공제 — 사업소득만 있는 경우 7만원
    localTaxRate: 0.10,                 // 개인지방소득세 10%
    dependentIncomeLimit: {
      '2026': 1000000,                  // 2026년 귀속: 소득금액 100만원 이하 (근로만 총급여 500만원)
      '2027': 3000000                   // 2027년 귀속: 소득금액 300만원 이하 (근로만 총급여 750만원)
    },
    // 인적용역 원천징수 세율 (소득세 + 지방소득세)
    withholding: {
      '2026': { income: 0.03, local: 0.003, total: 0.033, label: '3.3% (소득세 3% + 지방소득세 0.3%)' },
      '2027': { income: 0.02, local: 0.002, total: 0.022, label: '2.2% (소득세 2% + 지방소득세 0.2%) · 2027.1.1 지급분부터' }
    },
    pensionRate: { '2026': 0.0475, '2027': 0.0500 }, // 근로자 국민연금 부담률 (연금보험료 소득공제 자동 반영)
    pensionCap: 6590000,                // 기준소득월액 상한 (2026.7~2027.6)
    pensionFloor: 410000                // 기준소득월액 하한 (2026.7~2027.6)
  };

  // 과세표준 구간 이름표 (UI 표시용)
  function bracketLabel(taxable) {
    var t = Math.max(0, num(taxable, 0));
    var names = [
      '6% 구간 (1,400만 원 이하)',
      '15% 구간 (1,400만~5,000만 원)',
      '24% 구간 (5,000만~8,800만 원)',
      '35% 구간 (8,800만~1억 5,000만 원)',
      '38% 구간 (1억 5,000만~3억 원)',
      '40% 구간 (3억~5억 원)',
      '42% 구간 (5억~10억 원)',
      '45% 구간 (10억 원 초과)'
    ];
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i].limit) { return names[i]; }
    }
    return names[names.length - 1];
  }

  /**
   * calcIncomeTax(input)
   * input: {
   *   year: '2026' | '2027',              // 귀속 연도 (2026년 귀속 = 2027년 5월 신고)
   *   incomeType: 'employee' | 'business' | 'freelance',
   *   gross: 50000000,                    // employee: 총급여 / business·freelance: 연간 총수입(매출)
   *   businessExpense: 20000000,          // business·freelance: 필요경비 (연간)
   *   dependents: 0,                      // 부양가족 수 (본인 제외)
   *   nationalPension: undefined,         // 국민연금 보험료 (연간). employee는 미입력 시 급여 기준 자동 계산
   *   healthInsurance: 0,                 // 건강보험료 (연간, 특별소득공제)
   *   otherDeductions: 0,                 // 기타 소득공제 (노란우산공제 등)
   *   prepaidTax: null                    // 기납부세액 (지방소득세 포함, 연간). null이면 자동 추정
   * }
   * 계산 규칙:
   *   employee: 소득금액 = 총급여 − 근로소득공제
   *   business/freelance: 소득금액 = max(0, 총수입 − 필요경비)
   *   과세표준 = max(0, 소득금액 − 기본공제(150만×(1+부양가족)) − 국민연금 − 건강보험료 − 기타)
   *   산출세액 = 과세표준 × 세율 − 누진공제
   *   세액공제 = 표준세액공제(근로 13만 / 사업 7만) + 근로소득세액공제(employee)
   *   결정세액 = max(0, 산출세액 − 세액공제) · 지방소득세 = 결정세액 × 10%
   *   기납부세액: freelance = 총수입 × 원천징수율(2026년 3.3% / 2027년 2.2%)
   *               employee = 연말정산 원천징수 추정액 (calcSalary의 소득세 + 지방소득세)
   *   정산액 = 기납부세액 − (결정세액 + 지방소득세)  → 양수 환급 / 음수 추가납부
   */
  function calcIncomeTax(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var incomeType = (input.incomeType === 'business' || input.incomeType === 'freelance') ? input.incomeType : 'employee';
    var isEmployee = incomeType === 'employee';

    var gross = nonNeg(input.gross);
    var dependents = Math.floor(nonNeg(input.dependents));
    var healthInsurance = nonNeg(input.healthInsurance);
    var otherDeductions = nonNeg(input.otherDeductions);

    // 1) 소득금액
    var earnedDeduction = 0;
    var businessExpense = 0;
    var incomeAmount = 0;
    if (isEmployee) {
      earnedDeduction = earnedIncomeDeduction(gross);
      incomeAmount = Math.max(0, gross - earnedDeduction);
      businessExpense = earnedDeduction;
    } else {
      businessExpense = Math.min(gross, nonNeg(input.businessExpense));
      incomeAmount = Math.max(0, gross - businessExpense);
    }

    // 2) 국민연금 보험료 소득공제 — 근로자는 미입력 시 급여로 자동 추정 (calcSalary와 동일 기준)
    var pensionAuto = false;
    var nationalPension;
    if (input.nationalPension === undefined || input.nationalPension === null || input.nationalPension === '') {
      if (isEmployee) {
        pensionAuto = true;
        var monthlyTaxable = Math.min(gross / 12, INCOME_TAX.pensionCap);
        if (monthlyTaxable < INCOME_TAX.pensionFloor) { monthlyTaxable = INCOME_TAX.pensionFloor; }
        nationalPension = gross > 0 ? floor10(monthlyTaxable * INCOME_TAX.pensionRate[year]) * 12 : 0;
      } else {
        nationalPension = 0;
      }
    } else {
      nationalPension = nonNeg(input.nationalPension);
    }

    // 3) 종합소득공제 → 과세표준
    var basicDeduction = INCOME_TAX.basicDeductionPerPerson * (1 + dependents);
    var totalDeduction = basicDeduction + nationalPension + healthInsurance + otherDeductions;
    var taxableBase = Math.max(0, incomeAmount - totalDeduction);

    // 4) 산출세액
    var computedTax = roundWon(bracketTax(taxableBase));
    var marginalRate = bracketRate(taxableBase);

    // 5) 세액공제
    var standardCredit = isEmployee ? INCOME_TAX.standardCreditWithWork : INCOME_TAX.standardCreditBusiness;
    var workCredit = 0;
    if (isEmployee && computedTax > 0) {
      workCredit = roundWon(Math.min(calcWorkTaxCredit(computedTax), workTaxCreditLimit(gross)));
    }
    var totalCredit = Math.min(computedTax, standardCredit + workCredit);
    var decisionTax = Math.max(0, computedTax - totalCredit);            // 결정세액 (국세)
    var localTax = roundWon(decisionTax * INCOME_TAX.localTaxRate);       // 개인지방소득세
    var totalDecision = decisionTax + localTax;

    // 6) 기납부세액
    var withholdingRate = INCOME_TAX.withholding[year].total;
    var prepaidSource = 'manual';
    var prepaid;
    if (input.prepaidTax !== undefined && input.prepaidTax !== null && input.prepaidTax !== '') {
      prepaid = nonNeg(input.prepaidTax);
    } else if (incomeType === 'freelance') {
      prepaid = roundWon(gross * withholdingRate);
      prepaidSource = 'withholding';
    } else if (isEmployee) {
      var sal = calcSalary({ year: year, annualSalary: gross, nontaxable: 0, dependents: dependents });
      prepaid = sal.incomeTax + sal.localTax;
      prepaidSource = 'salary';
    } else {
      prepaid = 0;
      prepaidSource = 'none';
    }

    var settlement = prepaid - totalDecision; // 양수 = 환급, 음수 = 추가납부
    var refund = settlement > 0 ? settlement : 0;
    var additional = settlement < 0 ? -settlement : 0;

    return {
      year: year,
      incomeType: incomeType,
      gross: roundWon(gross),
      dependents: dependents,
      // 소득금액 산정
      earnedDeduction: roundWon(earnedDeduction),
      businessExpense: roundWon(businessExpense),
      incomeAmount: roundWon(incomeAmount),
      // 소득공제
      basicDeduction: roundWon(basicDeduction),
      nationalPension: roundWon(nationalPension),
      pensionAuto: pensionAuto,
      healthInsurance: roundWon(healthInsurance),
      otherDeductions: roundWon(otherDeductions),
      totalDeduction: roundWon(totalDeduction),
      taxableBase: roundWon(taxableBase),
      // 세액
      computedTax: computedTax,
      marginalRate: marginalRate,
      bracketLabel: bracketLabel(taxableBase),
      standardCredit: standardCredit,
      workCredit: workCredit,
      totalCredit: roundWon(totalCredit),
      decisionTax: decisionTax,
      localTax: localTax,
      totalDecision: totalDecision,
      // 기납부·정산
      withholdingRate: withholdingRate,
      prepaid: roundWon(prepaid),
      prepaidSource: prepaidSource,
      settlement: roundWon(settlement),
      refund: roundWon(refund),
      additional: roundWon(additional),
      effectiveRate: gross > 0 ? totalDecision / gross : 0,
      dependentIncomeLimit: INCOME_TAX.dependentIncomeLimit[year]
    };
  }

  /* =====================================================================
   * 14. 전월세 전환율·적정 보증금 계산기
   *    - 근거: 주택임대차보호법 §7의2, 같은 법 시행령 §9
   *      월세 전환 상한 = min(연 10%, 한국은행 기준금리 + 연 2%p)
   *    - 한국은행 기준금리 2026.11.26~ 연 3.25% → 법정 상한 연 5.25%
   *    - 전월세 전환율(%) = 월세 × 12 ÷ (전세보증금 − 월세보증금) × 100
   *    - 월세 상한 = (전세보증금 − 남길 보증금) × 상한 전환율 ÷ 12
   * ===================================================================== */

  var JEONSE = {
    baseRate: 0.0325,        // 한국은행 기준금리 (2026.11.26 인상, 연 3.25%)
    legalAddRate: 0.02,      // 시행령 §9 제2항: 기준금리 + 연 2%p
    legalMaxRate: 0.10,      // 시행령 §9 제1항: 연 10%
    defaultLoanRate: 0.0477, // HF 보증 전세대출 평균 금리 (2026년 11월 취급분, 은행연합회 공시)
    defaultLoanRatio: 0.80   // HF 일반전세자금보증 보증비율 (수도권·규제지역 80%)
  };

  // 법정 월차임 전환율 상한 = min(10%, 기준금리 + 2%p)
  function jeonseLegalCap(baseRate) {
    var base = baseRate === undefined || baseRate === null || baseRate === '' ? JEONSE.baseRate : nonNeg(baseRate);
    if (base > 1) { base = base / 100; }
    var cap = base + JEONSE.legalAddRate;
    return cap < JEONSE.legalMaxRate ? cap : JEONSE.legalMaxRate;
  }

  /**
   * calcJeonse(input)
   * input: {
   *   mode: 'evaluate' | 'toMonthly' | 'toDeposit',
   *   jeonseDeposit: 300000000,   // 전세보증금 (전세 시세)
   *   deposit: 50000000,          // 월세(반전세) 보증금
   *   monthlyRent: 1000000,       // 월세 (evaluate 모드에서 입력)
   *   conversionRate: 0.0525,     // 적용 전환율 (소수). 0/미입력이면 법정 상한
   *   baseRate: 0.0325,           // 계약일 한국은행 기준금리 (소수)
   *   loanRate: 0.0477,           // 전세대출 금리 (소수)
   *   loanRatio: 0.8              // 전세대출 비율 (추가 보증금 대비)
   * }
   * 계산 규칙:
   *   evaluate: 전환율 = 월세 × 12 ÷ (전세 − 보증금) → 법정 상한 초과 여부 판정
   *   toMonthly: 월세 = (전세 − 보증금) × 적용 전환율 ÷ 12
   *   toDeposit: 보증금 = 전세 − 월세 × 12 ÷ 적용 전환율
   *   대출이자 비교: 전세대출 = (전세 − 보증금) × 대출비율 × 대출금리 ÷ 12 vs 월세
   */
  function calcJeonse(input) {
    input = input || {};
    var mode = (input.mode === 'toMonthly' || input.mode === 'toDeposit') ? input.mode : 'evaluate';
    var jeonseDeposit = nonNeg(input.jeonseDeposit);
    var depositIn = nonNeg(input.deposit);
    var monthlyIn = nonNeg(input.monthlyRent);

    var baseRate = nonNeg(input.baseRate);
    if (input.baseRate === undefined || input.baseRate === null || input.baseRate === '') { baseRate = JEONSE.baseRate; }
    if (baseRate > 1) { baseRate = baseRate / 100; }
    var legalCap = jeonseLegalCap(baseRate);

    var conversionRate = nonNeg(input.conversionRate);
    if (conversionRate > 1) { conversionRate = conversionRate / 100; }
    var rateUsed = conversionRate > 0 ? conversionRate : legalCap;

    var loanRate = nonNeg(input.loanRate);
    if (input.loanRate === undefined || input.loanRate === null || input.loanRate === '') { loanRate = JEONSE.defaultLoanRate; }
    if (loanRate > 1) { loanRate = loanRate / 100; }
    var loanRatio = nonNeg(input.loanRatio);
    if (input.loanRatio === undefined || input.loanRatio === null || input.loanRatio === '') { loanRatio = JEONSE.defaultLoanRatio; }
    if (loanRatio > 1) { loanRatio = loanRatio / 100; }
    if (loanRatio > 1) { loanRatio = 1; }

    var validBase = jeonseDeposit > 0;
    var deposit = depositIn;
    var monthlyRent = monthlyIn;
    var diffDeposit = Math.max(0, jeonseDeposit - depositIn);

    if (mode === 'toMonthly') {
      // 보증금 → 월세
      monthlyRent = diffDeposit * rateUsed / 12;
    } else if (mode === 'toDeposit') {
      // 월세 → 보증금 (전환율 0이면 계산 불가)
      if (rateUsed > 0) {
        deposit = jeonseDeposit - (monthlyIn * 12) / rateUsed;
        if (deposit < 0) { deposit = 0; }
      } else {
        deposit = jeonseDeposit;
      }
      monthlyRent = monthlyIn;
    }
    diffDeposit = Math.max(0, jeonseDeposit - deposit);

    // 적용 조건의 전환율
    var computedRate = (diffDeposit > 0 && monthlyRent > 0) ? (monthlyRent * 12) / diffDeposit : 0;
    var rateShown = mode === 'evaluate' ? computedRate : rateUsed;
    var overCap = rateShown > legalCap + 1e-9;
    var capGapPp = (rateShown - legalCap) * 100;

    // 법정 상한 기준 적정 월세·적정 보증금
    var monthlyAtCap = diffDeposit * legalCap / 12;
    var depositAtCap = (monthlyRent > 0 && legalCap > 0) ? Math.max(0, jeonseDeposit - (monthlyRent * 12) / legalCap) : jeonseDeposit;
    var excessMonthly = monthlyRent > monthlyAtCap ? monthlyRent - monthlyAtCap : 0;

    // 전세대출 이자 비교 (월세보증금 → 전세보증금으로 올리기 위해 추가로 빌리는 금액 기준)
    var incrementalDeposit = diffDeposit;
    var loanAmount = incrementalDeposit * loanRatio;
    var ownMoney = incrementalDeposit - loanAmount;
    var loanInterestMonthly = loanAmount * loanRate / 12;
    var loanInterestAnnual = loanAmount * loanRate;
    var monthlyRentAnnual = monthlyRent * 12;
    var monthlyDifference = monthlyRent - loanInterestMonthly; // 양수 = 전세대출 이자가 월세보다 적음(전세 유리)
    var annualDifference = monthlyRentAnnual - loanInterestAnnual;
    var verdict = 'same';
    if (monthlyDifference > 0.5) { verdict = 'jeonse'; }
    else if (monthlyDifference < -0.5) { verdict = 'monthly'; }

    return {
      mode: mode,
      valid: validBase && (mode !== 'evaluate' || (diffDeposit > 0 && monthlyIn > 0)),
      jeonseDeposit: roundWon(jeonseDeposit),
      deposit: roundWon(deposit),
      monthlyRent: roundWon(monthlyRent),
      diffDeposit: roundWon(diffDeposit),
      baseRate: baseRate,
      legalCap: legalCap,
      conversionRate: rateUsed,
      computedRate: computedRate,
      rateShown: rateShown,
      overCap: overCap,
      capGapPp: capGapPp,
      monthlyAtCap: roundWon(monthlyAtCap),
      depositAtCap: roundWon(depositAtCap),
      excessMonthly: roundWon(excessMonthly),
      // 대출이자 비교
      loanRate: loanRate,
      loanRatio: loanRatio,
      loanAmount: roundWon(loanAmount),
      ownMoney: roundWon(ownMoney),
      loanInterestMonthly: roundWon(loanInterestMonthly),
      loanInterestAnnual: roundWon(loanInterestAnnual),
      monthlyRentAnnual: roundWon(monthlyRentAnnual),
      monthlyDifference: roundWon(monthlyDifference),
      annualDifference: roundWon(annualDifference),
      verdict: verdict
    };
  }

  /* =====================================================================
   * 15. 4대보험(국민연금·건강·장기요양·고용·산재) 부담금 계산기 (2026 / 2027)
   *    - 국민연금: 2026년 9.5%(각 4.75%) → 2027년 10.0%(각 5.0%) [국민연금법 부칙 제4조]
   *      기준소득월액 상한 659만 원·하한 41만 원 (2026.7~2027.6)
   *    - 건강보험: 7.19%(각 3.595%) 2026·2027 동결 [건정심 2026.9.8]
   *    - 장기요양: 2026년 0.9448%(건보료의 13.14%) → 2027년 0.9994%(건보료의 13.90%)
   *      [노인장기요양보험법 시행령 §4, 2026.12.22 국무회의 의결]
   *    - 고용보험(실업급여): 2026년 1.8%(각 0.9%) → 2027년 2.0%(각 1.0%) 인상안 [시행령 공포 전]
   *    - 고용안정·직업능력개발: 사업주만 0.25% / 0.45% / 0.65% / 0.85% [보험료징수법 시행령 §12]
   *    - 산재보험: 사업주 전액, 업종별 요율 + 출퇴근재해 0.6‰ [고용노동부고시 제2025-91호, 2026년]
   * ===================================================================== */

  var INSURANCE_PROFILES = {
    '2026': {
      year: '2026',
      pension: 0.0475,
      health: 0.03595,
      ltc: 0.004724,
      ltcRatioOfHealth: 0.1314,
      employment: 0.0090,
      employmentLabel: '2026년 1.8%의 절반'
    },
    '2027': {
      year: '2027',
      pension: 0.0500,
      health: 0.03595,
      ltc: 0.004997,
      ltcRatioOfHealth: 0.1390,
      employment: 0.0100,
      employmentLabel: '인상안(2.0%) 반영 · 시행령 공포 전'
    }
  };

  var INSURANCE = {
    pensionCap: 6590000,
    pensionFloor: 410000,
    stabilityRates: {
      under150: 0.0025,
      priority150: 0.0045,
      under1000: 0.0065,
      over1000: 0.0085
    },
    stabilityNames: {
      under150: '상시근로자 150인 미만',
      priority150: '150인 이상 우선지원대상기업',
      under1000: '150인 이상 ~ 1,000인 미만',
      over1000: '1,000인 이상·국가·지방자치단체'
    },
    commutePermille: 0.6, // 출퇴근재해 요율 (전 업종 공통, 2026년 고시)
    industries: [
      { key: 'average',       name: '전체 평균',                    permille: 14.1, commute: true },
      { key: 'finance',       name: '금융 및 보험업',                permille: 5 },
      { key: 'prof',          name: '전문·보건·교육·여가 서비스업',  permille: 6 },
      { key: 'electronics',   name: '전기기계·전자제품 제조업',      permille: 6 },
      { key: 'realty',        name: '부동산 및 임대업',              permille: 7 },
      { key: 'retail',        name: '도소매·음식·숙박업',            permille: 8 },
      { key: 'facility',      name: '시설관리 및 사업지원 서비스업', permille: 8 },
      { key: 'other',         name: '기타의 각종사업',               permille: 8 },
      { key: 'publish',       name: '출판·인쇄·제본업',              permille: 9 },
      { key: 'telecom',       name: '통신업',                       permille: 9 },
      { key: 'food',          name: '식료품 제조업',                 permille: 16 },
      { key: 'transport',     name: '육상 및 수상운수업',            permille: 18 },
      { key: 'construction',  name: '건설업',                       permille: 35 },
      { key: 'custom',        name: '직접 입력 (%)',                 permille: 0 }
    ]
  };

  function getIndustry(key) {
    for (var i = 0; i < INSURANCE.industries.length; i++) {
      if (INSURANCE.industries[i].key === key) { return INSURANCE.industries[i]; }
    }
    return INSURANCE.industries[0];
  }

  /**
   * calcInsurance(input)
   * input: {
   *   year: '2026' | '2027',
   *   monthlySalary: 3000000,   // 세전 월 급여 (비과세 포함)
   *   nontaxable: 0,            // 월 비과세액 (예: 식대 20만)
   *   companySize: 'under150' | 'priority150' | 'under1000' | 'over1000',
   *   industry: 'prof' | ... | 'custom' | 'average',
   *   industryRate: 0.0147      // custom일 때 연 산재보험료율 (소수)
   * }
   * 계산 규칙:
   *   보수월액 = 월 급여 − 월 비과세액
   *   국민연금 = floor10( clamp(보수월액, 41만, 659만) × 요율 ) [근로자·사업주 각각]
   *   건강보험 = floor10( 보수월액 × 3.595% )
   *   장기요양 = floor10( 건강보험료 × (0.9448/7.19 또는 0.9994/7.19) )
   *   고용보험(실업급여) = floor10( 보수월액 × 0.9% / 1.0% )
   *   고용안정·직업능력개발 = floor10( 보수월액 × 규모별 0.25~0.85% ) [사업주만]
   *   산재보험 = floor10( 보수월액 × (업종 ‰ + 출퇴근 0.6‰) ÷ 1000 ) [사업주만]
   */
  function calcInsurance(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var p = INSURANCE_PROFILES[year];

    var monthlySalary = nonNeg(input.monthlySalary);
    var nontaxable = Math.min(nonNeg(input.nontaxable), monthlySalary);
    var monthlyBase = Math.max(0, monthlySalary - nontaxable);

    var companySize = INSURANCE.stabilityRates[input.companySize] ? input.companySize : 'under150';
    var stabilityRate = INSURANCE.stabilityRates[companySize];

    var industry = getIndustry(input.industry || 'average');
    var industryRate;
    if (industry.key === 'custom') {
      industryRate = nonNeg(input.industryRate);
      if (industryRate > 1) { industryRate = industryRate / 100; }
    } else {
      var permille = industry.permille + (industry.commute === false ? 0 : INSURANCE.commutePermille);
      industryRate = permille / 1000;
    }

    var hasSalary = monthlyBase > 0;
    var pensionBase = monthlyBase;
    if (pensionBase > 0) {
      if (pensionBase < INSURANCE.pensionFloor) { pensionBase = INSURANCE.pensionFloor; }
      if (pensionBase > INSURANCE.pensionCap) { pensionBase = INSURANCE.pensionCap; }
    }

    var wPension = hasSalary ? floor10(pensionBase * p.pension) : 0;
    var wHealth = hasSalary ? floor10(monthlyBase * p.health) : 0;
    var wLtc = hasSalary ? floor10(wHealth * p.ltcRatioOfHealth) : 0;
    var wEmployment = hasSalary ? floor10(monthlyBase * p.employment) : 0;
    var workerTotal = wPension + wHealth + wLtc + wEmployment;

    var ePension = wPension;
    var eHealth = wHealth;
    var eLtc = wLtc;
    var eEmployment = wEmployment;
    var eStability = hasSalary ? floor10(monthlyBase * stabilityRate) : 0;
    var eIndustrial = hasSalary ? floor10(monthlyBase * industryRate) : 0;
    var employerTotal = ePension + eHealth + eLtc + eEmployment + eStability + eIndustrial;

    var monthlyTotalCost = monthlySalary + employerTotal;
    var netAfterInsurance = monthlySalary - workerTotal;

    return {
      year: year,
      monthlySalary: roundWon(monthlySalary),
      nontaxable: roundWon(nontaxable),
      monthlyBase: roundWon(monthlyBase),
      pensionBase: roundWon(pensionBase),
      companySize: companySize,
      companySizeName: INSURANCE.stabilityNames[companySize],
      stabilityRate: stabilityRate,
      industry: industry.key,
      industryName: industry.name,
      industryRate: industryRate,
      rates: {
        pension: p.pension,
        health: p.health,
        ltc: p.ltc,
        ltcRatioOfHealth: p.ltcRatioOfHealth,
        employment: p.employment,
        employmentLabel: p.employmentLabel
      },
      // 근로자 부담 (월)
      worker: {
        pension: wPension,
        health: wHealth,
        ltc: wLtc,
        employment: wEmployment,
        total: workerTotal
      },
      // 사업주 부담 (월)
      employer: {
        pension: ePension,
        health: eHealth,
        ltc: eLtc,
        employment: eEmployment,
        stability: eStability,
        industrial: eIndustrial,
        total: employerTotal
      },
      totalBoth: workerTotal + employerTotal,
      monthlyTotalCost: roundWon(monthlyTotalCost),   // 급여 + 사업주 부담
      netAfterInsurance: roundWon(netAfterInsurance), // 급여 − 근로자 부담 (세금 제외)
      // 연간 환산
      annual: {
        workerTotal: workerTotal * 12,
        employerTotal: employerTotal * 12,
        totalBoth: (workerTotal + employerTotal) * 12,
        totalCost: roundWon(monthlyTotalCost) * 12
      },
      employerBurdenRate: monthlySalary > 0 ? employerTotal / monthlySalary : 0
    };
  }


  /* =====================================================================
   * 16. 연금저축·IRP 세액공제 & 수령액 시뮬레이터 (2026·2027년 귀속)
   *    - 세액공제 대상 한도: 연금저축 600만 원, 연금저축+IRP 합산 900만 원
   *      (IRP 단독 900만 원) [소득세법 §59의3①, §59조의3 단서]
   *    - 연간 납입 한도 1,800만 원(세액공제 한도와 별개)
   *    - ISA 만기자금을 연금계좌로 전환: 전환금액의 10%, 최대 300만 원 추가 공제 [§59의3③④]
   *    - 공제율: 종합소득금액 4,500만 원 이하(근로소득만 있으면 총급여 5,500만 원 이하) 15%,
   *      초과 12% (지방소득세 포함 16.5% / 13.2%)
   *    - 2027.1.1. 시행 소득세법 개정(법률 제22151호, 2026.12.22.): 청년의 퇴직연금계좌(IRP)
   *      납입액은 소득 수준과 무관하게 15%(지방세 포함 16.5%) — 청년 범위는 시행령으로 정함(시행령 전)
   *    - 연금소득세(지방소득세 포함): 70세 미만 5.5%, 70~79세 4.4%, 80세 이상 3.3%,
   *      종신계약 연금 3.3% [소득세법 §129①5호의2, 2026.1.1. 이후 수령분]
   *    - 사적연금 분리과세 기준: 연 1,500만 원 [소득세법 §14③9호 다목] — 초과 시 그해 연금 전액에
   *      16.5% 분리과세 또는 종합과세 중 선택
   *    - 연금 외 수령(중도해지 등): 세액공제 받은 납입금+운용수익에 기타소득세 16.5%
   *    - 일반과세(연금계좌 미이용): 이자·배당소득세 15.4%
   * ===================================================================== */

  var PENSION_SAVING = {
    savingLimit: 6000000,
    combinedLimit: 9000000,
    contributionLimit: 18000000,
    isaTransferRate: 0.10,
    isaTransferCap: 3000000,
    grossThreshold: 55000000,
    lowRate: 0.165,
    highRate: 0.132,
    lowRateNational: 0.15,
    highRateNational: 0.12,
    separateLimit: 15000000,
    ageRates: {
      under70: 0.055,
      age70: 0.044,
      age80: 0.033,
      lifelong: 0.033
    },
    ageNames: {
      under70: '70세 미만 · 5.5%',
      age70: '70~79세 · 4.4%',
      age80: '80세 이상 · 3.3%',
      lifelong: '종신계약 연금 · 3.3%'
    },
    earlyRate: 0.165,
    generalTaxRate: 0.154
  };

  /**
   * calcPension(input)
   * input: {
   *   grossSalary: 55000000,     // 총급여 (근로소득만 있으면 총급여, 아니면 종합소득금액 기준 4,500만)
   *   pensionSaving: 6000000,    // 연금저축 연 납입액
   *   irp: 3000000,              // IRP 연 납입액 (본인 추가 납입분)
   *   isaTransfer: 0,            // ISA 만기자금 → 연금계좌 전환액 (1회)
   *   returnRate: 0.05,          // 연 투자수익률 (소수)
   *   contributeYears: 20,       // 납입 기간 (년)
   *   receiveYears: 20,          // 연금 수령 기간 (년)
   *   ageGroup: 'under70' | 'age70' | 'age80' | 'lifelong'
   * }
   * 계산 규칙:
   *   연금저축 공제대상 = min(연금저축, 600만)
   *   합산 공제대상 = min(연금저축 공제대상 + IRP, 900만)
   *   ISA 추가 공제 = min(전환액 × 10%, 300만)
   *   세액공제 = (합산 공제대상 + ISA 추가) × 16.5% (총급여 5,500만 이하) 또는 13.2%
   *   적립금 = 매년 연말 납입 연금의 미래가치 + ISA 전환액의 미래가치 (연 복리)
   *   과세대상 연금 = 세액공제 받은 원금 + 운용수익
   *   연금소득세 = 과세대상 연금 × 나이별 세율(3.3~5.5%) — 연 과세대상 연금이 1,500만 원을
   *     넘으면 그해 연금 전액에 16.5% 분리과세(종합과세 선택 가능)로 계산
   *   연금 외 수령 = 과세대상 연금 × 16.5% 기타소득세
   *   일반과세 = 운용수익 × 15.4% (세액공제 없음)
   */
  function calcPension(input) {
    input = input || {};
    var grossSalary = nonNeg(input.grossSalary);
    var pensionSaving = nonNeg(input.pensionSaving);
    var irp = nonNeg(input.irp);
    var isaTransfer = nonNeg(input.isaTransfer);
    var returnRate = nonNeg(input.returnRate);
    if (returnRate > 1) { returnRate = returnRate / 100; }
    var contributeYears = Math.max(1, Math.min(60, Math.floor(num(input.contributeYears, 20))));
    var receiveYears = Math.max(1, Math.min(60, Math.floor(num(input.receiveYears, 20))));
    var ageGroup = PENSION_SAVING.ageRates[input.ageGroup] !== undefined ? input.ageGroup : 'under70';

    var savingDeductible = Math.min(pensionSaving, PENSION_SAVING.savingLimit);
    var combinedBase = savingDeductible + irp;
    var combinedDeductible = Math.min(combinedBase, PENSION_SAVING.combinedLimit);
    var isaDeductible = Math.min(isaTransfer * PENSION_SAVING.isaTransferRate, PENSION_SAVING.isaTransferCap);
    var deductibleTotal = combinedDeductible + isaDeductible;
    var annualContribution = pensionSaving + irp;
    var excess = Math.max(0, annualContribution - combinedDeductible);

    var lowBracket = grossSalary > 0 && grossSalary <= PENSION_SAVING.grossThreshold;
    var rate = lowBracket ? PENSION_SAVING.lowRate : PENSION_SAVING.highRate;
    var nationalRate = lowBracket ? PENSION_SAVING.lowRateNational : PENSION_SAVING.highRateNational;
    var taxCredit = roundWon(deductibleTotal * rate);
    var taxCreditNational = roundWon(deductibleTotal * nationalRate);
    var taxCreditLocal = taxCredit - taxCreditNational;

    // 적립금: 매년 연말 납입하는 연금의 미래가치(연 복리) + ISA 전환액(0년차 일시납) 미래가치
    var fvAnnuity;
    if (returnRate === 0) {
      fvAnnuity = annualContribution * contributeYears;
    } else {
      fvAnnuity = annualContribution * (Math.pow(1 + returnRate, contributeYears) - 1) / returnRate;
    }
    var fvIsa = isaTransfer * Math.pow(1 + returnRate, contributeYears);
    var totalBalance = roundWon(fvAnnuity + fvIsa);
    var totalPrincipal = roundWon(annualContribution * contributeYears + isaTransfer);
    var investmentGain = Math.max(0, totalBalance - totalPrincipal);

    var deductedPrincipal = Math.min(totalPrincipal, combinedDeductible * contributeYears + isaDeductible);
    var nonDeductedPrincipal = Math.max(0, totalPrincipal - deductedPrincipal);
    var taxablePension = deductedPrincipal + investmentGain;
    var annualTaxablePension = taxablePension / receiveYears;
    var overSeparateLimit = annualTaxablePension > PENSION_SAVING.separateLimit;
    var ageRate = PENSION_SAVING.ageRates[ageGroup];
    var pensionTaxRate = overSeparateLimit ? PENSION_SAVING.earlyRate : ageRate;
    var pensionTax = roundWon(taxablePension * pensionTaxRate);
    var netPensionTotal = totalBalance - pensionTax;
    var totalBenefit = netPensionTotal + taxCredit;

    var generalTax = roundWon(investmentGain * PENSION_SAVING.generalTaxRate);
    var netGeneral = totalBalance - generalTax;
    var advantage = totalBenefit - netGeneral;

    var earlyTax = roundWon(taxablePension * PENSION_SAVING.earlyRate);
    var netEarly = totalBalance - earlyTax + taxCredit;
    var earlyVsGeneral = netEarly - netGeneral;

    var valid = grossSalary > 0 && (annualContribution + isaTransfer) > 0;

    return {
      valid: valid,
      grossSalary: roundWon(grossSalary),
      lowBracket: lowBracket,
      rate: rate,
      nationalRate: nationalRate,
      threshold: PENSION_SAVING.grossThreshold,
      pensionSaving: roundWon(pensionSaving),
      irp: roundWon(irp),
      isaTransfer: roundWon(isaTransfer),
      annualContribution: roundWon(annualContribution),
      returnRate: returnRate,
      contributeYears: contributeYears,
      receiveYears: receiveYears,
      ageGroup: ageGroup,
      ageName: PENSION_SAVING.ageNames[ageGroup],
      ageRate: ageRate,
      deductible: {
        saving: roundWon(savingDeductible),
        combined: roundWon(combinedDeductible),
        isaExtra: roundWon(isaDeductible),
        total: roundWon(deductibleTotal)
      },
      excess: roundWon(excess),
      overContributionLimit: annualContribution > PENSION_SAVING.contributionLimit,
      contributionLimit: PENSION_SAVING.contributionLimit,
      taxCredit: taxCredit,
      taxCreditNational: taxCreditNational,
      taxCreditLocal: taxCreditLocal,
      totalPrincipal: totalPrincipal,
      investmentGain: investmentGain,
      totalBalance: totalBalance,
      deductedPrincipal: roundWon(deductedPrincipal),
      nonDeductedPrincipal: roundWon(nonDeductedPrincipal),
      taxablePension: roundWon(taxablePension),
      annualTaxablePension: roundWon(annualTaxablePension),
      separateLimit: PENSION_SAVING.separateLimit,
      overSeparateLimit: overSeparateLimit,
      pensionTaxRate: pensionTaxRate,
      pensionTax: pensionTax,
      netPensionTotal: netPensionTotal,
      totalBenefit: totalBenefit,
      annualPensionBeforeTax: roundWon(totalBalance / receiveYears),
      annualPensionAfterTax: roundWon(netPensionTotal / receiveYears),
      generalTax: generalTax,
      netGeneral: netGeneral,
      advantage: advantage,
      generalTaxRate: PENSION_SAVING.generalTaxRate,
      earlyRate: PENSION_SAVING.earlyRate,
      earlyTax: earlyTax,
      netEarly: netEarly,
      earlyVsGeneral: earlyVsGeneral
    };
  }

  /* =====================================================================
   * 17. 주휴수당·알바 급여·최저임금 계산기 (2026 / 2027)
   *    - 2026년 최저임금: 시간급 10,320원, 월 환산 2,156,880원(209시간)
   *      [고용노동부고시 제2025-47호]
   *    - 2027년 최저임금: 시간급 10,700원, 월 환산 2,236,300원(209시간)
   *      [고용노동부고시 제2026-60호, 2026.8.5. 고시, 2026.7.14. 의결]
   *    - 주휴수당: 4주 평균 1주 소정근로시간 15시간 이상 + 소정근로일 개근
   *      [근로기준법 §55①, 시행령 §30①]
   *      주휴수당(1주) = min(주 소정근로시간, 40) ÷ 40 × 8시간 × 시급
   *      월 환산 = 1주 주휴수당 × 365 ÷ 84 (평균 4.345주), 연 환산 = × 12개월
   *    - 4대보험(근로자 부담, 2026·2027): 국민연금 4.75%/5.0%, 건강보험 3.595%,
   *      장기요양 건강보험료의 13.14%/13.90%, 고용보험 0.9%/1.0%
   *      · 1개월 소정근로시간 60시간 미만(주 15시간 미만)이면 국민연금·건강보험 제외
   *      · 고용보험은 월 60시간 미만이어도 3개월 이상 계속 근로 시 가입
   *      · 산재보험은 근로시간과 무관하게 사업주 전액 부담
   *    - 3.3% 사업소득(프리랜서): 근로자가 아니어서 주휴수당·최저임금 대상 아님
   *      소득세 3% + 지방소득세 0.3% = 3.3% 원천징수
   * ===================================================================== */

  var PARTTIME = {
    years: {
      '2026': { minWage: 10320, monthlyMinWage: 2156880, order: '고용노동부고시 제2025-47호' },
      '2027': { minWage: 10700, monthlyMinWage: 2236300, order: '고용노동부고시 제2026-60호' }
    },
    weeklyAllowanceMinHours: 15,
    weeklyAllowanceCapHours: 40,
    weeksPerMonth: 365 / 84,
    insuranceMinMonthlyHours: 60,
    pensionFloor: 410000,
    pensionCap: 6590000,
    insurance: {
      '2026': { pension: 0.0475, health: 0.03595, ltcRatio: 0.1314, employment: 0.0090 },
      '2027': { pension: 0.0500, health: 0.03595, ltcRatio: 0.1390, employment: 0.0100 }
    },
    // 프리랜서(인적용역 사업소득) 원천징수 — 소득세법 §129①3, 법률 제22151호(2026.12.22 공포, 2027.1.1 시행)·부칙 §16
    //   2027.1.1 지급분부터 일반 인적용역: 소득세 2% + 지방소득세 0.2% = 2.2%
    //   예외 직종(의료보건 용역·보험모집인·방문판매원·음료품 계약배달원 등)과 2026년 지급분: 3% + 0.3% = 3.3% 유지
    freelance: {
      standard:  { incomeTax: 0.02, localTax: 0.002, total: 0.022, pct: 2.2, incomePct: 2, localPct: 0.2 },
      exception: { incomeTax: 0.03, localTax: 0.003, total: 0.033, pct: 3.3, incomePct: 3, localPct: 0.3 }
    }
  };

  /**
   * calcPartTime(input)
   * input: {
   *   year: '2026' | '2027',
   *   hourlyWage: 10320,      // 시급 (원)
   *   hoursPerDay: 8,         // 1일 소정근로시간
   *   daysPerWeek: 5,         // 주 근무일수
   *   payType: 'employee' | 'freelance',
   *   freelanceRate: 'standard' (기본 · 2027.1.1 지급분부터 2.2%) | 'exception' (예외 직종·2026년 지급분 3.3%)
   * }
   * 계산 규칙:
   *   주 소정근로시간 = 1일 시간 × 주 근무일수
   *   주휴수당 = 주 15시간 이상(근로자) → min(주 소정근로시간, 40) ÷ 40 × 8 × 시급
   *   주급(세전) = 시급 × 주 소정근로시간 + 주휴수당
   *   월급(세전) = (시급 × 주 소정근로시간 + 주휴수당) × 365 ÷ 84
   *   근로자 4대보험(월 60시간 이상): 국민연금·건강보험·장기요양·고용보험 근로자 부담
   *   프리랜서: 월급 × 원천징수율 (기본 2.2% = 2% + 0.2%, 예외 직종·2026년 지급분 3.3% = 3% + 0.3%) · 주휴수당 없음
   */
  function calcPartTime(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var yp = PARTTIME.years[year];
    var ins = PARTTIME.insurance[year];
    var hourlyWage = nonNeg(input.hourlyWage);
    var hoursPerDay = Math.min(24, nonNeg(input.hoursPerDay));
    var daysPerWeek = Math.min(7, nonNeg(input.daysPerWeek));
    var payType = input.payType === 'freelance' ? 'freelance' : 'employee';
    var isEmployee = payType === 'employee';
    var freelanceRate = input.freelanceRate === 'exception' ? 'exception' : 'standard';
    var fr = PARTTIME.freelance[freelanceRate];

    var weeklyHours = hoursPerDay * daysPerWeek;
    var monthlyHours = weeklyHours * PARTTIME.weeksPerMonth;
    var weeklyHolidayEligible = isEmployee && hourlyWage > 0 && weeklyHours >= PARTTIME.weeklyAllowanceMinHours;
    var cappedWeeklyHours = Math.min(weeklyHours, PARTTIME.weeklyAllowanceCapHours);
    var weeklyHolidayHours = weeklyHolidayEligible ? (cappedWeeklyHours / 40) * 8 : 0;
    var weeklyHolidayPay = roundWon(weeklyHolidayHours * hourlyWage);
    var weeklyBasePay = roundWon(hourlyWage * weeklyHours);
    var weeklyTotal = weeklyBasePay + weeklyHolidayPay;
    var monthlyBasePay = roundWon(hourlyWage * weeklyHours * PARTTIME.weeksPerMonth);
    var monthlyHolidayPay = roundWon(weeklyHolidayHours * hourlyWage * PARTTIME.weeksPerMonth);
    var monthlyGross = monthlyBasePay + monthlyHolidayPay;
    var annualGross = monthlyGross * 12;

    var belowMin = hourlyWage > 0 && hourlyWage < yp.minWage;
    var wageGap = belowMin ? yp.minWage - hourlyWage : 0;
    var wageRatio = yp.minWage > 0 ? hourlyWage / yp.minWage : 0;

    // 월 60시간(4주 기준 = 주 15시간) 이상이면 4대보험 가입 대상 [국민연금법 시행령 §2, 국민건강보험법 시행령 §9]
    var insuranceApplicable = isEmployee && weeklyHours * 4 >= PARTTIME.insuranceMinMonthlyHours && weeklyHours > 0 && monthlyGross > 0;
    var deduction = { pension: 0, health: 0, ltc: 0, employment: 0, incomeTax: 0, localTax: 0, total: 0 };
    var deductionType;
    if (isEmployee) {
      if (insuranceApplicable) {
        var base = monthlyGross;
        var pensionBase = Math.min(Math.max(base, PARTTIME.pensionFloor), PARTTIME.pensionCap);
        deduction.pension = floor10(pensionBase * ins.pension);
        deduction.health = floor10(base * ins.health);
        deduction.ltc = floor10(deduction.health * ins.ltcRatio);
        deduction.employment = floor10(base * ins.employment);
        deduction.total = deduction.pension + deduction.health + deduction.ltc + deduction.employment;
        deductionType = 'insurance';
      } else {
        deductionType = 'none';
      }
    } else {
      deduction.incomeTax = roundWon(monthlyGross * fr.incomeTax);
      deduction.localTax = roundWon(monthlyGross * fr.localTax);
      deduction.total = deduction.incomeTax + deduction.localTax;
      deductionType = 'freelance';
    }

    var netMonthly = monthlyGross - deduction.total;
    var netAnnual = netMonthly * 12;
    var valid = hourlyWage > 0 && weeklyHours > 0;

    return {
      valid: valid,
      year: year,
      minWage: yp.minWage,
      monthlyMinWage: yp.monthlyMinWage,
      minWageOrder: yp.order,
      hourlyWage: roundWon(hourlyWage),
      hoursPerDay: hoursPerDay,
      daysPerWeek: daysPerWeek,
      payType: payType,
      payTypeName: isEmployee ? '근로자 (4대보험)' : '프리랜서 (' + fr.pct + '% 사업소득)',
      freelanceRate: isEmployee ? null : freelanceRate,
      freelanceRatePct: isEmployee ? 0 : fr.pct,
      freelanceIncomePct: isEmployee ? 0 : fr.incomePct,
      freelanceLocalPct: isEmployee ? 0 : fr.localPct,
      weeklyHours: weeklyHours,
      monthlyHours: roundWon(monthlyHours),
      weeklyHolidayEligible: weeklyHolidayEligible,
      weeklyHolidayHours: weeklyHolidayHours,
      weeklyHolidayPay: weeklyHolidayPay,
      weeklyBasePay: weeklyBasePay,
      weeklyTotal: weeklyTotal,
      monthlyBasePay: monthlyBasePay,
      monthlyHolidayPay: monthlyHolidayPay,
      monthlyGross: monthlyGross,
      annualGross: annualGross,
      belowMin: belowMin,
      wageGap: roundWon(wageGap),
      wageRatio: wageRatio,
      overtimeHours: weeklyHours > 40 ? weeklyHours - 40 : 0,
      insuranceApplicable: insuranceApplicable,
      deductionType: deductionType,
      deduction: {
        pension: deduction.pension,
        health: deduction.health,
        ltc: deduction.ltc,
        employment: deduction.employment,
        incomeTax: deduction.incomeTax,
        localTax: deduction.localTax,
        total: deduction.total
      },
      netMonthly: netMonthly,
      netAnnual: netAnnual,
      netWeeklyShare: roundWon(netMonthly / PARTTIME.weeksPerMonth)
    };
  }

  /* =====================================================================
   * 18. 주택담보대출 · 스트레스 DSR 한도 계산기 (2026 하반기 ~ 2027 상반기)
   *    - 차주단위 DSR: 총대출액 1억 원 초과 시 은행권 40%, 2금융권 50%
   *      [은행업감독규정 별표 6 제4호 가목]
   *    - 3단계 스트레스 DSR: 2025.7.1. 시행 — 모든 가계대출, 스트레스 금리 기본 1.5%
   *    - 수도권·규제지역 주담대: 스트레스 금리 3.0%, 3단계 적용비율 100%
   *      [2025.10.15. 주택시장 안정화 대책, 2025.10.16. 시행]
   *    - 지방(규제지역 외) 주담대: 스트레스 금리 1.5% × 2단계 기본 적용비율 50% = 0.75%p
   *      · 2027.1.1. ~ 2027.6.30. 2단계 유지 [금융위 2026.12.10. 가계부채 점검회의,
   *        2026.12.18. 행정지도 변경 예고(공고 제2026-848호)]
   *    - 대출유형별 적용비율(주담대)
   *      · 변동형(고정 5년 미만 포함): 100%
   *      · 혼합형: 고정비중 30% 미만 80%(지방 60%) / 30~50% 60%(40%) / 50~70% 40%(20%)
   *      · 주기형: 30% 미만 40%(30%) / 30~50% 30%(20%) / 50~70% 20%(10%)
   *      · 순수 고정금리·고정 70% 이상: 0%
   *    - 신용대출(총잔액 1억 초과)·기타대출: 스트레스 금리 1.5% × 100%
   *    - DSR 부채 산정: 원리금균등·원금균등은 실제 상환액, 주담대 만기일시 상환은
   *      대출총액 ÷ 대출기간(최대 10년) + 이자 [은행업감독업무시행세칙 별표18 표3]
   * ===================================================================== */

  var DSR = {
    caps: { bank: 0.40, nonbank: 0.50 },
    capNames: { bank: '은행권 · 40%', nonbank: '2금융권 · 50%' },
    stressBase: { metro: 0.030, local: 0.015 },
    regionNames: { metro: '수도권·규제지역', local: '지방 (규제지역 외)' },
    localBaseRatio: 0.50,
    productRatios: {
      variable:     { metro: 1.00, local: 1.00, name: '변동금리 (고정 5년 미만 포함)' },
      mixedUnder30: { metro: 0.80, local: 0.60, name: '혼합형 · 고정기간 30% 미만' },
      mixed30to50:  { metro: 0.60, local: 0.40, name: '혼합형 · 고정기간 30~50%' },
      periodic:     { metro: 0.40, local: 0.30, name: '주기형 · 변동주기 30~50%' },
      fixed:        { metro: 0.00, local: 0.00, name: '순수 고정금리 · 고정 70% 이상' }
    },
    methods: { equalPayment: '원리금균등', equalPrincipal: '원금균등', bullet: '만기일시' }
  };

  // 산정금리(실제 금리 + 스트레스 가산금리) 기준 연간 DSR 원리금 산정액
  function dsrAnnualRepayment(principal, annualRate, years, method) {
    if (principal <= 0) { return 0; }
    var months = Math.max(1, Math.round(years * 12));
    var mr = annualRate / 12;
    if (method === 'bullet') {
      // 주택담보대출 원금 일시상환: 대출총액 ÷ 대출기간(최대 10년) + 연 이자
      var amortYears = Math.min(years, 10);
      return principal / Math.max(1, amortYears) + principal * annualRate;
    }
    if (method === 'equalPrincipal') {
      var monthlyPrincipal = principal / months;
      var firstYearInterest = 0;
      var k;
      for (k = 1; k <= Math.min(12, months); k++) {
        firstYearInterest += (principal - monthlyPrincipal * (k - 1)) * mr;
      }
      return monthlyPrincipal * Math.min(12, months) + firstYearInterest;
    }
    // 원리금균등 (연 0%면 원금 균등 분할)
    if (mr === 0) { return principal / months * Math.min(12, months); }
    var growth = Math.pow(1 + mr, months);
    var payment = principal * mr * growth / (growth - 1);
    return payment * Math.min(12, months);
  }

  // 선택한 상환방식의 대표 월 상환액 (원리금균등=매월, 원금균등=첫 달, 만기일시=월 이자)
  function dsrMonthlyPayment(principal, annualRate, years, method) {
    if (principal <= 0) { return 0; }
    var months = Math.max(1, Math.round(years * 12));
    var mr = annualRate / 12;
    if (method === 'bullet') { return principal * mr; }
    if (method === 'equalPrincipal') { return principal / months + principal * mr; }
    if (mr === 0) { return principal / months; }
    var growth = Math.pow(1 + mr, months);
    return principal * mr * growth / (growth - 1);
  }

  /**
   * calcDSR(input)
   * input: {
   *   annualIncome: 60000000,        // 연소득 (세전)
   *   existingAnnualRepayment: 0,    // 기존 대출 연간 원리금 합계
   *   desiredLoan: 300000000,        // 희망 주담대 금액
   *   loanRate: 0.045,               // 주담대 금리 (연, 소수)
   *   termYears: 30,                 // 만기 (년)
   *   method: 'equalPayment' | 'equalPrincipal' | 'bullet',
   *   region: 'metro' | 'local',
   *   productType: 'variable' | 'mixedUnder30' | 'mixed30to50' | 'periodic' | 'fixed',
   *   lender: 'bank' | 'nonbank'
   * }
   */
  function calcDSR(input) {
    input = input || {};
    var annualIncome = nonNeg(input.annualIncome);
    var existingAnnual = nonNeg(input.existingAnnualRepayment);
    var desiredLoan = nonNeg(input.desiredLoan);
    var loanRate = nonNeg(input.loanRate);
    if (loanRate > 1) { loanRate = loanRate / 100; }
    var years = Math.max(1, Math.min(50, num(input.termYears, 30)));
    var method = DSR.methods[input.method] !== undefined ? input.method : 'equalPayment';
    var region = input.region === 'local' ? 'local' : 'metro';
    var product = DSR.productRatios[input.productType] ? input.productType : 'variable';
    var lender = input.lender === 'nonbank' ? 'nonbank' : 'bank';

    var cap = DSR.caps[lender];
    var stressBase = DSR.stressBase[region];
    var baseRatio = region === 'metro' ? 1.0 : DSR.localBaseRatio;
    var productRatio = DSR.productRatios[product][region];
    var stressApplied = stressBase * baseRatio * productRatio;
    var assessedRate = loanRate + stressApplied;

    var existingDsr = annualIncome > 0 ? existingAnnual / annualIncome : 0;
    var existingOverCap = annualIncome > 0 && existingDsr > cap;

    var desiredAnnualRepayment = dsrAnnualRepayment(desiredLoan, assessedRate, years, method);
    var desiredDsr = annualIncome > 0 ? (existingAnnual + desiredAnnualRepayment) / annualIncome : 0;
    var desiredOverCap = annualIncome > 0 && desiredDsr > cap;

    var unitAnnual = dsrAnnualRepayment(1, assessedRate, years, method);
    var capacity = annualIncome > 0 ? annualIncome * cap - existingAnnual : 0;
    var maxLoanRaw = (capacity > 0 && unitAnnual > 0) ? capacity / unitAnnual : 0;
    var maxLoan = Math.floor(maxLoanRaw / 10000) * 10000;

    return {
      valid: annualIncome > 0,
      annualIncome: roundWon(annualIncome),
      existingAnnualRepayment: roundWon(existingAnnual),
      desiredLoan: roundWon(desiredLoan),
      loanRate: loanRate,
      termYears: years,
      months: Math.round(years * 12),
      method: method,
      methodName: DSR.methods[method],
      region: region,
      regionName: DSR.regionNames[region],
      productType: product,
      productName: DSR.productRatios[product].name,
      lender: lender,
      cap: cap,
      capName: DSR.capNames[lender],
      stressBase: stressBase,
      baseRatio: baseRatio,
      productRatio: productRatio,
      stressApplied: stressApplied,
      assessedRate: assessedRate,
      existingDsr: existingDsr,
      existingOverCap: existingOverCap,
      desiredAnnualRepayment: roundWon(desiredAnnualRepayment),
      desiredDsr: desiredDsr,
      desiredOverCap: desiredOverCap,
      monthlyPayment: roundWon(dsrMonthlyPayment(desiredLoan, loanRate, years, method)),
      monthlyAssessed: roundWon(dsrMonthlyPayment(desiredLoan, assessedRate, years, method)),
      monthlyEqualPayment: roundWon(dsrMonthlyPayment(desiredLoan, loanRate, years, 'equalPayment')),
      maxLoan: maxLoan,
      maxLoanMonthly: roundWon(dsrMonthlyPayment(maxLoan, loanRate, years, method)),
      maxLoanMonthlyAssessed: roundWon(dsrMonthlyPayment(maxLoan, assessedRate, years, method)),
      headroom: maxLoan - roundWon(desiredLoan),
      capacityAnnual: roundWon(Math.max(0, capacity))
    };
  }


  /* =====================================================================
   * 19. 해외주식 양도소득세·손익통산 계산기 (2026·2027년 귀속)
   *    - 소득세법 §94①3다목(해외주식은 대주주 구분 없이 과세), §102(손익통산),
   *      §103(양도소득기본공제 연 250만 원 — 국내·국외 주식 합산 1회),
   *      §104①12(세율 20%, 해외 상장 중소내국법인주식 10%),
   *      지방세법 §103조의3(소득세의 10% = 2% / 1%) → 합계 22% / 11%
   *    - 외화환산: 소득세법 시행령 §178조의5 — 양도가액·필요경비를 수령·지출한 날
   *      (결제일)의 기준환율·재정환율로 각각 환산 → 환율 변동분(환차익)도 원화 양도차익에 포함
   *    - 2026.12.22. 공포 소득세법(법률 제22151호)에 해외주식 세율·공제 변경 없음(2027년 동일)
   * ===================================================================== */

  var CAPITAL_GAINS = {
    basicDeduction: 2500000,       // 양도소득기본공제 — 국내·국외 주식 합산 연 250만 원, 1인 1회
    rateGeneral: 0.20,             // 해외주식 소득세율 20%
    rateSme: 0.10,                 // 해외 상장 중소내국법인주식 10%
    localRate: 0.10,               // 지방소득세 = 소득세의 10%
    installmentThreshold: 10000000 // 낼 세액 1,000만 원 초과 시 2개월 이내 분납 신청 가능(§112)
  };

  // 양도소득금액(통산 후) → 과세표준·세액
  function capitalGainsTaxOf(totalGain, taxType) {
    var taxBase = Math.max(0, num(totalGain, 0) - CAPITAL_GAINS.basicDeduction);
    var incomeRate = taxType === 'sme' ? CAPITAL_GAINS.rateSme : CAPITAL_GAINS.rateGeneral;
    var nationalTax = roundWon(taxBase * incomeRate);
    var localTax = roundWon(nationalTax * CAPITAL_GAINS.localRate);
    return {
      taxBase: roundWon(taxBase),
      incomeRate: incomeRate,
      nationalTax: nationalTax,
      localTax: localTax,
      totalTax: nationalTax + localTax
    };
  }

  /**
   * calcCapitalGains(input)
   * input: {
   *   taxType: 'general' | 'sme',  // 일반 해외주식(20%+2%) | 해외 상장 중소내국법인주식(10%+1%)
   *   buyPrice: 150, sellPrice: 180, shares: 100,   // USD 단가 · 수량
   *   buyRate: 1350, sellRate: 1430,                // 매수·매도 결제일 환율(원/USD)
   *   fee: 50000,                                   // 양도비용(수수료 등, 원)
   *   otherGain: 0,                                 // 같은 해 다른 실현 손익 (이익 + / 손실 −, 원)
   *   foreignTaxCredit: 0                           // 외국납부세액 (원, 세액공제 선택 시)
   * }
   */
  function calcCapitalGains(input) {
    input = input || {};
    var taxType = input.taxType === 'sme' ? 'sme' : 'general';
    var shares = nonNeg(input.shares);
    var buyPrice = nonNeg(input.buyPrice);
    var sellPrice = nonNeg(input.sellPrice);
    var buyRate = nonNeg(input.buyRate);
    var sellRate = nonNeg(input.sellRate);
    var fee = nonNeg(input.fee);
    var otherGain = num(input.otherGain, 0);
    var foreignTax = nonNeg(input.foreignTaxCredit);

    var buyUSD = buyPrice * shares;
    var sellUSD = sellPrice * shares;
    var buyKRW = buyUSD * buyRate;
    var sellKRW = sellUSD * sellRate;
    var tradeGain = sellKRW - buyKRW - fee;
    var fxEffect = sellPrice * shares * (sellRate - buyRate);
    var priceEffect = (sellPrice - buyPrice) * shares * buyRate;
    var totalGain = tradeGain + otherGain;
    var taxInfo = capitalGainsTaxOf(totalGain, taxType);
    var foreignCredit = Math.min(foreignTax, taxInfo.totalTax);
    var taxPayable = taxInfo.totalTax - foreignCredit;

    var status = totalGain <= 0 ? 'loss' : (totalGain <= CAPITAL_GAINS.basicDeduction ? 'exempt' : 'taxable');
    var deductionHeadroom = Math.max(0, CAPITAL_GAINS.basicDeduction - Math.max(totalGain, 0));

    return {
      taxType: taxType,
      shares: shares,
      buyPrice: buyPrice,
      sellPrice: sellPrice,
      buyRate: buyRate,
      sellRate: sellRate,
      fee: roundWon(fee),
      buyAmountUSD: roundWon(buyUSD),
      sellAmountUSD: roundWon(sellUSD),
      buyAmountKRW: roundWon(buyKRW),
      sellAmountKRW: roundWon(sellKRW),
      gainUSD: roundWon(sellUSD - buyUSD),
      tradeGain: roundWon(tradeGain),
      fxEffect: roundWon(fxEffect),
      priceEffect: roundWon(priceEffect),
      otherGain: roundWon(otherGain),
      totalGain: roundWon(totalGain),
      basicDeduction: CAPITAL_GAINS.basicDeduction,
      appliedDeduction: roundWon(Math.min(Math.max(totalGain, 0), CAPITAL_GAINS.basicDeduction)),
      deductionHeadroom: roundWon(deductionHeadroom),
      taxBase: taxInfo.taxBase,
      incomeRate: taxInfo.incomeRate,
      nationalTax: taxInfo.nationalTax,
      localTax: taxInfo.localTax,
      taxBeforeCredit: taxInfo.totalTax,
      foreignTaxCredit: foreignCredit,
      taxPayable: taxPayable,
      effectiveRate: totalGain > 0 ? taxPayable / totalGain : 0,
      status: status,
      installmentEligible: taxPayable > CAPITAL_GAINS.installmentThreshold
    };
  }

  /**
   * simulateCapitalGains(input, extraGain, extraLoss) — 연말 절세 매도 시뮬레이션
   *  - loss: loss 금액만큼 손실 종목을 매도해 손익통산하면 세금이 얼마나 줄어드는지
   *  - gain: extraGain을 올해 모두 실현할 때 늘어나는 세금
   *  - split: extraGain을 올해·내년에 절반씩 나눠 실현할 때(기본공제 250만 원을 두 해에 각각 적용)
   *  ※ 세액은 외국납부세액 공제 전 기준
   */
  function simulateCapitalGains(input, extraGain, extraLoss) {
    var base = calcCapitalGains(input);
    var g = nonNeg(extraGain);
    var l = nonNeg(extraLoss);
    var taxType = base.taxType;
    var baseTotal = base.totalGain;
    var baseInfo = capitalGainsTaxOf(baseTotal, taxType);
    var baseTax = baseInfo.totalTax;

    var lossTotal = baseTotal - l;
    var lossInfo = capitalGainsTaxOf(lossTotal, taxType);

    var gainTotal = baseTotal + g;
    var gainInfo = capitalGainsTaxOf(gainTotal, taxType);

    var half = g / 2;
    var splitThisInfo = capitalGainsTaxOf(baseTotal + half, taxType);
    var splitNextInfo = capitalGainsTaxOf(half, taxType);
    var splitTotalTax = splitThisInfo.totalTax + splitNextInfo.totalTax;

    var headroom = Math.max(0, CAPITAL_GAINS.basicDeduction - Math.max(baseTotal, 0));
    var headroomInfo = capitalGainsTaxOf(baseTotal + headroom, taxType);

    return {
      baseTotal: roundWon(baseTotal),
      baseTaxBase: baseInfo.taxBase,
      baseTax: baseTax,
      loss: {
        amount: roundWon(l),
        total: roundWon(lossTotal),
        taxBase: lossInfo.taxBase,
        tax: lossInfo.totalTax,
        saved: baseTax - lossInfo.totalTax
      },
      gain: {
        amount: roundWon(g),
        total: roundWon(gainTotal),
        taxBase: gainInfo.taxBase,
        tax: gainInfo.totalTax,
        added: gainInfo.totalTax - baseTax
      },
      split: {
        amount: roundWon(g),
        half: roundWon(half),
        thisYearTotal: roundWon(baseTotal + half),
        thisYearTax: splitThisInfo.totalTax,
        nextYearGain: roundWon(half),
        nextYearTax: splitNextInfo.totalTax,
        totalTax: splitTotalTax,
        allThisYearTax: gainInfo.totalTax,
        saved: gainInfo.totalTax - splitTotalTax
      },
      taxFreeHeadroom: roundWon(headroom),
      headroomTax: headroomInfo.totalTax
    };
  }

  /* =====================================================================
   * 20. 상속세 계산기 — 일괄공제·배우자공제·금융재산 상속공제·기증여 합산
   *    - 상속세 및 증여세법 §13(사전증여 합산: 상속인 10년·비상속인 5년),
   *      §18(기초공제 2억), §19(배우자 상속공제 5억~30억), §20(인적공제),
   *      §21(일괄공제 5억), §22(금융재산 상속공제), §24(공제한도),
   *      §25(과세최저한 50만), §26(세율 10~50%), §28(증여세액 공제), §69(신고세액공제 3%)
   *    - 2026.12.22. 공포 상증세법(법률 제22150호)에서도 일괄공제 5억·배우자공제 5~30억·
   *      세율 10~50%·증여재산공제는 그대로 유지(가업상속공제 개편은 2027.7.1. 이후 상속개시분)
   * ===================================================================== */

  var INHERITANCE = {
    basicDeduction: 200000000,    // 기초공제 2억 원
    lumpSumDeduction: 500000000,  // 일괄공제 5억 원 (기초+인적공제 합계와 큰 금액)
    childDeduction: 50000000,     // 자녀 1명당 5천만 원
    minorPerYear: 10000000,       // 미성년자: 1천만 원 × 19세까지 남은 연수
    elderlyDeduction: 50000000,   // 65세 이상 5천만 원
    spouseMin: 500000000,         // 배우자 상속공제 최소 5억 원
    spouseMax: 3000000000,        // 배우자 상속공제 한도 30억 원
    financial: {
      baseAmount: 20000000,       // 순금융재산 2천만 원 이하 전액 · 2천만~1억 구간 2천만 원
      rate: 0.20,                 // 순금융재산 1억 원 초과분 20%
      cap: 200000000              // 최대 2억 원
    },
    filingCreditRate: 0.03,       // 신고세액공제 3%
    minimumTaxable: 500000,       // 과세표준 50만 원 미만 → 부과하지 않음
    brackets: [
      { limit: 100000000,  rate: 0.10, deduction: 0 },
      { limit: 500000000,  rate: 0.20, deduction: 10000000 },
      { limit: 1000000000, rate: 0.30, deduction: 60000000 },
      { limit: 3000000000, rate: 0.40, deduction: 160000000 },
      { limit: Infinity,   rate: 0.50, deduction: 460000000 }
    ]
  };

  function inheritanceBracket(taxable) {
    for (var i = 0; i < INHERITANCE.brackets.length; i++) {
      if (taxable <= INHERITANCE.brackets[i].limit) { return INHERITANCE.brackets[i]; }
    }
    return INHERITANCE.brackets[INHERITANCE.brackets.length - 1];
  }

  /**
   * calcInheritance(input)
   * input: {
   *   estateOther: 1200000000,      // 부동산·기타 재산
   *   financial: 300000000,         // 금융재산 (예금·주식 등)
   *   debt: 0,                      // 채무·공과금·장례비 합계
   *   financialDebt: 0,             // 그중 금융채무 (순금융재산 계산용)
   *   priorGift: 0,                 // 상속세 과세가액에 가산하는 사전증여 (상속인 10년·비상속인 5년 내)
   *   priorGiftDeduction: 0,        // 사전증여에 적용된 증여재산공제 (자녀 5천만·배우자 6억 등)
   *   priorGiftTax: 0,              // 사전증여에 대해 낸 증여세 산출세액 (증여세액 공제용)
   *   spouse: true,                 // 배우자 생존 여부
   *   spouseActual: 0,              // 배우자가 실제 상속받은 금액 (spouseMode 'manual'일 때)
   *   spousePriorGift: 0,           // 배우자 사전증여재산의 증여세 과세표준 (배우자공제 한도 차감)
   *   children: 1,                  // 자녀 수
   *   minorYears: 0,                // 미성년 자녀의 19세까지 남은 연수 합계
   *   elderly: 0                    // 65세 이상 부양가족 수
   * }
   */
  function calcInheritance(input) {
    input = input || {};
    var estateOther = nonNeg(input.estateOther);
    var financial = nonNeg(input.financial);
    var debt = nonNeg(input.debt);
    var financialDebt = Math.min(nonNeg(input.financialDebt), debt);
    var priorGift = nonNeg(input.priorGift);
    var priorGiftDeduction = nonNeg(input.priorGiftDeduction);
    var priorGiftTax = nonNeg(input.priorGiftTax);
    var hasSpouse = !!input.spouse;
    var children = Math.floor(nonNeg(input.children));
    var minorYears = nonNeg(input.minorYears);
    var elderly = Math.floor(nonNeg(input.elderly));
    var spousePriorGift = nonNeg(input.spousePriorGift);

    var grossEstate = estateOther + financial;
    var taxableEstateValue = Math.max(0, grossEstate - debt + priorGift);

    // 기초공제 + 인적공제 (§18·§20)
    var basePersonal = INHERITANCE.basicDeduction
      + children * INHERITANCE.childDeduction
      + minorYears * INHERITANCE.minorPerYear
      + elderly * INHERITANCE.elderlyDeduction;
    var spouseOnly = hasSpouse && children === 0 && elderly === 0;   // 배우자 단독상속 → 일괄공제 불가
    var useLumpSum = !spouseOnly && INHERITANCE.lumpSumDeduction >= basePersonal;
    var lumpDeduction = spouseOnly ? basePersonal : Math.max(basePersonal, INHERITANCE.lumpSumDeduction);

    // 배우자 상속공제 (§19)
    var spouseRatio = 0;
    if (hasSpouse) { spouseRatio = children > 0 ? 1.5 / (1.5 + children) : 1; }
    var spouseLimitByShare = Math.max(0, taxableEstateValue * spouseRatio - spousePriorGift);
    var spouseLimit = Math.min(spouseLimitByShare, INHERITANCE.spouseMax);
    var spouseMode = input.spouseMode === 'manual' ? 'manual' : 'auto';
    var spouseActual = 0;
    if (hasSpouse) {
      spouseActual = spouseMode === 'manual'
        ? nonNeg(input.spouseActual)
        : Math.max(0, (grossEstate - debt) * spouseRatio);   // 법정상속분대로 상속받는 것으로 가정
    }
    var spouseMinApplied = false;
    var spouseDeduction = 0;
    if (hasSpouse) {
      if (spouseActual < INHERITANCE.spouseMin) {
        spouseDeduction = INHERITANCE.spouseMin;
        spouseMinApplied = true;
      } else {
        spouseDeduction = Math.min(spouseActual, spouseLimit);
      }
    }

    // 금융재산 상속공제 (§22)
    var netFinancial = Math.max(0, financial - financialDebt);
    var financialDeduction;
    if (netFinancial <= INHERITANCE.financial.baseAmount) {
      financialDeduction = netFinancial;
    } else if (netFinancial <= 100000000) {
      financialDeduction = INHERITANCE.financial.baseAmount;
    } else {
      financialDeduction = Math.min(INHERITANCE.financial.cap, netFinancial * INHERITANCE.financial.rate);
    }
    financialDeduction = roundWon(financialDeduction);

    // 공제 합계와 공제한도 (§24)
    var deductionBeforeCap = lumpDeduction + spouseDeduction + financialDeduction;
    var giftTaxable = Math.max(0, priorGift - priorGiftDeduction);
    var deductionCap = Math.max(0, taxableEstateValue - giftTaxable);
    var totalDeduction = Math.min(deductionBeforeCap, deductionCap);
    var capApplied = deductionBeforeCap > deductionCap;

    // 과세표준·산출세액 (§25·§26)
    var taxableBase = Math.max(0, taxableEstateValue - totalDeduction);
    var belowMinimum = taxableBase > 0 && taxableBase < INHERITANCE.minimumTaxable;
    var br = inheritanceBracket(taxableBase);
    var computedTax = (taxableBase === 0 || belowMinimum)
      ? 0
      : Math.max(0, roundWon(taxableBase * br.rate - br.deduction));

    // 증여세액 공제 (§28): 상속세 과세가액 5억 원 초과일 때만
    var giftCreditLimit = 0;
    if (computedTax > 0 && taxableEstateValue > 500000000 && giftTaxable > 0 && taxableBase > 0) {
      giftCreditLimit = roundWon(computedTax * Math.min(1, giftTaxable / taxableBase));
    }
    var giftTaxCredit = Math.min(priorGiftTax, giftCreditLimit);
    var afterGiftCredit = computedTax - giftTaxCredit;
    var filingCredit = roundWon(afterGiftCredit * INHERITANCE.filingCreditRate);
    var payableTax = afterGiftCredit - filingCredit;

    // 증여세 비교 (gift.html 로직 재사용 — 자녀 1인당 같은 금액을 생전 1회 증여 가정)
    var netEstate = Math.max(0, grossEstate - debt);
    var giftCompare = null;
    if (children > 0) {
      var perChild = netEstate / children;
      var eachGift = calcGiftTax({ relation: 'childAdult', giftAmount: perChild });
      giftCompare = {
        perChild: roundWon(perChild),
        perChildTax: eachGift.payableTax,
        totalGiftTax: eachGift.payableTax * children,
        inheritanceTax: payableTax,
        difference: payableTax - eachGift.payableTax * children
      };
    }

    return {
      estateOther: roundWon(estateOther),
      financial: roundWon(financial),
      debt: roundWon(debt),
      financialDebt: roundWon(financialDebt),
      grossEstate: roundWon(grossEstate),
      priorGift: roundWon(priorGift),
      priorGiftDeduction: roundWon(priorGiftDeduction),
      priorGiftTax: roundWon(priorGiftTax),
      taxableEstateValue: roundWon(taxableEstateValue),
      hasSpouse: hasSpouse,
      children: children,
      minorYears: minorYears,
      elderly: elderly,
      spouseOnly: spouseOnly,
      basePersonal: roundWon(basePersonal),
      lumpSumDeduction: roundWon(lumpDeduction),
      useLumpSum: useLumpSum,
      spouseRatio: spouseRatio,
      spouseMode: spouseMode,
      spouseActual: roundWon(spouseActual),
      spouseLimit: roundWon(spouseLimit),
      spouseDeduction: roundWon(spouseDeduction),
      spouseMinApplied: spouseMinApplied,
      netFinancial: roundWon(netFinancial),
      financialDeduction: financialDeduction,
      deductionBeforeCap: roundWon(deductionBeforeCap),
      deductionCap: roundWon(deductionCap),
      totalDeduction: roundWon(totalDeduction),
      capApplied: capApplied,
      taxableBase: roundWon(taxableBase),
      belowMinimum: belowMinimum,
      appliedRate: taxableBase > 0 && !belowMinimum ? br.rate : 0,
      progressiveDeduction: taxableBase > 0 && !belowMinimum ? br.deduction : 0,
      computedTax: computedTax,
      giftTaxable: roundWon(giftTaxable),
      giftCreditLimit: giftCreditLimit,
      giftTaxCredit: giftTaxCredit,
      filingCredit: filingCredit,
      payableTax: payableTax,
      effectiveRate: grossEstate > 0 ? payableTax / grossEstate : 0,
      giftCompare: giftCompare
    };
  }

  /* =====================================================================
   * 21. 연말정산 신용카드·체크카드·현금영수증 소득공제 최적화 계산기
   *    - 조세특례제한법 §126의2
   *      2026년 귀속(종전): 신용 15% · 체크·현금 30% · 전통시장 40% · 대중교통 40%
   *        · 문화체육 30%(총급여 7천만 원 이하) · 추가공제 한도 300만(이하)/200만(초과)
   *      2027년 귀속(2026.12.22. 공포 법률 제22152호, 2027.1.1. 시행):
   *        대중교통 별도 40% 폐지(결제수단 공제율 15%/30%) · 문화체육 30% 총급여 제한 폐지
   *        · 추가공제 한도 200만(이하)/100만(초과), 대상은 전통시장+문화체육
   *    - 기본한도: 7천만 이하 300만(자녀 1명 350·2명 이상 400) / 초과 250만(275·300)
   *    - 최저사용금액(총급여 25%) 초과분부터 공제, 문턱은 공제율 낮은 순으로 차감
   * ===================================================================== */

  var CARD_DEDUCTION = {
    '2026': {
      year: '2026',
      settle: '2027년 1~2월 연말정산',
      thresholdRate: 0.25,
      grossSplit: 70000000,
      rateCredit: 0.15,
      rateCheck: 0.30,
      rateMarket: 0.40,
      rateTransit: 0.40,
      rateCulture: 0.30,
      transitSeparate: true,      // 대중교통 별도 40% 구분
      cultureLowOnly: true,       // 문화체육 30%는 총급여 7천만 원 이하만
      baseLimitLow: 3000000,
      baseLimitHigh: 2500000,
      childBonusLow: 500000,      // 자녀 1명당 +50만(2명 이상 +100만)
      childBonusHigh: 250000,     // 총급여 7천만 초과: 자녀 1명당 +25만
      extraLimitLow: 3000000,     // 추가공제 한도: 전통시장+대중교통+문화체육
      extraLimitHigh: 2000000
    },
    '2027': {
      year: '2027',
      settle: '2028년 1~2월 연말정산',
      thresholdRate: 0.25,
      grossSplit: 70000000,
      rateCredit: 0.15,
      rateCheck: 0.30,
      rateMarket: 0.40,
      rateTransit: 0,
      rateCulture: 0.30,
      transitSeparate: false,     // 2027.1.1. 이후 사용분: 대중교통 별도 우대 폐지
      cultureLowOnly: false,      // 2027년부터 총급여 제한 없음
      baseLimitLow: 3000000,
      baseLimitHigh: 2500000,
      childBonusLow: 500000,
      childBonusHigh: 250000,
      extraLimitLow: 2000000,     // 300만 → 200만
      extraLimitHigh: 1000000     // 200만 → 100만
    }
  };

  function cardProfile(year) {
    return CARD_DEDUCTION[String(year)] ? CARD_DEDUCTION[String(year)] : CARD_DEDUCTION['2026'];
  }

  /**
   * calcCardDeduction(input)
   * input: {
   *   year: '2026' | '2027',      // 귀속 연도(사용 연도)
   *   gross: 60000000,            // 총급여
   *   credit: 15000000,           // 신용카드 사용액
   *   checkCard: 5000000,         // 체크카드·현금영수증 사용액
   *   market: 1000000,            // 전통시장 사용액
   *   transit: 1200000,           // 대중교통 사용액
   *   culture: 600000,            // 문화체육(도서·공연·영화·체육시설) 사용액
   *   children: 0,                // 자녀등 수 (0·1·2 → 2는 2명 이상)
   *   transitMethod: 'credit' | 'check'  // 2027년 대중교통 결제수단
   * }
   */
  function calcCardDeduction(input) {
    input = input || {};
    var P = cardProfile(input.year);
    var gross = nonNeg(input.gross);
    var over70 = gross > P.grossSplit;
    var credit = nonNeg(input.credit);
    var checkCard = nonNeg(input.checkCard);
    var market = nonNeg(input.market);
    var transit = nonNeg(input.transit);
    var culture = nonNeg(input.culture);
    var children = Math.min(2, Math.floor(nonNeg(input.children)));
    var transitMethod = input.transitMethod === 'check' ? 'check' : 'credit';

    var creditBucket, checkBucket, cultureBucket, marketBucket, transitBucket;
    if (P.transitSeparate) {
      transitBucket = transit;
      if (P.cultureLowOnly && over70) {
        creditBucket = credit + culture;
        cultureBucket = 0;
      } else {
        creditBucket = credit;
        cultureBucket = culture;
      }
      checkBucket = checkCard;
    } else {
      creditBucket = credit + (transitMethod === 'credit' ? transit : 0);
      checkBucket = checkCard + (transitMethod === 'check' ? transit : 0);
      transitBucket = 0;
      cultureBucket = culture;
    }
    marketBucket = market;

    var totalSpend = credit + checkCard + market + transit + culture;
    var threshold = roundWon(gross * P.thresholdRate);

    var rawDeduction = creditBucket * P.rateCredit
      + checkBucket * P.rateCheck
      + transitBucket * P.rateTransit
      + cultureBucket * P.rateCulture
      + marketBucket * P.rateMarket;

    // 최저사용금액 차감 순서: 신용(15%) → 체크·현금+문화체육(30%) → 전통시장·대중교통(40%)
    var remain = threshold;
    var takeCredit = Math.min(creditBucket, remain); remain -= takeCredit;
    var bucket30 = checkBucket + cultureBucket;
    var take30 = Math.min(bucket30, remain); remain -= take30;
    var bucket40 = marketBucket + transitBucket;
    var take40 = Math.min(bucket40, remain); remain -= take40;
    var thresholdDeduction = takeCredit * P.rateCredit + take30 * P.rateCheck + take40 * P.rateMarket;
    var afterThreshold = Math.max(0, rawDeduction - thresholdDeduction);

    var childBonus = children * (over70 ? P.childBonusHigh : P.childBonusLow);
    var baseLimit = (over70 ? P.baseLimitHigh : P.baseLimitLow) + childBonus;
    var extraLimit = over70 ? P.extraLimitHigh : P.extraLimitLow;

    var extraCategoryDeduction = marketBucket * P.rateMarket
      + transitBucket * P.rateTransit
      + cultureBucket * P.rateCulture;

    var basePart = Math.min(afterThreshold, baseLimit);
    var excessOverBase = Math.max(afterThreshold - baseLimit, 0);
    var extraPart = Math.min(excessOverBase, extraCategoryDeduction, extraLimit);
    var deduction = roundWon(basePart + extraPart);

    var maxDeduction = roundWon(baseLimit + Math.min(extraLimit, extraCategoryDeduction));
    var remainingHeadroom = Math.max(0, maxDeduction - deduction);
    var passed = totalSpend > threshold;
    var shortfall = Math.max(threshold - totalSpend, 0);

    var marginalRate = estimateMarginalRate(gross, 0);
    var marginalRateLocal = marginalRate * 1.1;
    var saving = roundWon(deduction * marginalRateLocal);

    return {
      year: P.year,
      settle: P.settle,
      gross: gross,
      over70: over70,
      children: children,
      transitMethod: transitMethod,
      threshold: threshold,
      totalSpend: roundWon(totalSpend),
      passed: passed,
      shortfall: roundWon(shortfall),
      exceeded: roundWon(Math.max(totalSpend - threshold, 0)),
      rawDeduction: roundWon(rawDeduction),
      thresholdDeduction: roundWon(thresholdDeduction),
      afterThreshold: roundWon(afterThreshold),
      baseLimit: baseLimit,
      childBonus: childBonus,
      extraLimit: extraLimit,
      extraCategoryDeduction: roundWon(extraCategoryDeduction),
      basePart: roundWon(basePart),
      extraPart: roundWon(extraPart),
      deduction: deduction,
      maxDeduction: maxDeduction,
      remainingHeadroom: roundWon(remainingHeadroom),
      limitReached: deduction >= maxDeduction && maxDeduction > 0,
      marginalRate: marginalRate,
      marginalRateLocal: marginalRateLocal,
      saving: saving
    };
  }

  /**
   * simulateCardSpend(input, amount) — 추가 지출 amount를 결제수단별로 썼을 때
   * 소득공제 증가분·절세액 비교 (credit · check · market · transit · culture)
   */
  function simulateCardSpend(input, amount) {
    input = input || {};
    var amt = nonNeg(amount);
    var base = calcCardDeduction(input);
    var P = cardProfile(base.year);
    var methods = ['credit', 'check', 'market', 'transit', 'culture'];
    var options = {};
    var bestMethod = null;
    var bestDelta = -1;

    for (var i = 0; i < methods.length; i++) {
      var m = methods[i];
      var next = {};
      for (var k in input) {
        if (Object.prototype.hasOwnProperty.call(input, k)) { next[k] = input[k]; }
      }
      if (m === 'credit') { next.credit = nonNeg(input.credit) + amt; }
      else if (m === 'check') { next.checkCard = nonNeg(input.checkCard) + amt; }
      else if (m === 'market') { next.market = nonNeg(input.market) + amt; }
      else if (m === 'transit') {
        if (P.transitSeparate) { next.transit = nonNeg(input.transit) + amt; }
        else if (base.transitMethod === 'check') { next.checkCard = nonNeg(input.checkCard) + amt; }
        else { next.credit = nonNeg(input.credit) + amt; }
      } else { next.culture = nonNeg(input.culture) + amt; }

      var after = calcCardDeduction(next);
      var delta = after.deduction - base.deduction;
      options[m] = {
        method: m,
        afterDeduction: after.deduction,
        deltaDeduction: roundWon(delta),
        deltaSaving: roundWon(delta * base.marginalRateLocal)
      };
      if (delta > bestDelta) { bestDelta = delta; bestMethod = m; }
    }

    return {
      amount: roundWon(amt),
      baseDeduction: base.deduction,
      baseSaving: base.saving,
      threshold: base.threshold,
      totalSpend: base.totalSpend,
      shortfall: base.shortfall,
      passed: base.passed,
      limitReached: base.limitReached,
      remainingHeadroom: base.remainingHeadroom,
      options: options,
      bestMethod: bestMethod,
      bestDelta: roundWon(bestDelta < 0 ? 0 : bestDelta)
    };
  }

  /* =====================================================================
   * 22. 복리·적립식 투자 계산기 — S&P500·배당 재투자 세전/세후 수익
   *    - 월 적립·월 복리(적립금은 매월 말 납입) 가정
   *    - 과세: 일반 15.4%(배당소득세 14% + 지방세 1.4%) · 해외주식 22%(연 250만 원 공제)
   *            · ISA 9.9%(일반형 200만 원 비과세) · 비과세·과세이연 0%
   *    - 세금은 매년 분배금·매매차익 원천징수를 단순화해 최종 수익에 일괄 적용한 참고값
   * ===================================================================== */

  var COMPOUND = {
    taxGeneral: 0.154,
    taxOverseas: 0.22,
    overseasDeduction: 2500000,
    taxIsa: 0.099,
    isaExempt: 2000000,
    maxYears: 60
  };

  function compoundTaxRate(taxType) {
    if (taxType === 'overseas') { return COMPOUND.taxOverseas; }
    if (taxType === 'isa') { return COMPOUND.taxIsa; }
    if (taxType === 'taxfree') { return 0; }
    return COMPOUND.taxGeneral;
  }

  function compoundTaxOf(taxType, gain) {
    var g = Math.max(0, gain);
    if (taxType === 'overseas') {
      return roundWon(Math.max(0, g - COMPOUND.overseasDeduction) * COMPOUND.taxOverseas);
    }
    if (taxType === 'isa') {
      return roundWon(Math.max(0, g - COMPOUND.isaExempt) * COMPOUND.taxIsa);
    }
    if (taxType === 'taxfree') { return 0; }
    return roundWon(g * COMPOUND.taxGeneral);
  }

  /**
   * calcCompound(input)
   * input: {
   *   initial: 10000000,      // 초기 원금
   *   monthly: 500000,        // 월 적립금
   *   annualReturn: 7,        // 기대 연 수익률(%) — 7 또는 0.07
   *   years: 20,              // 투자 기간(년)
   *   taxType: 'general' | 'overseas' | 'isa' | 'taxfree',
   *   inflation: 2.5          // 물가상승률(%) — 실질 구매력 환산용
   * }
   */
  function calcCompound(input) {
    input = input || {};
    var initial = nonNeg(input.initial);
    var monthly = nonNeg(input.monthly);
    var annualReturn = num(input.annualReturn, 7);
    if (annualReturn > 1) { annualReturn = annualReturn / 100; }
    if (annualReturn < -0.99) { annualReturn = -0.99; }
    var years = Math.floor(nonNeg(input.years));
    if (years > COMPOUND.maxYears) { years = COMPOUND.maxYears; }
    var taxType = input.taxType;
    if (taxType !== 'overseas' && taxType !== 'isa' && taxType !== 'taxfree') { taxType = 'general'; }
    var inflation = num(input.inflation, 2.5);
    if (inflation > 1) { inflation = inflation / 100; }
    if (inflation < 0) { inflation = 0; }

    var monthlyRate = annualReturn / 12;
    var months = years * 12;
    var growth = Math.pow(1 + monthlyRate, months);
    var fvInitial = initial * growth;
    var fvMonthly = monthlyRate === 0 ? monthly * months : monthly * (growth - 1) / monthlyRate;
    var grossAssets = (initial > 0 || monthly > 0) ? fvInitial + fvMonthly : 0;
    var contributions = initial + monthly * months;
    var gain = Math.max(0, grossAssets - contributions);
    var tax = compoundTaxOf(taxType, gain);
    var afterTaxAssets = grossAssets - tax;
    var afterTaxGain = afterTaxAssets - contributions;
    var realValue = years > 0 ? afterTaxAssets / Math.pow(1 + inflation, years) : afterTaxAssets;

    // 단리로 같은 금액을 넣었다면의 이자 — 복리 효과 = 세전 수익 − 단리 이자
    var simpleInterest = initial * annualReturn * years
      + monthly * annualReturn * (months * (months - 1) / 2) / 12;
    var compoundingBonus = grossAssets - (contributions + simpleInterest);

    // 연도별 자산 추이 (복리 효과 시각화)
    var schedule = [];
    for (var y = 1; y <= years; y++) {
      var m = y * 12;
      var gy = Math.pow(1 + monthlyRate, m);
      var bal = initial * gy + (monthlyRate === 0 ? monthly * m : monthly * (gy - 1) / monthlyRate);
      var contrib = initial + monthly * m;
      schedule.push({
        year: y,
        contributions: roundWon(contrib),
        balance: roundWon(bal),
        gain: roundWon(Math.max(0, bal - contrib))
      });
    }

    // 과세 유형별 비교 (같은 세전 수익 기준)
    var byTax = {};
    var types = ['general', 'overseas', 'isa', 'taxfree'];
    for (var i = 0; i < types.length; i++) {
      var tt = types[i];
      var tx = compoundTaxOf(tt, gain);
      byTax[tt] = {
        taxType: tt,
        taxRate: compoundTaxRate(tt),
        tax: tx,
        afterTaxAssets: roundWon(grossAssets - tx),
        afterTaxGain: roundWon(grossAssets - tx - contributions)
      };
    }

    return {
      initial: roundWon(initial),
      monthly: roundWon(monthly),
      annualReturn: annualReturn,
      years: years,
      months: months,
      taxType: taxType,
      taxRate: compoundTaxRate(taxType),
      inflation: inflation,
      contributions: roundWon(contributions),
      grossAssets: roundWon(grossAssets),
      gain: roundWon(gain),
      tax: tax,
      afterTaxAssets: roundWon(afterTaxAssets),
      afterTaxGain: roundWon(afterTaxGain),
      afterTaxReturnPct: contributions > 0 ? afterTaxGain / contributions : 0,
      realValue: roundWon(realValue),
      simpleInterest: roundWon(simpleInterest),
      compoundingBonus: roundWon(compoundingBonus),
      multiple: contributions > 0 ? afterTaxAssets / contributions : 0,
      schedule: schedule,
      byTax: byTax
    };
  }

  /* =====================================================================
   * 23. 전세보증금 반환보증료 · 전세사기 안전도 계산기
   *    - HUG 전세보증금반환보증(2026.10.30.~ 전세반환보증): 보증료율표(2025.3.31.~),
   *      90% 룰(보증금+선순위 ≤ 주택가격×90%), 선순위채권 주택가격의 60% 이내
   *    - HF 일반전세지킴보증: LTV 70/80/90% → 연 0.04/0.11/0.18% (HF 전세자금보증 이용자)
   *    - SGI 전세금보장신용보험: 아파트 0.229% · 기타 0.260%
   *    - 전월세전환율: 2026년 6.5% → 2027.1.1. 신규 신청분 6.7% (HUG 2026.12.18. 공지)
   * ===================================================================== */

  var JEONSE_INS = {
    conversionRate: { '2026': 0.065, '2027': 0.067 },
    regionCap: { metro: 700000000, other: 500000000 },
    hugHousingValueRate: 0.90,
    hugSeniorLimitRate: 0.60,
    officialHugMultiplier: 1.40,
    officialSgiMultiplier: 1.30,
    surchargeRate: 0.10,
    surchargeThresholdRate: 0.50,
    eContractDiscount: 0.03,
    hfHousePriceLimit: 1200000000,
    sgiOtherCap: 1000000000,
    discountRates: { none: 0, low: 0.60, newlywed: 0.40 },
    hugRates: {
      apartment: {
        '1': [0.00097, 0.00117, 0.00137],
        '2': [0.00102, 0.00124, 0.00146],
        '5': [0.00107, 0.00131, 0.00154],
        'inf': [0.00113, 0.00138, 0.00164]
      },
      other: {
        '1': [0.00111, 0.00142, 0.00172],
        '2': [0.00117, 0.00151, 0.00184],
        '5': [0.00124, 0.00161, 0.00197],
        'inf': [0.00132, 0.00172, 0.00211]
      }
    },
    hfRates: [0.0004, 0.0011, 0.0018],
    sgiRates: { apartment: 0.00229, other: 0.0026 }
  };

  function jeonseHugBucket(x) {
    if (x <= 100000000) { return '1'; }
    if (x <= 200000000) { return '2'; }
    if (x <= 500000000) { return '5'; }
    return 'inf';
  }

  /**
   * calcJeonseInsurance(input)
   * input: {
   *   year: '2026' | '2027',            // 신청 연도(전월세전환율 6.5% / 6.7%)
   *   deposit: 300000000,               // 전세보증금
   *   monthlyRent: 0,                   // 월세(반전세 환산용)
   *   housePrice: 400000000,            // 매매시세 또는 공시가격
   *   priceBase: 'market' | 'official', // official이면 공시가격 × 140%(HUG)
   *   seniorDebt: 0,                    // 선순위 채권(근저당 채권최고액 + 다른 임차인 보증금)
   *   housingType: 'apartment' | 'other',
   *   region: 'metro' | 'other',
   *   contractYears: 2,
   *   discount: 'none' | 'low' | 'newlywed',
   *   eContract: false
   * }
   */
  function calcJeonseInsurance(input) {
    input = input || {};
    var year = input.year === '2027' ? '2027' : '2026';
    var conversionRate = JEONSE_INS.conversionRate[year];
    var deposit = nonNeg(input.deposit);
    var monthlyRent = nonNeg(input.monthlyRent);
    var priceInput = nonNeg(input.housePrice);
    var priceBase = input.priceBase === 'official' ? 'official' : 'market';
    var seniorDebt = nonNeg(input.seniorDebt);
    var housingType = input.housingType === 'other' ? 'other' : 'apartment';
    var region = input.region === 'other' ? 'other' : 'metro';
    var contractYears = num(input.contractYears, 2);
    if (contractYears <= 0) { contractYears = 2; }
    if (contractYears > 10) { contractYears = 10; }
    var discountKey = JEONSE_INS.discountRates[input.discount] !== undefined ? input.discount : 'none';
    var discountRate = JEONSE_INS.discountRates[discountKey];
    var eContract = !!input.eContract;
    var eDiscount = eContract ? JEONSE_INS.eContractDiscount : 0;

    var convertedMonthly = monthlyRent > 0 ? (monthlyRent * 12) / conversionRate : 0;
    var effectiveDeposit = deposit + convertedMonthly;
    var housePrice = priceInput > 0
      ? (priceBase === 'official' ? priceInput * JEONSE_INS.officialHugMultiplier : priceInput)
      : 0;
    var houseValue = housePrice * JEONSE_INS.hugHousingValueRate;
    var sgiHousePrice = priceInput > 0
      ? (priceBase === 'official' ? priceInput * JEONSE_INS.officialSgiMultiplier : priceInput)
      : 0;

    var jeonseRatio = housePrice > 0 ? effectiveDeposit / housePrice : 0;
    var seniorRatio = housePrice > 0 ? seniorDebt / housePrice : 0;
    var combinedRatio = housePrice > 0 ? (effectiveDeposit + seniorDebt) / housePrice : 0;
    var debtRatio = houseValue > 0 ? (effectiveDeposit + seniorDebt) / houseValue : 0;
    var hugLimit = Math.max(0, houseValue - seniorDebt);
    var regionCap = JEONSE_INS.regionCap[region];
    var capOk = effectiveDeposit <= regionCap + 1e-6;
    var seniorOk = seniorDebt <= housePrice * JEONSE_INS.hugSeniorLimitRate + 1e-6;
    var debtOk = debtRatio <= 1 + 1e-9 && effectiveDeposit <= hugLimit + 1e-6;
    var valid = deposit > 0 && housePrice > 0;
    var eligible = valid && capOk && seniorOk && debtOk;

    // HUG 보증료율
    var bucket = jeonseHugBucket(effectiveDeposit);
    var col = debtRatio <= 0.70 + 1e-9 ? 0 : (debtRatio <= 0.80 + 1e-9 ? 1 : 2);
    var hugBaseRate = JEONSE_INS.hugRates[housingType][bucket][col];
    var surchargeApplied = seniorDebt > houseValue * JEONSE_INS.surchargeThresholdRate + 1e-6;
    var surcharge = surchargeApplied ? JEONSE_INS.surchargeRate : 0;
    var hugEffectiveRate = hugBaseRate * (1 + surcharge) * (1 - discountRate) * (1 - eDiscount);
    var hugFee = effectiveDeposit * hugEffectiveRate * contractYears;
    var hugFeeBase = effectiveDeposit * hugBaseRate * contractYears;
    var hugFeeAnnual = effectiveDeposit * hugEffectiveRate;

    // HF (LTV = (보증금 + 선순위) ÷ 주택가격)
    var hfLtv = housePrice > 0 ? (effectiveDeposit + seniorDebt) / housePrice : 0;
    var hfRate = hfLtv <= 0.70 + 1e-9 ? JEONSE_INS.hfRates[0]
      : (hfLtv <= 0.80 + 1e-9 ? JEONSE_INS.hfRates[1]
      : (hfLtv <= 0.90 + 1e-9 ? JEONSE_INS.hfRates[2] : 0));
    var hfEligible = valid && hfLtv <= 0.90 + 1e-9 && housePrice <= JEONSE_INS.hfHousePriceLimit + 1e-9
      && effectiveDeposit <= regionCap + 1e-6;
    var hfFee = hfEligible ? effectiveDeposit * hfRate * contractYears : 0;

    // SGI
    var sgiLtv = sgiHousePrice > 0 ? (effectiveDeposit + seniorDebt) / sgiHousePrice : 0;
    var sgiRate = JEONSE_INS.sgiRates[housingType];
    var sgiEligible = valid && sgiLtv <= 1 + 1e-9
      && (housingType === 'apartment' || effectiveDeposit <= JEONSE_INS.sgiOtherCap + 1e-6);
    var sgiFee = sgiEligible ? effectiveDeposit * sgiRate * contractYears : 0;

    // 전세사기 안전도: 전세가율과 선순위 포함 비율 중 높은 값
    var riskBasis = Math.max(jeonseRatio, combinedRatio);
    var riskLevel = riskBasis < 0.70 ? 'safe' : (riskBasis < 0.80 ? 'caution' : 'danger');

    // 시세 10% 하락 스트레스
    var priceDown = housePrice * 0.90;
    var houseValueDown = houseValue * 0.90;
    var jeonseRatioDown = priceDown > 0 ? effectiveDeposit / priceDown : 0;
    var debtRatioDown = houseValueDown > 0 ? (effectiveDeposit + seniorDebt) / houseValueDown : 0;
    var eligibleDown = valid && capOk && seniorDebt <= priceDown * JEONSE_INS.hugSeniorLimitRate + 1e-6
      && debtRatioDown <= 1 + 1e-9;

    // 공시가격 126% 룰 (공시가격 × 140% × 90%)
    var official126 = null;
    if (priceBase === 'official' && priceInput > 0) {
      var limit126 = priceInput * JEONSE_INS.officialHugMultiplier * JEONSE_INS.hugHousingValueRate;
      official126 = {
        limit: roundWon(limit126),
        combined: roundWon(effectiveDeposit + seniorDebt),
        ok: (effectiveDeposit + seniorDebt) <= limit126 + 1e-6
      };
    }

    return {
      year: year,
      conversionRate: conversionRate,
      deposit: roundWon(deposit),
      monthlyRent: roundWon(monthlyRent),
      convertedMonthly: roundWon(convertedMonthly),
      effectiveDeposit: roundWon(effectiveDeposit),
      housePrice: roundWon(housePrice),
      houseValue: roundWon(houseValue),
      priceBase: priceBase,
      seniorDebt: roundWon(seniorDebt),
      seniorRatio: seniorRatio,
      jeonseRatio: jeonseRatio,
      combinedRatio: combinedRatio,
      debtRatio: debtRatio,
      hugLimit: roundWon(hugLimit),
      regionCap: regionCap,
      capOk: capOk,
      seniorOk: seniorOk,
      debtOk: debtOk,
      valid: valid,
      eligible: eligible,
      hugBucket: bucket,
      hugCol: col,
      hugBaseRate: hugBaseRate,
      surchargeApplied: surchargeApplied,
      discountRate: discountRate,
      eDiscount: eDiscount,
      hugEffectiveRate: hugEffectiveRate,
      hugFeeAnnual: roundWon(hugFeeAnnual),
      hugFeeBase: roundWon(hugFeeBase),
      hugFee: roundWon(hugFee),
      hfLtv: hfLtv,
      hfRate: hfRate,
      hfEligible: hfEligible,
      hfFee: roundWon(hfFee),
      sgiLtv: sgiLtv,
      sgiRate: sgiRate,
      sgiEligible: sgiEligible,
      sgiFee: roundWon(sgiFee),
      riskBasis: riskBasis,
      riskLevel: riskLevel,
      stress: {
        priceDown: roundWon(priceDown),
        jeonseRatio: jeonseRatioDown,
        debtRatio: debtRatioDown,
        eligible: eligibleDown
      },
      official126: official126,
      contractYears: contractYears
    };
  }

  /* =====================================================================
   * 24. 주택담보대출 중도상환·조기상환 절감 이자 계산기
   *    - 중도상환수수료 = 중도상환원금 × 수수료율 × 잔존일수 ÷ 대출기간(최대 3년)
   *    - 금소법 §20: 대출일부터 3년 경과 후 상환은 수수료 면제
   *    - 일부 상환 시 ① 월 납입액 유지·만기 단축 ② 만기 유지·월 납입액 감소 비교
   * ===================================================================== */

  var MORTGAGE_EARLY = {
    feePeriodDays: 1095,
    daysPerMonth: 365 / 12,
    defaultFeeRate: 0.0065
  };

  function amortFixed(principal, monthlyRate, months, method, fixedPayment, fixedPrincipal) {
    var bal = principal;
    var totalInterest = 0;
    var totalPayment = 0;
    var k = 0;
    var cap = months + 24;
    while (bal > 0.0001 && k < cap) {
      k++;
      var interest = bal * monthlyRate;
      var pp;
      if (method === 'equalPrincipal') {
        pp = fixedPrincipal > 0 ? fixedPrincipal : (principal / months);
        if (k >= months || pp > bal) { pp = bal; }
      } else {
        pp = fixedPayment - interest;
        if (k >= months || pp > bal) { pp = bal; }
      }
      if (pp < 0) { pp = 0; }
      bal -= pp;
      if (bal < 0.0001) { bal = 0; }
      totalInterest += interest;
      totalPayment += pp + interest;
    }
    return { totalInterest: totalInterest, totalPayment: totalPayment, months: k, balance: bal };
  }

  /**
   * calcMortgageEarly(input)
   * input: {
   *   balance: 300000000,          // 대출 잔액
   *   annualRate: 4.5,             // 연 금리(%) — 4.5 또는 0.045
   *   remainMonths: 300,           // 남은 상환 기간(개월)
   *   method: 'equalPayment' | 'equalPrincipal',
   *   elapsedMonths: 12,           // 대출 실행 후 경과 개월(수수료 잔존일수 계산)
   *   prepay: 50000000,            // 중도상환 원금
   *   feeRate: 0.65,               // 중도상환수수료율(%) — 0.65 또는 0.0065
   *   annualFree: 0,               // 연간 수수료 면제 한도(원)
   *   includeFee: true,            // 중도상환수수료 포함 여부
   *   mode: 'shorten' | 'reduce'   // 월 납입 유지·만기 단축 / 만기 유지·월 납입 감소
   * }
   */
  function calcMortgageEarly(input) {
    input = input || {};
    var balance = nonNeg(input.balance);
    var annualRate = num(input.annualRate, 4.5);
    if (annualRate > 1) { annualRate = annualRate / 100; }
    var remainMonths = Math.floor(nonNeg(input.remainMonths));
    var method = input.method === 'equalPrincipal' ? 'equalPrincipal' : 'equalPayment';
    var elapsedMonths = Math.floor(nonNeg(input.elapsedMonths));
    var prepay = nonNeg(input.prepay);
    if (prepay > balance) { prepay = balance; }
    var feeRate = num(input.feeRate, MORTGAGE_EARLY.defaultFeeRate);
    if (feeRate > 1) { feeRate = feeRate / 100; }
    if (feeRate < 0) { feeRate = 0; }
    var annualFree = nonNeg(input.annualFree);
    var includeFee = input.includeFee === false ? false : true;
    var mode = input.mode === 'reduce' ? 'reduce' : 'shorten';
    var valid = balance > 0 && remainMonths > 0;

    var monthlyRate = annualRate / 12;
    var basePayment = method === 'equalPayment' ? monthlyPaymentOf(balance, monthlyRate, remainMonths) : 0;
    var basePrincipalPart = method === 'equalPrincipal' ? balance / remainMonths : 0;
    var baseFirstPayment = method === 'equalPayment' ? basePayment : basePrincipalPart + balance * monthlyRate;
    var base = valid
      ? amortFixed(balance, monthlyRate, remainMonths, method, basePayment, basePrincipalPart)
      : { totalInterest: 0, totalPayment: 0, months: 0 };
    var newBalance = Math.max(0, balance - prepay);

    var shorten = { months: remainMonths, monthsSaved: 0, totalInterest: roundWon(base.totalInterest), interestSaved: 0, monthlyPayment: roundWon(baseFirstPayment) };
    var reduce = { months: remainMonths, monthlyPayment: roundWon(basePayment || baseFirstPayment), monthlyReduction: 0, totalInterest: roundWon(base.totalInterest), interestSaved: 0 };

    if (valid && prepay > 0) {
      if (newBalance <= 0.0001) {
        shorten = {
          months: 0,
          monthsSaved: remainMonths,
          totalInterest: 0,
          interestSaved: roundWon(base.totalInterest),
          monthlyPayment: roundWon(baseFirstPayment)
        };
        reduce = {
          months: remainMonths,
          monthlyPayment: 0,
          monthlyReduction: roundWon(baseFirstPayment),
          totalInterest: 0,
          interestSaved: roundWon(base.totalInterest)
        };
      } else if (method === 'equalPayment') {
        var s = amortFixed(newBalance, monthlyRate, remainMonths, 'equalPayment', basePayment, 0);
        shorten = {
          months: s.months,
          monthsSaved: remainMonths - s.months,
          totalInterest: roundWon(s.totalInterest),
          interestSaved: roundWon(base.totalInterest - s.totalInterest),
          monthlyPayment: roundWon(basePayment)
        };
        var newPayment = monthlyPaymentOf(newBalance, monthlyRate, remainMonths);
        var rd = amortFixed(newBalance, monthlyRate, remainMonths, 'equalPayment', newPayment, 0);
        reduce = {
          months: remainMonths,
          monthlyPayment: roundWon(newPayment),
          monthlyReduction: roundWon(basePayment - newPayment),
          totalInterest: roundWon(rd.totalInterest),
          interestSaved: roundWon(base.totalInterest - rd.totalInterest)
        };
      } else {
        var s2 = amortFixed(newBalance, monthlyRate, remainMonths, 'equalPrincipal', 0, basePrincipalPart);
        shorten = {
          months: s2.months,
          monthsSaved: remainMonths - s2.months,
          totalInterest: roundWon(s2.totalInterest),
          interestSaved: roundWon(base.totalInterest - s2.totalInterest),
          monthlyPayment: roundWon(baseFirstPayment)
        };
        var newPrincipalPart = newBalance / remainMonths;
        var rd2 = amortFixed(newBalance, monthlyRate, remainMonths, 'equalPrincipal', 0, newPrincipalPart);
        var reduceFirstPayment = newPrincipalPart + newBalance * monthlyRate;
        reduce = {
          months: remainMonths,
          monthlyPayment: roundWon(reduceFirstPayment),
          monthlyReduction: roundWon(baseFirstPayment - reduceFirstPayment),
          totalInterest: roundWon(rd2.totalInterest),
          interestSaved: roundWon(base.totalInterest - rd2.totalInterest)
        };
      }
    }

    // 중도상환수수료: 잔존일수 ÷ 대출기간(최대 3년으로 간주)
    var totalTermDays = (elapsedMonths + remainMonths) * MORTGAGE_EARLY.daysPerMonth;
    var elapsedDays = elapsedMonths * MORTGAGE_EARLY.daysPerMonth;
    var feePeriodDays = Math.min(totalTermDays, MORTGAGE_EARLY.feePeriodDays);
    var remainingFeeDays = Math.max(0, feePeriodDays - elapsedDays);
    var feeWaived = remainingFeeDays <= 0;
    var feeBase = (!feeWaived && feePeriodDays > 0) ? prepay * feeRate * (remainingFeeDays / feePeriodDays) : 0;
    var chargeablePrepay = Math.max(0, prepay - annualFree);
    var feeRaw = (!feeWaived && feePeriodDays > 0) ? chargeablePrepay * feeRate * (remainingFeeDays / feePeriodDays) : 0;
    var feeCharged = includeFee ? feeRaw : 0;

    var selected = mode === 'reduce' ? reduce : shorten;
    var interestSaved = selected.interestSaved;
    var netSaving = roundWon(interestSaved - feeCharged);

    return {
      valid: valid,
      balance: roundWon(balance),
      annualRate: annualRate,
      remainMonths: remainMonths,
      method: method,
      elapsedMonths: elapsedMonths,
      prepayAmount: roundWon(prepay),
      prepayRatio: balance > 0 ? prepay / balance : 0,
      newBalance: roundWon(newBalance),
      monthlyPaymentBefore: roundWon(baseFirstPayment),
      baseMonthlyPayment: roundWon(basePayment),
      totalInterestBefore: roundWon(base.totalInterest),
      totalPaymentBefore: roundWon(base.totalPayment),
      shorten: shorten,
      reduce: reduce,
      mode: mode,
      interestSaved: interestSaved,
      monthlyReduction: reduce.monthlyReduction,
      monthsSaved: shorten.monthsSaved,
      feeRate: feeRate,
      feePeriodDays: feePeriodDays,
      remainingFeeDays: remainingFeeDays,
      feeWaived: feeWaived,
      feeBase: roundWon(feeBase),
      annualFree: roundWon(annualFree),
      includeFee: includeFee,
      fee: roundWon(feeCharged),
      netSaving: netSaving,
      verdict: netSaving > 0 ? 'benefit' : 'hold'
    };
  }

  /* =====================================================================
   * 25. 퇴직연금 DB형·DC형·퇴직소득세 비교 계산기
   *    - 퇴직소득세: 소득세법 §48(근속연수공제·환산급여공제), §55(기본세율 6~45%)
   *    - 2023.1.1. 개정 근속연수공제: 5년 이하 100만×n / 5~10년 500만+200만×(n−5)
   *      / 10~20년 1,500만+250만×(n−10) / 20년 초과 4,000만+300만×(n−20)
   *    - 환산급여 = (퇴직소득금액 − 근속연수공제) × 12 ÷ 근속연수
   *    - 환산급여공제: 800만 이하 100% / 7,000만 이하 60% / 1억 이하 55%
   *      / 3억 이하 45% / 3억 초과 35%
   *    - 퇴직소득세 = (환산과세표준 × 기본세율 − 누진공제) ÷ 12 × 근속연수, 지방소득세 10%
   *    - 연금수령 감면(소득세법 §129①5의3, 2026.1.1. 시행):
   *      실제 수령연차 10년 이하 30% / 10년 초과 20년 이하 40% / 20년 초과 50% 감면
   *    - DB형: 퇴직 직전 월 평균임금 × 근속연수 (운용수익은 회사 귀속)
   *    - DC형: 매년 연간 임금총액의 1/12 납입 + 운용수익 (근로자 귀속)
   * ===================================================================== */

  var RETIREMENT = {
    maxYears: 40,
    localTaxRate: 0.10,
    pensionReduction: { upTo10: 0.30, upTo20: 0.40, over20: 0.50 }
  };

  function retirementServiceDeduction(years) {
    var n = Math.max(1, Math.floor(years));
    if (n <= 5) { return n * 1000000; }
    if (n <= 10) { return 5000000 + (n - 5) * 2000000; }
    if (n <= 20) { return 15000000 + (n - 10) * 2500000; }
    return 40000000 + (n - 20) * 3000000;
  }

  function retirementConvertedDeduction(converted) {
    var x = Math.max(0, converted);
    if (x <= 8000000) { return x; }
    if (x <= 70000000) { return 8000000 + (x - 8000000) * 0.60; }
    if (x <= 100000000) { return 45200000 + (x - 70000000) * 0.55; }
    if (x <= 300000000) { return 61700000 + (x - 100000000) * 0.45; }
    return 151700000 + (x - 300000000) * 0.35;
  }

  function retirementTaxDetail(severance, years) {
    var n = Math.max(1, Math.floor(years));
    var amount = nonNeg(severance);
    var serviceDeduction = Math.min(amount, retirementServiceDeduction(n));
    var afterService = Math.max(0, amount - serviceDeduction);
    var convertedSalary = afterService * 12 / n;
    var convertedDeduction = Math.min(convertedSalary, retirementConvertedDeduction(convertedSalary));
    var taxableBase = Math.max(0, convertedSalary - convertedDeduction);
    var appliedRate = 0;
    var progressiveDeduction = 0;
    if (taxableBase > 0) {
      for (var i = 0; i < TAX_BRACKETS.length; i++) {
        if (taxableBase <= TAX_BRACKETS[i].limit) {
          appliedRate = TAX_BRACKETS[i].rate;
          progressiveDeduction = TAX_BRACKETS[i].deduction;
          break;
        }
      }
    }
    var convertedTax = roundWon(Math.max(0, taxableBase * appliedRate - progressiveDeduction));
    var incomeTax = roundWon(convertedTax * n / 12);
    var localTax = roundWon(incomeTax * RETIREMENT.localTaxRate);
    var totalTax = incomeTax + localTax;
    var r = RETIREMENT.pensionReduction;
    return {
      years: n,
      severance: roundWon(amount),
      serviceDeduction: roundWon(serviceDeduction),
      convertedSalary: roundWon(convertedSalary),
      convertedDeduction: roundWon(convertedDeduction),
      taxableBase: roundWon(taxableBase),
      appliedRate: appliedRate,
      progressiveDeduction: progressiveDeduction,
      convertedTax: convertedTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      effectiveRate: amount > 0 ? totalTax / amount : 0,
      afterTax: roundWon(amount - totalTax),
      pensionTax: {
        upTo10: roundWon(totalTax * (1 - r.upTo10)),
        upTo20: roundWon(totalTax * (1 - r.upTo20)),
        over20: roundWon(totalTax * (1 - r.over20))
      },
      pensionSaving: {
        upTo10: roundWon(totalTax * r.upTo10),
        upTo20: roundWon(totalTax * r.upTo20),
        over20: roundWon(totalTax * r.over20)
      }
    };
  }

  // DC형 적립금: 매년 말 연간 임금총액의 1/12 납입, 다음 해부터 운용수익률만큼 복리
  function dcRetirementBalance(annualSalary, years, salaryGrowth, dcReturn) {
    var bal = 0;
    for (var t = 1; t <= years; t++) {
      var yearSalary = annualSalary * Math.pow(1 + salaryGrowth, t - 1);
      bal = bal * (1 + dcReturn) + yearSalary / 12;
    }
    return bal;
  }

  /**
   * calcRetirementPension(input)
   * input: {
   *   annualSalary: 60000000,  // 입사 첫해 연봉(원)
   *   years: 15,               // 근속연수(년)
   *   salaryGrowth: 3,         // 연봉 상승률(%) — 3 또는 0.03
   *   dcReturn: 4.5            // DC형 연 운용수익률(%) — 4.5 또는 0.045
   * }
   */
  function calcRetirementPension(input) {
    input = input || {};
    var annualSalary = nonNeg(input.annualSalary);
    var years = Math.floor(nonNeg(input.years));
    if (years > RETIREMENT.maxYears) { years = RETIREMENT.maxYears; }
    var salaryGrowth = num(input.salaryGrowth, 3);
    if (salaryGrowth > 1) { salaryGrowth = salaryGrowth / 100; }
    if (salaryGrowth < -0.5) { salaryGrowth = -0.5; }
    var dcReturn = num(input.dcReturn, 4.5);
    if (dcReturn > 1) { dcReturn = dcReturn / 100; }
    if (dcReturn < -0.5) { dcReturn = -0.5; }

    var valid = annualSalary > 0 && years > 0;
    var finalYearSalary = years > 0 ? annualSalary * Math.pow(1 + salaryGrowth, years - 1) : 0;
    var finalMonthlyWage = finalYearSalary / 12;
    var dbSeverance = valid ? finalMonthlyWage * years : 0;

    var dcBalance = 0;
    var dcContributions = 0;
    var schedule = [];
    if (valid) {
      for (var t = 1; t <= years; t++) {
        var ys = annualSalary * Math.pow(1 + salaryGrowth, t - 1);
        var contribution = ys / 12;
        dcContributions += contribution;
        dcBalance = dcBalance * (1 + dcReturn) + contribution;
        schedule.push({
          year: t,
          yearSalary: roundWon(ys),
          contribution: roundWon(contribution),
          dcBalance: roundWon(dcBalance),
          dbSeverance: roundWon(ys / 12 * t)
        });
      }
    }
    var dcGain = dcBalance - dcContributions;
    var diff = dcBalance - dbSeverance;
    var winner = diff > 0 ? 'dc' : (diff < 0 ? 'db' : 'even');

    var dcBreakEvenReturn = null;
    if (valid) {
      var lo = -0.5;
      var hi = 1.0;
      var fLo = dcRetirementBalance(annualSalary, years, salaryGrowth, lo) - dbSeverance;
      var fHi = dcRetirementBalance(annualSalary, years, salaryGrowth, hi) - dbSeverance;
      if (fLo <= 0 && fHi >= 0) {
        for (var k = 0; k < 80; k++) {
          var mid = (lo + hi) / 2;
          var fm = dcRetirementBalance(annualSalary, years, salaryGrowth, mid) - dbSeverance;
          if (fm >= 0) { hi = mid; } else { lo = mid; }
        }
        dcBreakEvenReturn = (lo + hi) / 2;
      } else if (fLo > 0) {
        dcBreakEvenReturn = lo;
      }
    }

    var taxDb = retirementTaxDetail(dbSeverance, years);
    var taxDc = retirementTaxDetail(dcBalance, years);

    return {
      valid: valid,
      annualSalary: roundWon(annualSalary),
      years: years,
      salaryGrowth: salaryGrowth,
      dcReturn: dcReturn,
      finalYearSalary: roundWon(finalYearSalary),
      finalMonthlyWage: roundWon(finalMonthlyWage),
      dbSeverance: roundWon(dbSeverance),
      dcContributions: roundWon(dcContributions),
      dcGain: roundWon(dcGain),
      dcBalance: roundWon(dcBalance),
      diff: roundWon(diff),
      winner: winner,
      dcBreakEvenReturn: dcBreakEvenReturn,
      taxDb: taxDb,
      taxDc: taxDc,
      schedule: schedule
    };
  }

  /* =====================================================================
   * 26. 전세자금대출 이자·한도 비교 계산기 (버팀목·신생아 특례·청년·시중은행)
   *    - 버팀목 전세자금대출(2026.10.19. 국토교통부 고시, 유효 2026.10.19.~2027.09.30.)
   *      · 일반: 연소득 5천만 이하, 수도권 보증금 3억·한도 1.2억 / 그 외 2억·8,000만, 70%
   *      · 신혼·2자녀 이상: 연소득 7.5천만·6천만 이하, 수도권 4억·한도 2.5억 / 그 외 3억·1.6억, 80%
   *      · 기본금리 소득×보증금 구간 2.5~3.5% (신혼 1.9~3.3%), 지방 −0.2%p
   *    - 청년전용 버팀목(2026년): 만 19~34세, 연소득 5천만(신혼 7.5천만·2자녀 6천만) 이하,
   *      보증금 3억 이하, 한도 1.5억(만 25세 미만 단독세대주 1.2억), 80%, 2.2~3.3%, 지방 −0.2%p
   *    - 신생아 특례 버팀목(2026.11.26. 국토교통부 고시): 2년 내 출산·입양,
   *      연소득 1.3억(맞벌이 2억·각 1.3억 이하) 이하, 수도권 보증금 5억·한도 2.4억 / 그 외 4억, 80%,
   *      특례금리 1.3~4.3%, 지방 −0.2%p (2025.6.28. 이후 계약 한도 2.4억)
   *    - 순자산 3.45억 원 이하(2026년도 기준), 우대금리 후 최저 연 1.0%
   *    - 시중은행: HF 일반전세자금보증 가정 — 보증금의 80%, 보증한도 4억, 수도권은 8/9 인정
   *      금리는 2026년 12월 금감원 공시(최저 3.60% ~ 5대 은행 평균 4.4~4.9%)를 참고해 직접 입력
   *    - 이자는 만기일시상환(2년 단위) 단리 가정
   * ===================================================================== */

  var JEONSE_LOAN = {
    netWorthCap: 345000000,
    regionalCut: 0.2,
    minRatePct: 1.0,
    buteumok: {
      general: {
        incomeCap: 50000000,
        depositCap: { metro: 300000000, other: 200000000 },
        limit: { metro: 120000000, other: 80000000 },
        ratio: 0.70,
        incomeTiers: [20000000, 40000000, 60000000, 75000000],
        depositTiers: [50000000, 100000000, Infinity],
        rates: [[2.5, 2.6, 2.7], [2.7, 2.8, 2.9], [3.0, 3.1, 3.2], [3.3, 3.4, 3.5]]
      },
      newlywed: {
        incomeCap: 75000000,
        depositCap: { metro: 400000000, other: 300000000 },
        limit: { metro: 250000000, other: 160000000 },
        ratio: 0.80,
        incomeTiers: [20000000, 40000000, 60000000, 75000000],
        depositTiers: [50000000, 100000000, 150000000, Infinity],
        rates: [[1.9, 2.0, 2.1, 2.2], [2.2, 2.3, 2.4, 2.5], [2.6, 2.7, 2.8, 2.9], [3.0, 3.1, 3.2, 3.3]]
      },
      twoChild: {
        incomeCap: 60000000,
        depositCap: { metro: 400000000, other: 300000000 },
        limit: { metro: 250000000, other: 160000000 },
        ratio: 0.80,
        incomeTiers: [20000000, 40000000, 60000000],
        depositTiers: [50000000, 100000000, Infinity],
        rates: [[2.5, 2.6, 2.7], [2.7, 2.8, 2.9], [3.0, 3.1, 3.2]]
      },
      youth: {
        ageMin: 19,
        ageMax: 34,
        incomeCap: 50000000,
        depositCap: { metro: 300000000, other: 300000000 },
        limit: 150000000,
        ratio: 0.80,
        incomeTiers: [20000000, 40000000, 60000000, 75000000],
        rates: [2.2, 2.5, 2.9, 3.3]
      },
      newborn: {
        incomeCap: 130000000,
        incomeCapDual: 200000000,
        depositCap: { metro: 500000000, other: 400000000 },
        limit: 240000000,
        ratio: 0.80,
        incomeTiers: [20000000, 40000000, 60000000, 75000000, 100000000, 130000000, 150000000, 170000000, 200000000],
        depositTiers: [50000000, 100000000, 150000000, Infinity],
        rates: [[1.3, 1.4, 1.5, 1.6], [1.6, 1.7, 1.8, 1.9], [1.9, 2.0, 2.1, 2.2], [2.2, 2.3, 2.4, 2.5],
                [2.55, 2.65, 2.75, 2.85], [2.9, 3.0, 3.1, 3.2], [3.25, 3.35, 3.45, 3.55],
                [3.6, 3.7, 3.8, 3.9], [4.0, 4.1, 4.2, 4.3]]
      }
    },
    bank: {
      depositCap: { metro: 700000000, other: 500000000 },
      cap: 400000000,
      ratio: 0.80,
      metroFactor: 8 / 9
    }
  };

  function jeonseLoanTier(value, tiers) {
    for (var i = 0; i < tiers.length; i++) {
      if (value <= tiers[i] + 1e-6) { return i; }
    }
    return tiers.length - 1;
  }

  function calcJeonseLoan(input) {
    input = input || {};
    var deposit = nonNeg(input.deposit);
    var region = input.region === 'other' ? 'other' : 'metro';
    var income = nonNeg(input.income);
    var age = Math.floor(num(input.age, 30));
    var household = (input.household === 'newlywed' || input.household === 'twoChild') ? input.household : 'general';
    var newborn = !!input.newborn;
    var netWorth = nonNeg(input.netWorth);
    var bankRate = num(input.bankRate, 4.7);
    if (bankRate < 0) { bankRate = 0; }
    if (bankRate < JEONSE_LOAN.minRatePct) { bankRate = JEONSE_LOAN.minRatePct; }
    var termYears = num(input.termYears, 2);
    if (termYears <= 0) { termYears = 2; }
    if (termYears > 10) { termYears = 10; }
    var netWorthOk = netWorth <= JEONSE_LOAN.netWorthCap + 1e-6;
    var cut = region === 'other' ? JEONSE_LOAN.regionalCut : 0;
    var valid = deposit > 0;
    var products = {};

    function finish(key, name, eligible, reasons, hoLimit, ratio, ratePct) {
      var maxLoan = Math.max(0, Math.min(hoLimit, deposit * ratio));
      var rate = Math.max(JEONSE_LOAN.minRatePct, ratePct);
      var loan = eligible ? maxLoan : 0;
      products[key] = {
        key: key,
        name: name,
        eligible: eligible,
        reasons: reasons,
        hoLimit: roundWon(hoLimit),
        ratio: ratio,
        maxLoan: roundWon(maxLoan),
        ratePct: rate,
        loan: roundWon(loan),
        monthlyInterest: roundWon(loan * rate / 100 / 12),
        totalInterest: roundWon(loan * rate / 100 * termYears),
        selfFunding: roundWon(deposit - loan),
        loanShare: deposit > 0 ? loan / deposit : 0
      };
    }

    // 1) 버팀목 일반
    (function () {
      var c = JEONSE_LOAN.buteumok.general;
      var reasons = [];
      if (income > c.incomeCap + 1e-6) { reasons.push('연소득 상한(5,000만 원) 초과'); }
      if (!netWorthOk) { reasons.push('순자산 3.45억 원 초과'); }
      if (deposit > c.depositCap[region] + 1e-6) { reasons.push('보증금 상한 초과'); }
      var it = jeonseLoanTier(income, c.incomeTiers);
      var dt = jeonseLoanTier(deposit, c.depositTiers);
      finish('buteumokGeneral', '버팀목 일반', reasons.length === 0, reasons,
        c.limit[region], c.ratio, c.rates[it][dt] - cut);
    })();

    // 2) 버팀목 신혼부부
    (function () {
      var c = JEONSE_LOAN.buteumok.newlywed;
      var reasons = [];
      if (household !== 'newlywed') { reasons.push('신혼부부 가구만 해당'); }
      if (income > c.incomeCap + 1e-6) { reasons.push('연소득 상한(7,500만 원) 초과'); }
      if (!netWorthOk) { reasons.push('순자산 3.45억 원 초과'); }
      if (deposit > c.depositCap[region] + 1e-6) { reasons.push('보증금 상한 초과'); }
      var it = jeonseLoanTier(income, c.incomeTiers);
      var dt = jeonseLoanTier(deposit, c.depositTiers);
      finish('buteumokNewlywed', '버팀목 신혼부부', reasons.length === 0, reasons,
        c.limit[region], c.ratio, c.rates[it][dt] - cut);
    })();

    // 3) 버팀목 2자녀 이상
    (function () {
      var c = JEONSE_LOAN.buteumok.twoChild;
      var reasons = [];
      if (household !== 'twoChild') { reasons.push('2자녀 이상 가구만 해당'); }
      if (income > c.incomeCap + 1e-6) { reasons.push('연소득 상한(6,000만 원) 초과'); }
      if (!netWorthOk) { reasons.push('순자산 3.45억 원 초과'); }
      if (deposit > c.depositCap[region] + 1e-6) { reasons.push('보증금 상한 초과'); }
      var it = jeonseLoanTier(income, c.incomeTiers);
      var dt = jeonseLoanTier(deposit, c.depositTiers);
      finish('buteumokTwoChild', '버팀목 2자녀 이상', reasons.length === 0, reasons,
        c.limit[region], c.ratio, c.rates[it][dt] - cut);
    })();

    // 4) 청년전용 버팀목
    (function () {
      var c = JEONSE_LOAN.buteumok.youth;
      var reasons = [];
      if (age < c.ageMin || age > c.ageMax) { reasons.push('만 19~34세가 아님'); }
      var incomeCap = household === 'newlywed' ? 75000000 : (household === 'twoChild' ? 60000000 : c.incomeCap);
      if (income > incomeCap + 1e-6) { reasons.push('연소득 상한 초과'); }
      if (!netWorthOk) { reasons.push('순자산 3.45억 원 초과'); }
      if (deposit > c.depositCap[region] + 1e-6) { reasons.push('보증금 상한(3억 원) 초과'); }
      var it = jeonseLoanTier(income, c.incomeTiers);
      finish('youth', '청년전용 버팀목', reasons.length === 0, reasons,
        c.limit, c.ratio, c.rates[it] - cut);
    })();

    // 5) 신생아 특례 버팀목
    (function () {
      var c = JEONSE_LOAN.buteumok.newborn;
      var reasons = [];
      if (!newborn) { reasons.push('2년 내 출산·입양 가구만 해당'); }
      if (income > c.incomeCapDual + 1e-6) { reasons.push('연소득 상한(맞벌이 2억 원) 초과'); }
      if (!netWorthOk) { reasons.push('순자산 3.45억 원 초과'); }
      if (deposit > c.depositCap[region] + 1e-6) { reasons.push('보증금 상한 초과'); }
      var it = jeonseLoanTier(income, c.incomeTiers);
      var dt = jeonseLoanTier(deposit, c.depositTiers);
      finish('newborn', '신생아 특례 버팀목', reasons.length === 0, reasons,
        c.limit, c.ratio, c.rates[it][dt] - cut);
    })();

    // 6) 시중은행 (HF 일반전세자금보증 가정)
    (function () {
      var b = JEONSE_LOAN.bank;
      var reasons = [];
      if (deposit > b.depositCap[region] + 1e-6) { reasons.push('보증금 상한 초과(수도권 7억·그 외 5억)'); }
      var raw = Math.min(deposit * b.ratio, b.cap);
      var hoLimit = region === 'metro' ? roundWon(raw * b.metroFactor) : roundWon(raw);
      finish('bank', '시중은행 (HF 보증)', reasons.length === 0, reasons, hoLimit, 1, bankRate);
    })();

    // 시중은행 대비 절감액 — 같은 대출액을 시중은행 금리로 빌렸을 때와 비교
    var keys = ['buteumokGeneral', 'buteumokNewlywed', 'buteumokTwoChild', 'youth', 'newborn', 'bank'];
    for (var ki = 0; ki < keys.length; ki++) {
      var p = products[keys[ki]];
      if (p.eligible && p.key !== 'bank' && products.bank.eligible) {
        p.savingVsBank = roundWon(p.loan * bankRate / 100 * termYears) - p.totalInterest;
        p.monthlySavingVsBank = roundWon(p.loan * bankRate / 100 / 12) - p.monthlyInterest;
      } else {
        p.savingVsBank = 0;
        p.monthlySavingVsBank = 0;
      }
    }

    var best = null;
    for (var i = 0; i < keys.length; i++) {
      var q = products[keys[i]];
      if (!q.eligible || q.loan <= 0) { continue; }
      if (best === null || q.ratePct < products[best].ratePct - 1e-9
        || (Math.abs(q.ratePct - products[best].ratePct) <= 1e-9 && q.loan > products[best].loan)) {
        best = q.key;
      }
    }
    var bestP = best ? products[best] : null;

    return {
      valid: valid,
      deposit: roundWon(deposit),
      region: region,
      income: roundWon(income),
      age: age,
      household: household,
      newborn: newborn,
      netWorth: roundWon(netWorth),
      bankRate: bankRate,
      termYears: termYears,
      netWorthOk: netWorthOk,
      products: products,
      best: best,
      bestRate: bestP ? bestP.ratePct : 0,
      bestLoan: bestP ? bestP.loan : 0,
      bestMonthly: bestP ? bestP.monthlyInterest : 0,
      bestTotal: bestP ? bestP.totalInterest : 0,
      bestSelfFunding: bestP ? bestP.selfFunding : roundWon(deposit),
      bestSavingVsBank: bestP ? bestP.savingVsBank : 0,
      bestMonthlySavingVsBank: bestP ? bestP.monthlySavingVsBank : 0
    };
  }

  /* =====================================================================
   * 27. 증여세 면제한도·세율·절세 시뮬레이터 (10년 합산·혼인·출산 공제)
   *    - 상속세 및 증여세법 §53(증여재산공제, 10년 합산): 배우자 6억 /
   *      직계존속 5,000만(미성년 2,000만) / 직계비속 5,000만 / 4촌 이내 혈족·3촌 이내 인척 1,000만
   *    - §53의2(혼인·출산 증여재산공제, 2024.1.1. 이후 증여분): 직계존속으로부터
   *      혼인일 전후 2년 또는 자녀 출생일·입양일부터 2년 이내 증여 → 1억 원
   *      (혼인·출산 합산 평생 1억 원, 기본공제와 별개)
   *    - §55 증여세율 10~50% 누진, §56 비과세(과세표준 50만 원 미만),
   *      §69 신고세액공제 3%(기한 내 신고)
   *    - 세액: 같은 증여자에게서 10년 이내 받은 증여가액 합산 과세(기납부세액 공제는 단순화)
   * ===================================================================== */

  var GIFT_SIM = {
    marriageDeduction: 100000000,
    generalDeduction: {
      spouse: 600000000,
      childAdult: 50000000,
      childMinor: 20000000,
      descendant: 50000000,
      relative: 10000000,
      other: 0
    },
    marriageRelations: { childAdult: true, childMinor: true }
  };

  function giftTaxOnAmount(amount, deduction, filingOnTime) {
    var taxable = Math.max(0, amount - deduction);
    var belowMinimum = taxable > 0 && taxable < GIFT.minimumTaxable;
    var br = giftBracket(taxable);
    var rate = (taxable > 0 && !belowMinimum) ? br.rate : 0;
    var progDed = (taxable > 0 && !belowMinimum) ? br.deduction : 0;
    var computedTax = (taxable <= 0 || belowMinimum) ? 0 : roundWon(Math.max(0, taxable * br.rate - br.deduction));
    var filingCredit = filingOnTime ? roundWon(computedTax * GIFT.filingCreditRate) : 0;
    return {
      taxable: roundWon(taxable),
      appliedRate: rate,
      progressiveDeduction: progDed,
      computedTax: computedTax,
      filingCredit: filingCredit,
      payableTax: computedTax - filingCredit,
      belowMinimum: belowMinimum
    };
  }

  // 10년 간격으로 parts회 나눠 증여할 때 총 납부세액
  // (매 회 기본공제 한도는 10년마다 새로 적용, 혼인·출산 공제는 평생 1억 한도를 회차별로 이월)
  function giftSimSplit(total, parts, generalLimit, marriageRemaining, filingOnTime) {
    var each = total / parts;
    var marLeft = marriageRemaining;
    var sum = 0;
    for (var i = 0; i < parts; i++) {
      var general = Math.min(each, generalLimit);
      var marriage = Math.min(Math.max(0, each - general), marLeft);
      marLeft -= marriage;
      sum += giftTaxOnAmount(each, general + marriage, filingOnTime).payableTax;
    }
    return sum;
  }

  function calcGiftTaxSim(input) {
    input = input || {};
    var relation = GIFT.relations[input.relation] ? input.relation : 'childAdult';
    var rel = GIFT.relations[relation];
    var generalLimit = GIFT_SIM.generalDeduction[relation];
    var gift = nonNeg(input.giftAmount);
    var priorGift = nonNeg(input.priorGift);
    var marriageEligible = !!input.marriageEligible && !!GIFT_SIM.marriageRelations[relation];
    var marriageUsed = Math.min(GIFT_SIM.marriageDeduction, nonNeg(input.marriageUsed));
    var marriageRemaining = marriageEligible ? Math.max(0, GIFT_SIM.marriageDeduction - marriageUsed) : 0;
    var filingOnTime = input.filingOnTime !== false;

    var aggregate = priorGift + gift;
    var generalDeduction = Math.min(aggregate, generalLimit);
    var marriageDeduction = Math.min(Math.max(0, aggregate - generalDeduction), marriageRemaining);
    var totalDeduction = generalDeduction + marriageDeduction;
    var calc = giftTaxOnAmount(aggregate, totalDeduction, filingOnTime);

    // 이번 증여만 단독으로 신고한다고 가정(10년 합산 미반영, 공제 잔액만 적용)
    var singleBase = Math.min(gift, generalLimit);
    var singleMarriage = Math.min(Math.max(0, gift - singleBase), marriageRemaining);
    var single = giftTaxOnAmount(gift, singleBase + singleMarriage, filingOnTime);
    var additionalByAggregation = calc.payableTax - single.payableTax;

    // 혼인·출산 공제를 적용하지 않았을 때
    var marriageOff = giftTaxOnAmount(aggregate, generalDeduction, filingOnTime).payableTax;
    var marriageSaving = marriageOff - calc.payableTax;

    // 이번 증여 후 남은 면제 한도
    var remainingGeneral = Math.max(0, generalLimit - Math.min(aggregate, generalLimit));
    var remainingMarriage = marriageEligible ? Math.max(0, marriageRemaining - marriageDeduction) : 0;

    // 분할 증여 시뮬레이터 (이번 증여가액 기준, 10년 간격)
    var lump = single.payableTax;
    var split2 = giftSimSplit(gift, 2, generalLimit, marriageRemaining, filingOnTime);
    var split3 = giftSimSplit(gift, 3, generalLimit, marriageRemaining, filingOnTime);

    return {
      valid: gift > 0 || priorGift > 0,
      relation: relation,
      relationName: rel.name,
      giftAmount: roundWon(gift),
      priorGift: roundWon(priorGift),
      aggregate: roundWon(aggregate),
      generalLimit: generalLimit,
      generalDeduction: roundWon(generalDeduction),
      marriageEligible: marriageEligible,
      marriageUsed: roundWon(marriageUsed),
      marriageRemaining: roundWon(marriageRemaining),
      marriageDeduction: roundWon(marriageDeduction),
      totalDeduction: roundWon(totalDeduction),
      taxable: calc.taxable,
      belowMinimum: calc.belowMinimum,
      appliedRate: calc.appliedRate,
      progressiveDeduction: calc.progressiveDeduction,
      computedTax: calc.computedTax,
      filingOnTime: filingOnTime,
      filingCredit: calc.filingCredit,
      payableTax: calc.payableTax,
      effectiveRate: aggregate > 0 ? calc.payableTax / aggregate : 0,
      single: single,
      additionalByAggregation: roundWon(additionalByAggregation),
      marriageOff: roundWon(marriageOff),
      marriageSaving: roundWon(marriageSaving),
      remainingGeneral: roundWon(remainingGeneral),
      remainingMarriage: roundWon(remainingMarriage),
      remainingTotal: roundWon(remainingGeneral + remainingMarriage),
      simulator: {
        lump: roundWon(lump),
        split2: roundWon(split2),
        split3: roundWon(split3),
        savingSplit2: roundWon(lump - split2),
        savingSplit3: roundWon(lump - split3)
      }
    };
  }

  /* =====================================================================
   * 28. 간이과세자 vs 일반과세자 부가가치세·세부담 비교 계산기 (2026~2027)
   *    - 간이과세 기준: 직전 연도 공급대가 1억 400만 원 미만
   *      [부가가치세법 §61①, 시행령 §109①] — 부동산임대업·과세유흥장소는 4,800만 원 미만
   *    - 간이과세 납부세액 = 공급대가 × 업종별 부가가치율 × 10% − 공제세액
   *      [부가가치세법 §63②, 시행령 §111②]
   *      · 공제세액 = 세금계산서등 수취분 공급대가 × 0.5% [§63③1]
   *      · 해당 과세기간 공급대가 4,800만 원 미만 → 납부의무 면제 [§69①]
   *    - 업종별 부가가치율(2021.7.1.~): 소매·음식점 15% / 제조·농림어업·소화물운송 20%
   *      / 숙박업 25% / 건설·운수창고·정보통신업 30% / 그 밖의 서비스업 30%
   *      / 금융·보험·전문과학기술·사업시설관리·부동산 관련 서비스·부동산임대업 40%
   *    - 일반과세 납부세액 = 공급대가 × 10/110 − 매입 공급대가 × 10/110 (음수면 환급)
   *    - 7월 예정부과 고지 = 직전 과세기간 납부세액의 50% (50만 원 미만 미징수) [§66①]
   *    - 세금계산서 발급 의무: 직전 연도 공급대가 4,800만 원 이상 간이과세자 [§36①]
   * ===================================================================== */

  var VAT_SELLER = {
    simpleThreshold: 104000000,
    specialThreshold: 48000000,
    exemptionLimit: 48000000,
    receiptLimit: 48000000,
    vatRate: 0.10,
    purchaseCreditRate: 0.005,
    industries: {
      retail: { key: 'retail', name: '소매업·음식점업 등', rate: 0.15,
        desc: '소매업, 재생용 재료 수집·판매업, 음식점업' },
      manufacture: { key: 'manufacture', name: '제조업·농림어업 등', rate: 0.20,
        desc: '제조업, 농업·임업 및 어업, 소화물 전문 운송업' },
      lodging: { key: 'lodging', name: '숙박업', rate: 0.25,
        desc: '숙박업' },
      construction: { key: 'construction', name: '건설·운수창고·정보통신업', rate: 0.30,
        desc: '건설업, 운수 및 창고업, 정보통신업' },
      service: { key: 'service', name: '그 밖의 서비스업', rate: 0.30,
        desc: '그 밖의 서비스업' },
      finance: { key: 'finance', name: '금융·보험·부동산임대업 등', rate: 0.40,
        desc: '금융 및 보험 관련 서비스업, 전문·과학 및 기술서비스업, 사업시설관리·사업지원 및 임대서비스업, 부동산 관련 서비스업, 부동산임대업' }
    },
    industryOrder: ['retail', 'manufacture', 'lodging', 'construction', 'service', 'finance']
  };

  /**
   * calcVatSeller(input)
   * input: {
   *   industry: 'retail' | 'manufacture' | 'lodging' | 'construction' | 'service' | 'finance',
   *   annualSales: 80000000,     // 연간 매출 공급대가(부가세 포함)
   *   annualPurchase: 40000000,  // 연간 매입 공급대가(세금계산서·카드 수취분)
   *   specialIndustry: false     // 부동산임대업·과세유흥장소 여부 (간이 기준 4,800만 원)
   * }
   */
  function calcVatSeller(input) {
    input = input || {};
    var sales = nonNeg(input.annualSales);
    var purchase = nonNeg(input.annualPurchase);
    var industryKey = VAT_SELLER.industries[input.industry] ? input.industry : 'retail';
    var ind = VAT_SELLER.industries[industryKey];
    var special = !!input.specialIndustry;
    var threshold = special ? VAT_SELLER.specialThreshold : VAT_SELLER.simpleThreshold;
    var valid = sales > 0;

    // 간이과세
    var simpleOutput = roundWon(sales * ind.rate * VAT_SELLER.vatRate);
    var simplePurchaseCredit = roundWon(purchase * VAT_SELLER.purchaseCreditRate);
    var simpleBeforeExempt = Math.max(0, simpleOutput - simplePurchaseCredit);
    var exempt = sales < VAT_SELLER.exemptionLimit;
    var simpleTax = exempt ? 0 : simpleBeforeExempt;
    var simpleEligible = sales < threshold;
    var simplePrepaid = (!exempt && simpleTax * 0.5 >= 500000)
      ? Math.floor(simpleTax * 0.5 / 1000) * 1000 : 0;

    // 일반과세
    var generalOutput = roundWon(sales * 10 / 110);
    var generalInput = roundWon(purchase * 10 / 110);
    var generalTax = generalOutput - generalInput;

    var diff = generalTax - simpleTax;
    var winner;
    if (!simpleEligible) { winner = 'general'; }
    else if (diff > 0) { winner = 'simple'; }
    else if (diff < 0) { winner = 'general'; }
    else { winner = 'even'; }

    // 손익분기 매입 비율: (매출 − 매입) ÷ 11 = 매출 × 부가가치율 × 10% − 매입 × 0.5%
    var breakEvenPurchaseRatio = null;
    if (simpleEligible && !exempt) {
      var denom = (1 / 11) - VAT_SELLER.purchaseCreditRate;
      if (denom > 0) {
        breakEvenPurchaseRatio = ((1 / 11) - ind.rate * VAT_SELLER.vatRate) / denom;
        if (breakEvenPurchaseRatio < 0) { breakEvenPurchaseRatio = 0; }
        if (breakEvenPurchaseRatio > 1) { breakEvenPurchaseRatio = null; }
      }
    }
    var breakEvenPurchase = (breakEvenPurchaseRatio === null) ? null : roundWon(sales * breakEvenPurchaseRatio);

    // 매출 규모별 비교 (입력한 매입 비중이 그대로 유지된다고 가정)
    var purchaseRatio = sales > 0 ? purchase / sales : 0;
    var scenarioSales = [30000000, 48000000, 60000000, 80000000, 100000000, 120000000];
    var scenarios = [];
    for (var i = 0; i < scenarioSales.length; i++) {
      var s = scenarioSales[i];
      var p = s * purchaseRatio;
      var sBefore = Math.max(0, roundWon(s * ind.rate * VAT_SELLER.vatRate) - roundWon(p * VAT_SELLER.purchaseCreditRate));
      var sEx = s < VAT_SELLER.exemptionLimit;
      var sTax = sEx ? 0 : sBefore;
      var gTax = roundWon(s * 10 / 110) - roundWon(p * 10 / 110);
      var sEligible = s < threshold;
      var sWinner;
      if (!sEligible) { sWinner = 'general'; }
      else if (gTax > sTax) { sWinner = 'simple'; }
      else if (gTax < sTax) { sWinner = 'general'; }
      else { sWinner = 'even'; }
      scenarios.push({
        sales: s,
        purchase: roundWon(p),
        simpleEligible: sEligible,
        exempt: sEx,
        simpleTax: sTax,
        generalTax: gTax,
        diff: gTax - sTax,
        winner: sWinner
      });
    }

    return {
      valid: valid,
      annualSales: roundWon(sales),
      annualPurchase: roundWon(purchase),
      purchaseRatio: purchaseRatio,
      industry: industryKey,
      industryName: ind.name,
      industryDesc: ind.desc,
      valueAddedRate: ind.rate,
      effectiveSimpleRate: ind.rate * VAT_SELLER.vatRate,
      specialIndustry: special,
      threshold: threshold,
      simpleEligible: simpleEligible,
      exempt: exempt,
      simpleOutputTax: simpleOutput,
      simplePurchaseCredit: simplePurchaseCredit,
      simpleTaxBeforeExempt: simpleBeforeExempt,
      simpleTax: simpleTax,
      simpleEffectiveRate: sales > 0 ? simpleTax / sales : 0,
      simplePrepaid: simplePrepaid,
      receiptRequired: sales >= VAT_SELLER.receiptLimit,
      generalOutputTax: generalOutput,
      generalInputTax: generalInput,
      generalTax: generalTax,
      generalRefund: generalTax < 0 ? -generalTax : 0,
      generalEffectiveRate: sales > 0 ? generalTax / sales : 0,
      diff: diff,
      simpleSaving: diff > 0 ? diff : 0,
      winner: winner,
      breakEvenPurchaseRatio: breakEvenPurchaseRatio,
      breakEvenPurchase: breakEvenPurchase,
      scenarios: scenarios
    };
  }

  /* =====================================================================
   * 29. 시급·일급·주급·월급·연봉 실시간 환산기 (주휴수당 포함/미포함)
   *    - 주휴수당: 주 15시간 이상 근로자 → min(주 소정근로시간, 40) ÷ 40 × 8 × 시급
   *      [근로기준법 §55, 시행령 §30]
   *    - 월 평균 주수 = 365 ÷ 7 ÷ 12 = 4.345238… (365 ÷ 84)
   *    - 월 급여 = (시급 × 주 소정근로시간 + 주휴수당) × 4.345238…
   *      · 주 40시간 → 월 208.57시간(표준 209시간)
   *    - 최저임금: 2026년 10,320원 · 2027년 10,700원
   *      [고용노동부 고시 제2025-47호 · 제2026-60호]
   * ===================================================================== */

  var PAY_CONVERT = {
    years: { '2026': 10320, '2027': 10700 },
    weeksPerMonth: 365 / 84,
    weeklyMinHours: 15,
    weeklyCapHours: 40,
    bases: { hourly: '시급', daily: '일급', weekly: '주급', monthly: '월급', annual: '연봉' }
  };

  /**
   * calcPayConvert(input)
   * input: {
   *   basis: 'hourly' | 'daily' | 'weekly' | 'monthly' | 'annual',
   *   amount: 10320,          // 기준 유형의 금액
   *   hoursPerDay: 8,         // 1일 소정근로시간
   *   daysPerWeek: 5,         // 주 근무일수
   *   includeHoliday: true    // 주휴수당 포함 여부
   * }
   */
  function calcPayConvert(input) {
    input = input || {};
    var basis = PAY_CONVERT.bases[input.basis] ? input.basis : 'hourly';
    var amount = nonNeg(input.amount);
    var hoursPerDay = Math.min(24, nonNeg(input.hoursPerDay));
    var daysPerWeek = Math.min(7, nonNeg(input.daysPerWeek));
    var includeHoliday = input.includeHoliday !== false;
    var valid = amount > 0 && hoursPerDay > 0 && daysPerWeek > 0;

    var weeklyHours = hoursPerDay * daysPerWeek;
    var holidayEligible = includeHoliday && weeklyHours >= PAY_CONVERT.weeklyMinHours;
    var weeklyHolidayHours = holidayEligible
      ? (Math.min(weeklyHours, PAY_CONVERT.weeklyCapHours) / PAY_CONVERT.weeklyCapHours) * 8 : 0;
    var paidWeeklyHours = weeklyHours + weeklyHolidayHours;
    var wpm = PAY_CONVERT.weeksPerMonth;
    var monthlyWorkHours = weeklyHours * wpm;
    var monthlyPaidHours = paidWeeklyHours * wpm;

    var hourly = 0;
    if (valid) {
      if (basis === 'hourly') { hourly = amount; }
      else if (basis === 'daily') { hourly = amount / hoursPerDay; }
      else if (basis === 'weekly') { hourly = amount / paidWeeklyHours; }
      else if (basis === 'monthly') { hourly = amount / monthlyPaidHours; }
      else { hourly = amount / 12 / monthlyPaidHours; }
    }

    var dailyPay = hourly * hoursPerDay;
    var weeklyBasePay = hourly * weeklyHours;
    var weeklyHolidayPay = hourly * weeklyHolidayHours;
    var weeklyTotal = weeklyBasePay + weeklyHolidayPay;
    var monthlyBaseRaw = hourly * monthlyWorkHours;
    var monthlyHolidayRaw = hourly * weeklyHolidayHours * wpm;
    var monthlyTotalRaw = monthlyBaseRaw + monthlyHolidayRaw;
    var annualTotal = monthlyTotalRaw * 12;
    var effectiveHourly = monthlyWorkHours > 0 ? monthlyTotalRaw / monthlyWorkHours : 0;

    var min2026 = PAY_CONVERT.years['2026'];
    var min2027 = PAY_CONVERT.years['2027'];
    var belowMin2026 = valid && hourly < min2026;
    var belowMin2027 = valid && hourly < min2027;

    return {
      valid: valid,
      basis: basis,
      basisName: PAY_CONVERT.bases[basis],
      amount: roundWon(amount),
      hoursPerDay: hoursPerDay,
      daysPerWeek: daysPerWeek,
      weeklyHours: weeklyHours,
      includeHoliday: includeHoliday,
      holidayEligible: holidayEligible,
      weeklyHolidayHours: weeklyHolidayHours,
      paidWeeklyHours: paidWeeklyHours,
      monthlyWorkHours: roundWon(monthlyWorkHours),
      monthlyPaidHours: roundWon(monthlyPaidHours),
      hourly: Math.round(hourly * 100) / 100,
      hourlyRounded: roundWon(hourly),
      dailyPay: roundWon(dailyPay),
      weeklyBasePay: roundWon(weeklyBasePay),
      weeklyHolidayPay: roundWon(weeklyHolidayPay),
      weeklyTotal: roundWon(weeklyTotal),
      monthlyBasePay: roundWon(monthlyBaseRaw),
      monthlyHolidayPay: roundWon(monthlyHolidayRaw),
      monthlyTotal: roundWon(monthlyTotalRaw),
      annualTotal: roundWon(annualTotal),
      effectiveHourly: Math.round(effectiveHourly * 100) / 100,
      minWage2026: min2026,
      minWage2027: min2027,
      belowMin2026: belowMin2026,
      belowMin2027: belowMin2027,
      gap2026: belowMin2026 ? roundWon(min2026 - hourly) : 0,
      gap2027: belowMin2027 ? roundWon(min2027 - hourly) : 0,
      ratio2026: min2026 > 0 ? hourly / min2026 : 0,
      ratio2027: min2027 > 0 ? hourly / min2027 : 0
    };
  }

  /* =====================================================================
   * 30. 배당금 월수령 · 은퇴 FIRE 목표자산 계산기
   *    - 배당소득세 15.4% = 소득세 14% + 지방소득세 1.4% [소득세법 §17, §129]
   *      · 연간 금융소득(이자+배당) 합계 2,000만 원 초과 시 금융소득종합과세 대상
   *    - 목표자산 = 목표 월 배당(세후) × 12 ÷ (배당수익률 × (1 − 15.4%))
   *    - 목표 달성 기간: 매월 적립 + 월 복리(배당 재투자 가정, 월 수익률 = 연 배당수익률 ÷ 12)
   * ===================================================================== */

  var DIVIDEND_FIRE = {
    dividendTax: 0.154,
    comprehensiveThreshold: 20000000,
    maxYears: 60,
    alternateYields: [0.03, 0.035, 0.04, 0.045, 0.05]
  };

  // 매월 적립(기말) + 월 복리로 목표자산에 도달하는 개월 수 (최대 60년, 불가능하면 null)
  function dividendFireMonths(current, monthly, annualYield, target) {
    if (target <= current) { return 0; }
    var mr = annualYield / 12;
    if (monthly <= 0 && mr <= 0) { return null; }
    var bal = current;
    var maxMonths = DIVIDEND_FIRE.maxYears * 12;
    for (var m = 1; m <= maxMonths; m++) {
      bal = bal * (1 + mr) + monthly;
      if (bal >= target) { return m; }
    }
    return null;
  }

  /**
   * calcDividendFire(input)
   * input: {
   *   targetMonthly: 3000000,   // 목표 월 배당금(세후, 원)
   *   currentAssets: 50000000,  // 현재 투자 자산
   *   monthlyInvest: 1000000,   // 월 추가 투자금
   *   dividendYield: 3.5,       // 배당수익률(연 %)
   *   currentAge: 30            // 현재 만 나이
   * }
   */
  function calcDividendFire(input) {
    input = input || {};
    var targetMonthly = nonNeg(input.targetMonthly);
    var current = nonNeg(input.currentAssets);
    var monthly = nonNeg(input.monthlyInvest);
    var y = num(input.dividendYield, 3.5);
    if (y > 1) { y = y / 100; }
    if (y < 0) { y = 0; }
    if (y > 1) { y = 1; }
    var age = Math.floor(nonNeg(input.currentAge));
    var afterTax = 1 - DIVIDEND_FIRE.dividendTax;
    var valid = targetMonthly > 0 && y > 0;

    var targetAnnualAfterTax = targetMonthly * 12;
    var targetAnnualGross = targetAnnualAfterTax / afterTax;
    var targetAnnualTax = targetAnnualGross - targetAnnualAfterTax;
    var targetAssets = y > 0 ? targetAnnualGross / y : 0;

    var currentAnnualGross = current * y;
    var currentAnnualAfterTax = currentAnnualGross * afterTax;
    var currentMonthlyAfterTax = currentAnnualAfterTax / 12;
    var shortfall = Math.max(0, targetAssets - current);
    var progress = targetAssets > 0 ? Math.min(1, current / targetAssets) : 0;

    var months = valid ? dividendFireMonths(current, monthly, y, targetAssets) : null;
    var achieved = months !== null;
    var years = achieved ? Math.floor(months / 12) : null;
    var monthsPart = achieved ? (months % 12) : null;
    var reachedAge = (achieved && age > 0) ? age + Math.floor(months / 12) : null;

    // 연차별 추이 (달성 연도까지, 불가능하면 30년)
    var schedule = [];
    if (valid) {
      var endYear = achieved ? Math.max(1, Math.ceil(months / 12)) : 30;
      var bal = current;
      var mr = y / 12;
      for (var yy = 1; yy <= endYear; yy++) {
        for (var k = 0; k < 12; k++) { bal = bal * (1 + mr) + monthly; }
        var gross = bal * y;
        schedule.push({
          year: yy,
          balance: roundWon(bal),
          annualGross: roundWon(gross),
          annualAfterTax: roundWon(gross * afterTax),
          monthlyAfterTax: roundWon(gross * afterTax / 12)
        });
      }
    }

    // 수익률별 목표자산·달성 기간 비교
    var yieldTable = [];
    var ys = DIVIDEND_FIRE.alternateYields;
    for (var i = 0; i < ys.length; i++) {
      var ay = ys[i];
      var tgt = targetAnnualGross / ay;
      var mm = dividendFireMonths(current, monthly, ay, tgt);
      yieldTable.push({
        yield: ay,
        targetAssets: roundWon(tgt),
        months: mm,
        years: mm === null ? null : Math.floor(mm / 12),
        monthsPart: mm === null ? null : (mm % 12)
      });
    }

    return {
      valid: valid,
      targetMonthly: roundWon(targetMonthly),
      dividendYield: y,
      dividendTax: DIVIDEND_FIRE.dividendTax,
      afterTaxRate: afterTax,
      currentAssets: roundWon(current),
      monthlyInvest: roundWon(monthly),
      currentAge: age,
      targetAnnualAfterTax: roundWon(targetAnnualAfterTax),
      targetAnnualGross: roundWon(targetAnnualGross),
      targetAnnualTax: roundWon(targetAnnualTax),
      targetAssets: roundWon(targetAssets),
      currentAnnualGross: roundWon(currentAnnualGross),
      currentAnnualAfterTax: roundWon(currentAnnualAfterTax),
      currentMonthlyAfterTax: roundWon(currentMonthlyAfterTax),
      shortfall: roundWon(shortfall),
      progress: progress,
      monthsToGoal: months,
      yearsToGoal: years,
      monthsPart: monthsPart,
      reachedAge: reachedAge,
      achieved: achieved,
      comprehensive: targetAnnualGross > DIVIDEND_FIRE.comprehensiveThreshold,
      comprehensiveThreshold: DIVIDEND_FIRE.comprehensiveThreshold,
      schedule: schedule,
      yieldTable: yieldTable
    };
  }


  /* =====================================================================
   * 31. 부동산 중개보수 · 취득세 통합 계산기 (2026~2027 현행)
   *    - 중개보수: 공인중개사법 시행규칙 §20·별표 1 (2026.8.28. 시행)
   *      · 매매·교환: 5천만 미만 0.6%(한도 25만) / ~2억 0.5%(한도 80만) / 2억~9억 0.4%
   *        / 9억~12억 0.5% / 12억~15억 0.6% / 15억 이상 0.7%
   *      · 임대차: 5천만 미만 0.5%(한도 20만) / ~1억 0.4%(한도 30만) / 1억~6억 0.3%
   *        / 6억~12억 0.4% / 12억~15억 0.5% / 15억 이상 0.6%
   *      · 월세 거래금액 = 보증금 + 월차임×100 (합계 5천만 미만이면 월차임×70 + 보증금) [§20⑤1]
   *      · 주택 외(상가·토지 등) 0.9% 이내 협의, 85㎡ 이하 오피스텔 매매 0.5%·임대차 0.4% [§20④]
   *      · 중개보수는 의뢰인 쌍방 각각 부담, 개업공인중개사 일반과세자면 부가세 10% 별도
   *    - 취득세(주택 유상취득): 지방세법 §11①8 — 6억 이하 1% / 6억 초과 9억 이하
   *      (취득가액 × 2/3억 − 3)% (소수점 다섯째 자리 반올림, 넷째 자리까지) / 9억 초과 3%
   *    - 다주택 중과: 지방세법 §13의2 — 조정대상지역 2주택 8%·3주택 이상 12%,
   *      비조정대상지역 3주택 8%·4주택 이상 12%, 법인 12% (일시적 2주택은 1~3%)
   *    - 지방교육세: 지방세법 §151 — 일반세율 구간 취득세액의 10%, 중과 0.4%
   *    - 농어촌특별세: 농특세법 §5 — 85㎡ 초과 주택 0.2%, 8% 중과 0.6%, 12% 중과 1.0%
   *    - 생애최초 감면: 지방세특례제한법 §36의3 — 12억 이하 1주택 취득세 최대 200만 원
   *    - 세목별 세액 10원 미만 절사
   * ===================================================================== */

  var BROKER_TAX = {
    saleTiers: [
      { upTo: 50000000, rate: 0.006, limit: 250000 },
      { upTo: 200000000, rate: 0.005, limit: 800000 },
      { upTo: 900000000, rate: 0.004, limit: null },
      { upTo: 1200000000, rate: 0.005, limit: null },
      { upTo: 1500000000, rate: 0.006, limit: null },
      { upTo: Infinity, rate: 0.007, limit: null }
    ],
    rentTiers: [
      { upTo: 50000000, rate: 0.005, limit: 200000 },
      { upTo: 100000000, rate: 0.004, limit: 300000 },
      { upTo: 600000000, rate: 0.003, limit: null },
      { upTo: 1200000000, rate: 0.004, limit: null },
      { upTo: 1500000000, rate: 0.005, limit: null },
      { upTo: Infinity, rate: 0.006, limit: null }
    ],
    officetelSaleRate: 0.005,
    officetelRentRate: 0.004,
    otherRate: 0.009,
    vatRate: 0.10,
    lowRentThreshold: 50000000,
    priceLow: 600000000,
    priceHigh: 900000000,
    eduRateSurcharge: 0.004,
    eduRateStandard: 0.10,
    ruralRateStandard: 0.002,
    ruralRate8: 0.006,
    ruralRate12: 0.010,
    firstTimeCap: 2000000,
    firstTimePriceCap: 1200000000,
    priceTablePrices: [300000000, 500000000, 600000000, 700000000, 800000000, 900000000, 1000000000, 1200000000, 1500000000]
  };

  function btTier(tiers, amount) {
    for (var i = 0; i < tiers.length; i++) {
      if (amount < tiers[i].upTo) { return tiers[i]; }
    }
    return tiers[tiers.length - 1];
  }

  // 6억 초과 9억 이하 구간 세율(%) = 취득가액(억) ÷ 3 × 2 − 3, 소수점 넷째 자리까지
  function btStandardRatePct(price) {
    if (price <= BROKER_TAX.priceLow) { return 1; }
    if (price > BROKER_TAX.priceHigh) { return 3; }
    var pct = (price / 1e8) / 3 * 2 - 3;
    return Math.round(pct * 10000) / 10000;
  }

  function btAcqCalc(price, households, adjusted, areaOver85, temporary2, corporate, firstTime) {
    var out = {
      ratePct: 0, rate: 0, surcharge: false, standardPct: 1,
      acqTax: 0, discount: 0, acqTaxAfter: 0, eduTax: 0, ruralTax: 0, total: 0, totalRate: 0,
      temporaryApplied: false, firstTimeEligible: false
    };
    if (price <= 0) { return out; }
    var stdPct = btStandardRatePct(price);
    out.standardPct = stdPct;
    var ratePct;
    if (corporate) {
      ratePct = 12;
    } else if (temporary2 && households === 2) {
      ratePct = stdPct;
      out.temporaryApplied = true;
    } else if (adjusted) {
      ratePct = households >= 3 ? 12 : (households === 2 ? 8 : stdPct);
    } else {
      ratePct = households >= 4 ? 12 : (households === 3 ? 8 : stdPct);
    }
    var surcharge = ratePct >= 8;
    var rate = ratePct / 100;
    var acqTax = floor10(price * rate);
    var discount = 0;
    var firstTimeEligible = false;
    if (firstTime && !corporate && !surcharge && households === 1 && price <= BROKER_TAX.firstTimePriceCap) {
      firstTimeEligible = true;
      discount = Math.min(acqTax, BROKER_TAX.firstTimeCap);
    }
    var acqTaxAfter = acqTax - discount;
    var eduTax = surcharge ? floor10(price * BROKER_TAX.eduRateSurcharge) : floor10(acqTaxAfter * BROKER_TAX.eduRateStandard);
    var ruralTax = 0;
    if (areaOver85) {
      if (ratePct >= 12) { ruralTax = floor10(price * BROKER_TAX.ruralRate12); }
      else if (ratePct >= 8) { ruralTax = floor10(price * BROKER_TAX.ruralRate8); }
      else { ruralTax = floor10(price * BROKER_TAX.ruralRateStandard); }
    }
    var total = acqTaxAfter + eduTax + ruralTax;
    out.ratePct = ratePct;
    out.rate = rate;
    out.surcharge = surcharge;
    out.acqTax = acqTax;
    out.discount = discount;
    out.acqTaxAfter = acqTaxAfter;
    out.eduTax = eduTax;
    out.ruralTax = ruralTax;
    out.total = total;
    out.totalRate = total / price;
    out.firstTimeEligible = firstTimeEligible;
    return out;
  }

  /**
   * calcBrokerTax(input)
   * input: {
   *   dealType: 'sale' | 'jeonse' | 'monthly',
   *   propertyType: 'house' | 'officetel' | 'other',
   *   price: 매매가격(매매) 또는 보증금(임대차),
   *   monthlyRent: 월세 (dealType === 'monthly'),
   *   households: 취득 후 세대 주택 수 (1~4, 4 = 4채 이상),
   *   adjusted: 조정대상지역 여부,
   *   areaOver85: 전용면적 85㎡ 초과 여부,
   *   temporary2: 일시적 2주택 여부,
   *   corporate: 법인 여부,
   *   firstTime: 생애최초 취득 여부
   * }
   */
  function calcBrokerTax(input) {
    input = input || {};
    var dealType = (input.dealType === 'jeonse' || input.dealType === 'monthly') ? input.dealType : 'sale';
    var propertyType = (input.propertyType === 'officetel' || input.propertyType === 'other') ? input.propertyType : 'house';
    var price = nonNeg(input.price);
    var monthlyRent = nonNeg(input.monthlyRent);

    var dealAmount = price;
    var rentRule = 'sale';
    if (dealType === 'jeonse') {
      rentRule = 'jeonse';
    } else if (dealType === 'monthly') {
      var by100 = price + monthlyRent * 100;
      if (by100 < BROKER_TAX.lowRentThreshold) {
        dealAmount = price + monthlyRent * 70;
        rentRule = 'x70';
      } else {
        dealAmount = by100;
        rentRule = 'x100';
      }
    }
    var valid = (dealType === 'monthly') ? (price > 0 || monthlyRent > 0) : price > 0;

    var rate, limit;
    if (propertyType === 'house') {
      var tier = btTier(dealType === 'sale' ? BROKER_TAX.saleTiers : BROKER_TAX.rentTiers, dealAmount);
      rate = tier.rate;
      limit = tier.limit;
    } else if (propertyType === 'officetel') {
      rate = dealType === 'sale' ? BROKER_TAX.officetelSaleRate : BROKER_TAX.officetelRentRate;
      limit = null;
    } else {
      rate = BROKER_TAX.otherRate;
      limit = null;
    }
    var feeRaw = Math.round(dealAmount * rate);
    var feeCap = (limit !== null && feeRaw > limit) ? limit : feeRaw;
    var feeVat = Math.round(feeCap * BROKER_TAX.vatRate);
    var feeTotal = feeCap + feeVat;

    var households = Math.round(num(input.households, 1));
    if (households < 1) { households = 1; }
    if (households > 4) { households = 4; }
    var adjusted = !!input.adjusted;
    var areaOver85 = !!input.areaOver85;
    var temporary2 = !!input.temporary2;
    var corporate = !!input.corporate;
    var firstTime = !!input.firstTime;

    // 취득세는 주택 유상취득만 계산(주택 외 오피스텔·상가·토지는 별도 세율이라 제외)
    var acqApplicable = dealType === 'sale' && propertyType === 'house';
    var acq = acqApplicable
      ? btAcqCalc(price, households, adjusted, areaOver85, temporary2, corporate, firstTime)
      : btAcqCalc(0, 1, false, false, false, false, false);

    var buyerTotal = acq.total + feeTotal;

    var priceTable = [];
    for (var i = 0; i < BROKER_TAX.priceTablePrices.length; i++) {
      var p = BROKER_TAX.priceTablePrices[i];
      var under = btAcqCalc(p, 1, false, false, false, false, false);
      var over = btAcqCalc(p, 1, false, true, false, false, false);
      priceTable.push({
        price: p,
        ratePct: under.ratePct,
        acqTax: under.acqTax,
        eduTax: under.eduTax,
        ruralTaxUnder: 0,
        totalUnder: under.total,
        totalOver: over.total
      });
    }

    return {
      valid: valid,
      dealType: dealType,
      propertyType: propertyType,
      price: roundWon(price),
      monthlyRent: roundWon(monthlyRent),
      dealAmount: roundWon(dealAmount),
      rentRule: rentRule,
      feeRate: rate,
      feeLimit: limit,
      feeRaw: feeRaw,
      feeCap: feeCap,
      feeVat: feeVat,
      feeTotal: feeTotal,
      feeBothTotal: feeTotal * 2,
      acqApplicable: acqApplicable,
      households: households,
      adjusted: adjusted,
      areaOver85: areaOver85,
      temporary2: temporary2,
      corporate: corporate,
      firstTime: firstTime,
      standardRatePct: acq.standardPct,
      acqRatePct: acq.ratePct,
      acqRate: acq.rate,
      surcharge: acq.surcharge,
      temporaryApplied: acq.temporaryApplied,
      acqTax: acq.acqTax,
      firstTimeEligible: acq.firstTimeEligible,
      firstTimeDiscount: acq.discount,
      acqTaxAfter: acq.acqTaxAfter,
      eduTax: acq.eduTax,
      ruralTax: acq.ruralTax,
      acqTotal: acq.total,
      acqTotalRate: acq.totalRate,
      buyerTotal: buyerTotal,
      priceTable: priceTable
    };
  }

  /* =====================================================================
   * 32. 근로장려금 · 자녀장려금 모의계산기 (2025년 귀속 · 2026년 신청 기준)
   *    - 근로장려금: 조세특례제한법 §100조의3·§100조의5, 시행령 별표 11(2025.2.28. 개정)
   *      · 소득요건(부부합산 총소득): 단독 2,200만 미만 / 홑벌이 3,200만 미만 / 맞벌이 4,400만 미만
   *      · 최대지급액: 단독 165만 / 홑벌이 285만 / 맞벌이 330만
   *      · 재산요건: 가구원 합산 2.4억 미만(부채 차감 안 함), 1.7억 이상~2.4억 미만은 50% 지급
   *      · 산정표 447구간(별표 11 원문 그대로 내장), 산정액 15,000원 미만은 지급 없음
   *      · 점증구간(단독 400만·홑벌이 700만·맞벌이 800만 미만) 1.5만~10만 원 → 10만 원
   *      · 점감구간(단독 900만~2,200만·홑벌이 1,400만~3,200만·맞벌이 1,700만~4,400만) 1.5만~3만 원 → 3만 원
   *    - 자녀장려금: §100조의28·§100조의29
   *      · 부양자녀(18세 미만) 있는 홑벌이·맞벌이, 총소득 7,000만 미만, 재산 2.4억 미만
   *      · 1인당 100만 원(홑벌이 총급여 2,100만·맞벌이 2,500만 미만)에서 점감, 최소 50.6만 원
   *    - 기한 후 신청(6/2~12/1)은 산정액의 95% 지급
   * ===================================================================== */

  var WORK_CREDIT = {
    incomeLimit: { single: 22000000, singleEarner: 32000000, dual: 44000000 },
    maxAmount: { single: 1650000, singleEarner: 2850000, dual: 3300000 },
    propertyLimit: 240000000,
    propertyReduceLimit: 170000000,
    reduceRate: 0.5,
    lateRate: 0.95,
    minPay: 15000,
    minPayInc: 100000,
    minPayDec: 30000,
    ctcIncomeLimit: 70000000,
    ctcMaxPerChild: 1000000,
    ctcMinPerChild: 506000,
    ctcFlatSingleEarner: 21000000,
    ctcFlatDual: 25000000,
    phases: {
      single: { incTo: 4000000, flatTo: 9000000, end: 22000000 },
      singleEarner: { incTo: 7000000, flatTo: 14000000, end: 32000000 },
      dual: { incTo: 8000000, flatTo: 17000000, end: 44000000 }
    },
    tableIncomes: [5000000, 10000000, 15000000, 20000000, 25000000, 30000000, 35000000, 40000000],
    rowsRaw: "40000,70000,29000,29000,-1;70000,100000,42000,42000,-1;100000,200000,83000,83000,-1;200000,300000,124000,124000,-1;300000,400000,165000,165000,-1;400000,500000,207000,207000,-1;500000,600000,248000,248000,-1;600000,700000,289000,289000,-1;700000,800000,330000,330000,-1;800000,900000,372000,372000,-1;900000,1000000,413000,413000,-1;1000000,1100000,454000,454000,-1;1100000,1200000,495000,495000,-1;1200000,1300000,537000,537000,-1;1300000,1400000,578000,578000,-1;1400000,1500000,619000,619000,-1;1500000,1600000,660000,660000,-1;1600000,1700000,702000,702000,-1;1700000,1800000,743000,743000,-1;1800000,1900000,784000,784000,-1;1900000,2000000,825000,825000,-1;2000000,2100000,867000,867000,-1;2100000,2200000,908000,908000,-1;2200000,2300000,949000,949000,-1;2300000,2400000,990000,990000,-1;2400000,2500000,1032000,1032000,-1;2500000,2600000,1073000,1073000,-1;2600000,2700000,1114000,1114000,-1;2700000,2800000,1155000,1155000,-1;2800000,2900000,1197000,1197000,-1;2900000,3000000,1238000,1238000,-1;3000000,3100000,1279000,1279000,-1;3100000,3200000,1320000,1320000,-1;3200000,3300000,1362000,1362000,-1;3300000,3400000,1403000,1403000,-1;3400000,3500000,1444000,1444000,-1;3500000,3600000,1485000,1485000,-1;3600000,3700000,1527000,1527000,-1;3700000,3800000,1568000,1568000,-1;3800000,3900000,1609000,1609000,-1;3900000,4000000,1650000,1650000,-1;4000000,4100000,1650000,1670000,-1;4100000,4200000,1650000,1710000,-1;4200000,4300000,1650000,1751000,-1;4300000,4400000,1650000,1792000,-1;4400000,4500000,1650000,1833000,-1;4500000,4600000,1650000,1873000,-1;4600000,4700000,1650000,1914000,-1;4700000,4800000,1650000,1955000,-1;4800000,4900000,1650000,1995000,-1;4900000,5000000,1650000,2036000,-1;5000000,5100000,1650000,2077000,-1;5100000,5200000,1650000,2118000,-1;5200000,5300000,1650000,2158000,-1;5300000,5400000,1650000,2199000,-1;5400000,5500000,1650000,2240000,-1;5500000,5600000,1650000,2280000,-1;5600000,5700000,1650000,2321000,-1;5700000,5800000,1650000,2362000,-1;5800000,5900000,1650000,2403000,-1;5900000,6000000,1650000,2443000,-1;6000000,6100000,1650000,2484000,2517000;6100000,6200000,1650000,2525000,2558000;6200000,6300000,1650000,2565000,2599000;6300000,6400000,1650000,2606000,2640000;6400000,6500000,1650000,2647000,2682000;6500000,6600000,1650000,2688000,2723000;6600000,6700000,1650000,2728000,2764000;6700000,6800000,1650000,2769000,2805000;6800000,6900000,1650000,2810000,2847000;6900000,7000000,1650000,2850000,2888000;7000000,7100000,1650000,2850000,2929000;7100000,7200000,1650000,2850000,2970000;7200000,7300000,1650000,2850000,3012000;7300000,7400000,1650000,2850000,3053000;7400000,7500000,1650000,2850000,3094000;7500000,7600000,1650000,2850000,3135000;7600000,7700000,1650000,2850000,3177000;7700000,7800000,1650000,2850000,3218000;7800000,7900000,1650000,2850000,3259000;7900000,8000000,1650000,2850000,3300000;8000000,8100000,1650000,2850000,3300000;8100000,8200000,1650000,2850000,3300000;8200000,8300000,1650000,2850000,3300000;8300000,8400000,1650000,2850000,3300000;8400000,8500000,1650000,2850000,3300000;8500000,8600000,1650000,2850000,3300000;8600000,8700000,1650000,2850000,3300000;8700000,8800000,1650000,2850000,3300000;8800000,8900000,1650000,2850000,3300000;8900000,9000000,1650000,2850000,3300000;9000000,9100000,1650000,2850000,3300000;9100000,9200000,1638000,2850000,3300000;9200000,9300000,1625000,2850000,3300000;9300000,9400000,1612000,2850000,3300000;9400000,9500000,1600000,2850000,3300000;9500000,9600000,1587000,2850000,3300000;9600000,9700000,1574000,2850000,3300000;9700000,9800000,1562000,2850000,3300000;9800000,9900000,1549000,2850000,3300000;9900000,10000000,1536000,2850000,3300000;10000000,10100000,1524000,2850000,3300000;10100000,10200000,1511000,2850000,3300000;10200000,10300000,1498000,2850000,3300000;10300000,10400000,1485000,2850000,3300000;10400000,10500000,1473000,2850000,3300000;10500000,10600000,1460000,2850000,3300000;10600000,10700000,1447000,2850000,3300000;10700000,10800000,1435000,2850000,3300000;10800000,10900000,1422000,2850000,3300000;10900000,11000000,1409000,2850000,3300000;11000000,11100000,1397000,2850000,3300000;11100000,11200000,1384000,2850000,3300000;11200000,11300000,1371000,2850000,3300000;11300000,11400000,1359000,2850000,3300000;11400000,11500000,1346000,2850000,3300000;11500000,11600000,1333000,2850000,3300000;11600000,11700000,1320000,2850000,3300000;11700000,11800000,1308000,2850000,3300000;11800000,11900000,1295000,2850000,3300000;11900000,12000000,1282000,2850000,3300000;12000000,12100000,1270000,2850000,3300000;12100000,12200000,1257000,2850000,3300000;12200000,12300000,1244000,2850000,3300000;12300000,12400000,1232000,2850000,3300000;12400000,12500000,1219000,2850000,3300000;12500000,12600000,1206000,2850000,3300000;12600000,12700000,1194000,2850000,3300000;12700000,12800000,1181000,2850000,3300000;12800000,12900000,1168000,2850000,3300000;12900000,13000000,1155000,2850000,3300000;13000000,13100000,1143000,2850000,3300000;13100000,13200000,1130000,2850000,3300000;13200000,13300000,1117000,2850000,3300000;13300000,13400000,1105000,2850000,3300000;13400000,13500000,1092000,2850000,3300000;13500000,13600000,1079000,2850000,3300000;13600000,13700000,1067000,2850000,3300000;13700000,13800000,1054000,2850000,3300000;13800000,13900000,1041000,2850000,3300000;13900000,14000000,1029000,2850000,3300000;14000000,14100000,1016000,2850000,3300000;14100000,14200000,1003000,2835000,3300000;14200000,14300000,990000,2819000,3300000;14300000,14400000,978000,2803000,3300000;14400000,14500000,965000,2787000,3300000;14500000,14600000,952000,2771000,3300000;14600000,14700000,940000,2755000,3300000;14700000,14800000,927000,2740000,3300000;14800000,14900000,914000,2724000,3300000;14900000,15000000,902000,2708000,3300000;15000000,15100000,889000,2692000,3300000;15100000,15200000,876000,2676000,3300000;15200000,15300000,864000,2660000,3300000;15300000,15400000,851000,2645000,3300000;15400000,15500000,838000,2629000,3300000;15500000,15600000,825000,2613000,3300000;15600000,15700000,813000,2597000,3300000;15700000,15800000,800000,2581000,3300000;15800000,15900000,787000,2565000,3300000;15900000,16000000,775000,2550000,3300000;16000000,16100000,762000,2534000,3300000;16100000,16200000,749000,2518000,3300000;16200000,16300000,737000,2502000,3300000;16300000,16400000,724000,2486000,3300000;16400000,16500000,711000,2470000,3300000;16500000,16600000,699000,2455000,3300000;16600000,16700000,686000,2439000,3300000;16700000,16800000,673000,2423000,3300000;16800000,16900000,660000,2407000,3300000;16900000,17000000,648000,2391000,3300000;17000000,17100000,635000,2375000,3300000;17100000,17200000,622000,2360000,3288000;17200000,17300000,610000,2344000,3276000;17300000,17400000,597000,2328000,3264000;17400000,17500000,584000,2312000,3252000;17500000,17600000,572000,2296000,3239000;17600000,17700000,559000,2280000,3227000;17700000,17800000,546000,2265000,3215000;17800000,17900000,534000,2249000,3203000;17900000,18000000,521000,2233000,3190000;18000000,18100000,508000,2217000,3178000;18100000,18200000,495000,2201000,3166000;18200000,18300000,483000,2185000,3154000;18300000,18400000,470000,2170000,3142000;18400000,18500000,457000,2154000,3129000;18500000,18600000,445000,2138000,3117000;18600000,18700000,432000,2122000,3105000;18700000,18800000,419000,2106000,3093000;18800000,18900000,407000,2090000,3080000;18900000,19000000,394000,2075000,3068000;19000000,19100000,381000,2059000,3056000;19100000,19200000,369000,2043000,3044000;19200000,19300000,356000,2027000,3032000;19300000,19400000,343000,2011000,3019000;19400000,19500000,330000,1995000,3007000;19500000,19600000,318000,1980000,2995000;19600000,19700000,305000,1964000,2983000;19700000,19800000,292000,1948000,2970000;19800000,19900000,280000,1932000,2958000;19900000,20000000,267000,1916000,2946000;20000000,20100000,254000,1900000,2934000;20100000,20200000,242000,1885000,2922000;20200000,20300000,229000,1869000,2909000;20300000,20400000,216000,1853000,2897000;20400000,20500000,204000,1837000,2885000;20500000,20600000,191000,1821000,2873000;20600000,20700000,178000,1805000,2860000;20700000,20800000,165000,1790000,2848000;20800000,20900000,153000,1774000,2836000;20900000,21000000,140000,1758000,2824000;21000000,21100000,127000,1742000,2812000;21100000,21200000,115000,1726000,2799000;21200000,21300000,102000,1710000,2787000;21300000,21400000,89000,1695000,2775000;21400000,21500000,77000,1679000,2763000;21500000,21600000,64000,1663000,2750000;21600000,21700000,51000,1647000,2738000;21700000,21770000,39000,1631000,2726000;21770000,21800000,30000,1631000,2717000;21800000,21881900,26000,1615000,2714000;21881900,21900000,-1,1615000,2704000;21900000,22000000,-1,1600000,2702000;22000000,22100000,-1,1584000,2689000;22100000,22200000,-1,1568000,2677000;22200000,22300000,-1,1552000,2665000;22300000,22400000,-1,1536000,2653000;22400000,22500000,-1,1520000,2640000;22500000,22600000,-1,1505000,2628000;22600000,22700000,-1,1489000,2616000;22700000,22800000,-1,1473000,2604000;22800000,22900000,-1,1457000,2592000;22900000,23000000,-1,1441000,2579000;23000000,23100000,-1,1425000,2567000;23100000,23200000,-1,1410000,2555000;23200000,23300000,-1,1394000,2543000;23300000,23400000,-1,1378000,2530000;23400000,23500000,-1,1362000,2518000;23500000,23600000,-1,1346000,2506000;23600000,23700000,-1,1330000,2494000;23700000,23800000,-1,1315000,2482000;23800000,23900000,-1,1299000,2469000;23900000,24000000,-1,1283000,2457000;24000000,24100000,-1,1267000,2445000;24100000,24200000,-1,1251000,2433000;24200000,24300000,-1,1235000,2420000;24300000,24400000,-1,1220000,2408000;24400000,24500000,-1,1204000,2396000;24500000,24600000,-1,1188000,2384000;24600000,24700000,-1,1172000,2372000;24700000,24800000,-1,1156000,2359000;24800000,24900000,-1,1140000,2347000;24900000,25000000,-1,1125000,2335000;25000000,25100000,-1,1109000,2323000;25100000,25200000,-1,1093000,2310000;25200000,25300000,-1,1077000,2298000;25300000,25400000,-1,1061000,2286000;25400000,25500000,-1,1045000,2274000;25500000,25600000,-1,1030000,2262000;25600000,25700000,-1,1014000,2249000;25700000,25800000,-1,998000,2237000;25800000,25900000,-1,982000,2225000;25900000,26000000,-1,966000,2213000;26000000,26100000,-1,950000,2200000;26100000,26200000,-1,935000,2188000;26200000,26300000,-1,919000,2176000;26300000,26400000,-1,903000,2164000;26400000,26500000,-1,887000,2152000;26500000,26600000,-1,871000,2139000;26600000,26700000,-1,855000,2127000;26700000,26800000,-1,840000,2115000;26800000,26900000,-1,824000,2103000;26900000,27000000,-1,808000,2090000;27000000,27100000,-1,792000,2078000;27100000,27200000,-1,776000,2066000;27200000,27300000,-1,760000,2054000;27300000,27400000,-1,745000,2042000;27400000,27500000,-1,729000,2029000;27500000,27600000,-1,713000,2017000;27600000,27700000,-1,697000,2005000;27700000,27800000,-1,681000,1993000;27800000,27900000,-1,665000,1980000;27900000,28000000,-1,650000,1968000;28000000,28100000,-1,634000,1956000;28100000,28200000,-1,618000,1944000;28200000,28300000,-1,602000,1932000;28300000,28400000,-1,586000,1919000;28400000,28500000,-1,570000,1907000;28500000,28600000,-1,555000,1895000;28600000,28700000,-1,539000,1883000;28700000,28800000,-1,523000,1870000;28800000,28900000,-1,507000,1858000;28900000,29000000,-1,491000,1846000;29000000,29100000,-1,475000,1834000;29100000,29200000,-1,460000,1822000;29200000,29300000,-1,444000,1809000;29300000,29400000,-1,428000,1797000;29400000,29500000,-1,412000,1785000;29500000,29600000,-1,396000,1773000;29600000,29700000,-1,380000,1760000;29700000,29800000,-1,365000,1748000;29800000,29900000,-1,349000,1736000;29900000,30000000,-1,333000,1724000;30000000,30100000,-1,317000,1712000;30100000,30200000,-1,301000,1699000;30200000,30300000,-1,285000,1687000;30300000,30400000,-1,270000,1675000;30400000,30500000,-1,254000,1663000;30500000,30600000,-1,238000,1650000;30600000,30700000,-1,222000,1638000;30700000,30800000,-1,206000,1626000;30800000,30900000,-1,190000,1614000;30900000,31000000,-1,175000,1602000;31000000,31100000,-1,159000,1589000;31100000,31200000,-1,143000,1577000;31200000,31300000,-1,127000,1565000;31300000,31400000,-1,111000,1553000;31400000,31500000,-1,95000,1540000;31500000,31600000,-1,80000,1528000;31600000,31700000,-1,64000,1516000;31700000,31800000,-1,48000,1504000;31800000,31810600,-1,32000,1492000;31810600,31900000,-1,30000,1490000;31900000,31905300,-1,16000,1479000;31905300,32000000,-1,-1,1479000;32000000,32100000,-1,-1,1467000;32100000,32200000,-1,-1,1455000;32200000,32300000,-1,-1,1443000;32300000,32400000,-1,-1,1430000;32400000,32500000,-1,-1,1418000;32500000,32600000,-1,-1,1406000;32600000,32700000,-1,-1,1394000;32700000,32800000,-1,-1,1382000;32800000,32900000,-1,-1,1369000;32900000,33000000,-1,-1,1357000;33000000,33100000,-1,-1,1345000;33100000,33200000,-1,-1,1333000;33200000,33300000,-1,-1,1320000;33300000,33400000,-1,-1,1308000;33400000,33500000,-1,-1,1296000;33500000,33600000,-1,-1,1284000;33600000,33700000,-1,-1,1272000;33700000,33800000,-1,-1,1259000;33800000,33900000,-1,-1,1247000;33900000,34000000,-1,-1,1235000;34000000,34100000,-1,-1,1223000;34100000,34200000,-1,-1,1210000;34200000,34300000,-1,-1,1198000;34300000,34400000,-1,-1,1186000;34400000,34500000,-1,-1,1174000;34500000,34600000,-1,-1,1162000;34600000,34700000,-1,-1,1149000;34700000,34800000,-1,-1,1137000;34800000,34900000,-1,-1,1125000;34900000,35000000,-1,-1,1113000;35000000,35100000,-1,-1,1100000;35100000,35200000,-1,-1,1088000;35200000,35300000,-1,-1,1076000;35300000,35400000,-1,-1,1064000;35400000,35500000,-1,-1,1052000;35500000,35600000,-1,-1,1039000;35600000,35700000,-1,-1,1027000;35700000,35800000,-1,-1,1015000;35800000,35900000,-1,-1,1003000;35900000,36000000,-1,-1,990000;36000000,36100000,-1,-1,978000;36100000,36200000,-1,-1,966000;36200000,36300000,-1,-1,954000;36300000,36400000,-1,-1,942000;36400000,36500000,-1,-1,929000;36500000,36600000,-1,-1,917000;36600000,36700000,-1,-1,905000;36700000,36800000,-1,-1,893000;36800000,36900000,-1,-1,880000;36900000,37000000,-1,-1,868000;37000000,37100000,-1,-1,856000;37100000,37200000,-1,-1,844000;37200000,37300000,-1,-1,832000;37300000,37400000,-1,-1,819000;37400000,37500000,-1,-1,807000;37500000,37600000,-1,-1,795000;37600000,37700000,-1,-1,783000;37700000,37800000,-1,-1,770000;37800000,37900000,-1,-1,758000;37900000,38000000,-1,-1,746000;38000000,38100000,-1,-1,734000;38100000,38200000,-1,-1,722000;38200000,38300000,-1,-1,709000;38300000,38400000,-1,-1,697000;38400000,38500000,-1,-1,685000;38500000,38600000,-1,-1,673000;38600000,38700000,-1,-1,660000;38700000,38800000,-1,-1,648000;38800000,38900000,-1,-1,636000;38900000,39000000,-1,-1,624000;39000000,39100000,-1,-1,612000;39100000,39200000,-1,-1,599000;39200000,39300000,-1,-1,587000;39300000,39400000,-1,-1,575000;39400000,39500000,-1,-1,563000;39500000,39600000,-1,-1,550000;39600000,39700000,-1,-1,538000;39700000,39800000,-1,-1,526000;39800000,39900000,-1,-1,514000;39900000,40000000,-1,-1,502000;40000000,40100000,-1,-1,489000;40100000,40200000,-1,-1,477000;40200000,40300000,-1,-1,465000;40300000,40400000,-1,-1,453000;40400000,40500000,-1,-1,440000;40500000,40600000,-1,-1,428000;40600000,40700000,-1,-1,416000;40700000,40800000,-1,-1,404000;40800000,40900000,-1,-1,392000;40900000,41000000,-1,-1,379000;41000000,41100000,-1,-1,367000;41100000,41200000,-1,-1,355000;41200000,41300000,-1,-1,343000;41300000,41400000,-1,-1,330000;41400000,41500000,-1,-1,318000;41500000,41600000,-1,-1,306000;41600000,41700000,-1,-1,294000;41700000,41800000,-1,-1,282000;41800000,41900000,-1,-1,269000;41900000,42000000,-1,-1,257000;42000000,42100000,-1,-1,245000;42100000,42200000,-1,-1,233000;42200000,42300000,-1,-1,220000;42300000,42400000,-1,-1,208000;42400000,42500000,-1,-1,196000;42500000,42600000,-1,-1,184000;42600000,42700000,-1,-1,172000;42700000,42800000,-1,-1,159000;42800000,42900000,-1,-1,147000;42900000,43000000,-1,-1,135000;43000000,43100000,-1,-1,123000;43100000,43200000,-1,-1,110000;43200000,43300000,-1,-1,98000;43300000,43400000,-1,-1,86000;43400000,43500000,-1,-1,74000;43500000,43600000,-1,-1,62000;43600000,43700000,-1,-1,49000;43700000,43754600,-1,-1,37000;43754600,43800000,-1,-1,30000;43800000,43877300,-1,-1,25000;43877300,43900000,-1,-1,-1;43900000,44000000,-1,-1,-1"
  };

  var _wcRows = null;
  function wcRows() {
    if (_wcRows) { return _wcRows; }
    var parts = WORK_CREDIT.rowsRaw.split(';');
    var rows = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].split(',');
      rows.push([parseInt(p[0], 10), parseInt(p[1], 10), parseInt(p[2], 10), parseInt(p[3], 10), parseInt(p[4], 10)]);
    }
    _wcRows = rows;
    return rows;
  }

  function wcHouseholdKey(h) {
    if (h === 'singleEarner' || h === 'dual') { return h; }
    return 'single';
  }
  function wcHouseholdName(h) {
    if (h === 'singleEarner') { return '홑벌이가구'; }
    if (h === 'dual') { return '맞벌이가구'; }
    return '단독가구';
  }
  function wcColIndex(h) {
    return h === 'single' ? 2 : (h === 'singleEarner' ? 3 : 4);
  }
  function wcPhaseOf(h, income) {
    var p = WORK_CREDIT.phases[h];
    if (income < p.incTo) { return 'inc'; }
    if (income < p.flatTo) { return 'flat'; }
    if (income < p.end) { return 'dec'; }
    return 'end';
  }

  function wcEitcCalc(household, income, property, late) {
    var out = { eligible: false, tableAmount: 0, phase: 'none', minAdjusted: 0, beforeReduce: 0, afterReduce: 0, final: 0, reason: '' };
    if (property >= WORK_CREDIT.propertyLimit) { out.reason = 'overProperty'; return out; }
    var limit = WORK_CREDIT.incomeLimit[household];
    if (income <= 0) { out.reason = 'noIncome'; return out; }
    if (income >= limit) { out.reason = 'overIncome'; return out; }
    out.phase = wcPhaseOf(household, income);
    var col = wcColIndex(household);
    var rows = wcRows();
    var amount = -1;
    for (var i = 0; i < rows.length; i++) {
      if (income >= rows[i][0] && income < rows[i][1]) { amount = rows[i][col]; break; }
    }
    if (amount < 0) { out.reason = 'notApplicable'; return out; }
    if (amount < WORK_CREDIT.minPay) { out.reason = 'belowMinimum'; return out; }
    out.tableAmount = amount;
    var adj = amount;
    if (out.phase === 'inc' && adj < WORK_CREDIT.minPayInc) { adj = WORK_CREDIT.minPayInc; }
    if (out.phase === 'dec' && adj < WORK_CREDIT.minPayDec) { adj = WORK_CREDIT.minPayDec; }
    out.minAdjusted = adj;
    out.beforeReduce = adj;
    out.afterReduce = property >= WORK_CREDIT.propertyReduceLimit ? Math.floor(adj * WORK_CREDIT.reduceRate) : adj;
    out.final = late ? Math.floor(out.afterReduce * WORK_CREDIT.lateRate) : out.afterReduce;
    out.eligible = out.final > 0;
    if (!out.eligible) { out.reason = 'belowMinimum'; }
    return out;
  }

  function wcCtcCalc(household, income, property, children, late) {
    var out = { eligible: false, perChild: 0, beforeReduce: 0, afterReduce: 0, final: 0, reason: '' };
    if (household === 'single') { out.reason = 'single'; return out; }
    if (children <= 0) { out.reason = 'noChildren'; return out; }
    if (property >= WORK_CREDIT.propertyLimit) { out.reason = 'overProperty'; return out; }
    if (income <= 0) { out.reason = 'noIncome'; return out; }
    if (income >= WORK_CREDIT.ctcIncomeLimit) { out.reason = 'overIncome'; return out; }
    var formula;
    if (household === 'singleEarner') {
      formula = income < WORK_CREDIT.ctcFlatSingleEarner
        ? WORK_CREDIT.ctcMaxPerChild
        : WORK_CREDIT.ctcMaxPerChild - (income - WORK_CREDIT.ctcFlatSingleEarner) * 50 / 4900;
    } else {
      formula = income < WORK_CREDIT.ctcFlatDual
        ? WORK_CREDIT.ctcMaxPerChild
        : WORK_CREDIT.ctcMaxPerChild - (income - WORK_CREDIT.ctcFlatDual) * 50 / 4500;
    }
    var per = Math.ceil(formula / 1000 - 1e-9) * 1000;
    if (per > WORK_CREDIT.ctcMaxPerChild) { per = WORK_CREDIT.ctcMaxPerChild; }
    if (per < WORK_CREDIT.ctcMinPerChild) { per = WORK_CREDIT.ctcMinPerChild; }
    out.perChild = per;
    out.beforeReduce = per * children;
    out.afterReduce = property >= WORK_CREDIT.propertyReduceLimit ? Math.floor(out.beforeReduce * WORK_CREDIT.reduceRate) : out.beforeReduce;
    out.final = late ? Math.floor(out.afterReduce * WORK_CREDIT.lateRate) : out.afterReduce;
    out.eligible = true;
    return out;
  }

  /**
   * calcWorkCredit(input)
   * input: { household: 'single' | 'singleEarner' | 'dual', children, income, property, late }
   */
  function calcWorkCredit(input) {
    input = input || {};
    var household = wcHouseholdKey(input.household);
    var children = Math.max(0, Math.round(nonNeg(input.children)));
    var income = nonNeg(input.income);
    var property = nonNeg(input.property);
    var late = !!input.late;

    var e = wcEitcCalc(household, income, property, late);
    var c = wcCtcCalc(household, income, property, children, late);
    var incomeLimit = WORK_CREDIT.incomeLimit[household];
    var overProperty = property >= WORK_CREDIT.propertyLimit;
    var overIncome = income >= incomeLimit;
    var reduced = property >= WORK_CREDIT.propertyReduceLimit && !overProperty;

    var status;
    if (overProperty) { status = 'overProperty'; }
    else if (e.eligible || c.eligible) { status = 'ok'; }
    else if (overIncome) { status = 'overIncome'; }
    else { status = 'none'; }

    var table = [];
    for (var i = 0; i < WORK_CREDIT.tableIncomes.length; i++) {
      var inc = WORK_CREDIT.tableIncomes[i];
      var te = wcEitcCalc(household, inc, property, late);
      var tc = wcCtcCalc(household, inc, property, children, late);
      table.push({
        income: inc,
        eitc: te.final,
        ctc: tc.final,
        total: te.final + tc.final,
        active: (income >= inc - 1 && income < inc + 1)
      });
    }

    return {
      valid: income > 0,
      household: household,
      householdName: wcHouseholdName(household),
      children: children,
      income: roundWon(income),
      property: roundWon(property),
      incomeLimit: incomeLimit,
      maxAmount: WORK_CREDIT.maxAmount[household],
      propertyLimit: WORK_CREDIT.propertyLimit,
      propertyReduceLimit: WORK_CREDIT.propertyReduceLimit,
      overIncome: overIncome,
      overProperty: overProperty,
      reduced: reduced,
      late: late,
      status: status,
      phase: e.phase,
      eitcEligible: e.eligible,
      eitcReason: e.reason,
      eitcTableAmount: e.tableAmount,
      eitcMinAdjusted: e.minAdjusted,
      eitcBeforeReduce: e.beforeReduce,
      eitcAfterReduce: e.afterReduce,
      eitcFinal: e.final,
      ctcEligible: c.eligible,
      ctcReason: c.reason,
      ctcPerChild: c.perChild,
      ctcBeforeReduce: c.beforeReduce,
      ctcAfterReduce: c.afterReduce,
      ctcFinal: c.final,
      totalBeforeReduce: e.beforeReduce + c.beforeReduce,
      totalFinal: e.final + c.final,
      incomeTable: table
    };
  }

  /* =====================================================================
   * 33. 연차수당 · 연차휴가 계산기 (근로기준법 §60 · 시행령 §6)
   *    - 1년 미만: 1개월 개근 시 1일 (최대 11일) [§60②]
   *    - 1년 이상 80% 이상 출근: 15일 [§60①]
   *    - 3년 이상: 최초 1년을 초과하는 계속근로연수 매 2년마다 1일 가산, 총 25일 한도 [§60④]
   *      (3년 차 16일 · 5년 차 17일 · 7년 차 18일 · 21년 차 25일)
   *    - 1년 이상 80% 미만 출근: 개근한 달마다 1일 [§60②]
   *    - 1일 통상임금 = 월 통상임금 ÷ 월 소정근로시간(주 40시간제 209시간) × 1일 소정근로시간(8시간)
   *      [근로기준법 시행령 §6②4]
   *    - 미사용 연차수당 = 1일 통상임금 × 미사용 연차일수 (세전)
   * ===================================================================== */

  var ANNUAL_LEAVE = {
    monthlyHours: 209,
    dailyHours: 8,
    baseDays: 15,
    maxDays: 25,
    firstYearMax: 11,
    milestoneYears: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19, 21]
  };

  function alParseDate(s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) { return null; }
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) { return null; }
    var ms = Date.UTC(y, mo - 1, d);
    var dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) { return null; }
    return { y: y, m: mo, d: d, ms: ms };
  }

  function alEntitlement(years, months, attended, fullMonths) {
    if (years < 1) { return Math.min(ANNUAL_LEAVE.firstYearMax, months); }
    if (!attended) { return Math.min(ANNUAL_LEAVE.firstYearMax, Math.max(0, fullMonths)); }
    var add = years >= 3 ? Math.floor((years - 1) / 2) : 0;
    var days = ANNUAL_LEAVE.baseDays + add;
    return days > ANNUAL_LEAVE.maxDays ? ANNUAL_LEAVE.maxDays : days;
  }

  function alDaysForYears(years) {
    if (years < 1) { return 0; }
    var add = years >= 3 ? Math.floor((years - 1) / 2) : 0;
    var days = ANNUAL_LEAVE.baseDays + add;
    return days > ANNUAL_LEAVE.maxDays ? ANNUAL_LEAVE.maxDays : days;
  }

  /**
   * calcAnnualLeave(input)
   * input: { joinDate: 'YYYY-MM-DD', baseDate: 'YYYY-MM-DD', monthlyWage, monthlyHours, dailyHours,
   *          usedDays, attended, fullMonths }
   */
  function calcAnnualLeave(input) {
    input = input || {};
    var join = alParseDate(input.joinDate);
    var base = alParseDate(input.baseDate);
    var error = '';
    if (!join) { error = 'join'; }
    else if (!base) { error = 'base'; }
    var days = 0, months = 0, years = 0;
    if (!error) {
      if (base.ms < join.ms) { error = 'order'; }
      else {
        days = Math.floor((base.ms - join.ms) / 86400000) + 1;
        months = (base.y - join.y) * 12 + (base.m - join.m) - (base.d < join.d ? 1 : 0);
        if (months < 0) { months = 0; }
        years = Math.floor(months / 12);
      }
    }
    var valid = !error;
    var attended = input.attended === undefined ? true : !!input.attended;
    var fullMonths = Math.max(0, Math.round(nonNeg(input.fullMonths)));
    if (fullMonths > 11) { fullMonths = 11; }
    var monthlyWage = nonNeg(input.monthlyWage);
    var monthlyHours = nonNeg(input.monthlyHours);
    if (monthlyHours <= 0) { monthlyHours = ANNUAL_LEAVE.monthlyHours; }
    var dailyHours = nonNeg(input.dailyHours);
    if (dailyHours <= 0) { dailyHours = ANNUAL_LEAVE.dailyHours; }
    var usedDays = nonNeg(input.usedDays);

    var entitlement = valid ? alEntitlement(years, months, attended, fullMonths) : 0;
    var unusedDays = Math.max(0, entitlement - usedDays);
    var hourlyWage = monthlyWage / monthlyHours;
    var dailyWage = hourlyWage * dailyHours;
    var allowance = Math.round(dailyWage * unusedDays);
    var totalValue = Math.round(dailyWage * entitlement);
    var phase = '';
    if (valid) {
      phase = years < 1 ? 'firstYear' : (attended ? 'annual' : 'below80');
    }
    var table = [];
    for (var i = 0; i < ANNUAL_LEAVE.milestoneYears.length; i++) {
      var y = ANNUAL_LEAVE.milestoneYears[i];
      table.push({ years: y, days: alDaysForYears(y) });
    }

    return {
      valid: valid,
      error: error,
      joinDate: input.joinDate || '',
      baseDate: input.baseDate || '',
      days: days,
      months: months,
      years: years,
      attended: attended,
      fullMonths: fullMonths,
      phase: phase,
      entitlement: entitlement,
      usedDays: usedDays,
      unusedDays: unusedDays,
      monthlyWage: roundWon(monthlyWage),
      monthlyHours: monthlyHours,
      dailyHours: dailyHours,
      hourlyWage: roundWon(hourlyWage),
      dailyWage: roundWon(dailyWage),
      allowance: allowance,
      totalValue: totalValue,
      table: table
    };
  }

  /* =====================================================================
   * 34. 주택 양도소득세 계산기 (2027년 양도 기준 · 소득세법 §89·§95·§103·§104)
   *    - 1세대 1주택 비과세: 보유 2년 이상 + (조정대상지역 취득분은 거주 2년 이상)
   *      양도가액 12억 원 이하 → 전액 비과세, 12억 원 초과(고가주택)는 초과분 비율만 과세 [§89①3, 시행령 §156]
   *    - 장기보유특별공제 (2027년 양도분까지 — 2028.1.1. 이후 양도분은 장기거주 소득공제로 개편)
   *      · 표1(일반): 보유 3년 6% → 15년 이상 30% (연 2%p) [§95② 표1]
   *      · 표2(1세대 1주택, 보유 3년 이상·거주 2년 이상): 보유 3년 12% → 10년 40% + 거주 2년 8% → 10년 40% (최대 80%)
   *      · 조정대상지역 다주택 중과 대상은 장기보유특별공제 배제 [§104⑧, 시행령 §167조의3]
   *    - 양도소득 기본공제: 250만 원 / 2027.1.1. 이후 양도하는 '장기거주 1주택'
   *      (1세대 1주택 · 거주 10년 이상 · 양도가액 30억 원 이하)은 연 2,500만 원 [§103① 단서, 법률 제22151호]
   *    - 세율 [§104①·⑧]
   *      · 기본세율 6~45% (소득세법 §55 누진세율)
   *      · 단기보유 주택: 1년 미만 70% / 1년 이상 2년 미만 60%
   *      · 다주택 조정대상지역 중과 2027년 한시 완화: 2주택 +5%p, 3주택 이상 +10%p
   *        (2028년 +10/+15%p, 2029년 이후 +20/+30%p — 2027.1.1. 시행 법률 제22151호 §104⑧)
   *    - 지방소득세: 양도소득세 산출세액의 10% [지방세법 §103의3]
   * ===================================================================== */

  var PROPERTY_GAINS = {
    exemptLimit: 1200000000,          // 1세대 1주택 비과세 기준 양도가액
    longResidentLimit: 3000000000,    // 장기거주 1주택 기본공제 2,500만 원 한도 양도가액
    longResidentYears: 10,            // 장기거주 기본공제 거주기간 요건
    basicDeduction: 2500000,          // 양도소득 기본공제
    longResidentDeduction: 25000000,  // 장기거주 1주택 기본공제 (2027.1.1. 이후 양도)
    localRate: 0.10,                  // 지방소득세 10%
    surcharge2027: { two: 0.05, three: 0.10 },   // 2027년 한시 완화 중과
    surchargeOld: { two: 0.20, three: 0.30 },    // 2026년(현행) 중과
    shortTerm: { under1: 0.70, under2: 0.60 }
  };

  // 표1 — 일반 장기보유특별공제 (보유기간별)
  function pgRate1(years) {
    var y = Math.floor(nonNeg(years));
    if (y < 3) { return 0; }
    return Math.min(0.30, 0.06 + 0.02 * (y - 3));
  }

  // 표2 — 1세대 1주택 보유기간별 공제율 (3년 12% → 10년 이상 40%)
  function pgRate2Hold(years) {
    var y = Math.floor(nonNeg(years));
    if (y < 3) { return 0; }
    return Math.min(0.40, 0.12 + 0.04 * (y - 3));
  }

  // 표2 — 1세대 1주택 거주기간별 공제율 (2년 8% → 10년 이상 40%)
  function pgRate2Reside(years) {
    var y = Math.floor(nonNeg(years));
    if (y < 2) { return 0; }
    return Math.min(0.40, 0.04 * y);
  }

  /**
   * calcPropertyGains(input) — 주택 양도소득세 (2027년 양도 기준)
   * input: {
   *   salePrice: 1500000000,   // 양도가액
   *   acqPrice: 800000000,     // 취득가액
   *   expenses: 20000000,      // 필요경비 (취득세·중개보수·법무비·자본적지출 등)
   *   holdYears: 8,            // 보유연수 (만 년)
   *   resideYears: 6,          // 거주연수 (만 년)
   *   households: 1,           // 양도 주택 수 (1 | 2 | 3 → 3은 3주택 이상)
   *   adjusted: false          // 조정대상지역 여부
   * }
   */
  function calcPropertyGains(input) {
    input = input || {};
    var sale = nonNeg(input.salePrice);
    var acq = nonNeg(input.acqPrice);
    var expenses = nonNeg(input.expenses);
    var holdYears = Math.max(0, Math.floor(nonNeg(input.holdYears)));
    var resideYears = Math.max(0, Math.floor(nonNeg(input.resideYears)));
    var householdsRaw = Math.floor(nonNeg(input.households));
    var households = householdsRaw <= 1 ? 1 : (householdsRaw === 2 ? 2 : 3);
    var adjusted = !!input.adjusted;
    var valid = sale > 0 && acq > 0;

    var oneHome = households === 1;
    var rawGain = sale - acq - expenses;
    var gain = Math.max(0, rawGain);                               // 양도차익
    var holdingOk = holdYears >= 2;
    var residenceOk = resideYears >= 2;
    var exemptEligible = oneHome && holdingOk && (!adjusted || residenceOk);
    var highPrice = sale > PROPERTY_GAINS.exemptLimit;
    var fullyExempt = exemptEligible && !highPrice;
    var taxableRatio = (exemptEligible && highPrice)
      ? (sale - PROPERTY_GAINS.exemptLimit) / sale : 1;           // 고가주택 과세비율
    var chargeableGain = roundWon(gain * taxableRatio);           // 과세대상 양도차익

    // 다주택 조정대상지역 중과 (2027년 한시 완화)
    var surcharge = 0;
    if (!oneHome && adjusted) {
      surcharge = households === 2 ? PROPERTY_GAINS.surcharge2027.two : PROPERTY_GAINS.surcharge2027.three;
    }
    var surchargeApplies = surcharge > 0;

    // 장기보유특별공제
    var useTable2 = false;
    var holdRate = 0;
    var resideRate = 0;
    if (oneHome && holdYears >= 3 && resideYears >= 2) {
      useTable2 = true;
      holdRate = pgRate2Hold(holdYears);
      resideRate = pgRate2Reside(resideYears);
    } else if (surchargeApplies) {
      holdRate = 0;
      resideRate = 0;                                             // 중과 대상 → 배제
    } else {
      holdRate = pgRate1(holdYears);
    }
    var ltRate = Math.min(1, holdRate + resideRate);
    var longTermDeduction = fullyExempt ? 0 : roundWon(chargeableGain * ltRate);
    var incomeAfterLt = Math.max(0, chargeableGain - longTermDeduction);  // 양도소득금액

    // 기본공제 (장기거주 1주택 2027 특례)
    var longResident = oneHome && exemptEligible && resideYears >= PROPERTY_GAINS.longResidentYears
      && sale <= PROPERTY_GAINS.longResidentLimit;
    var basicDeduction = fullyExempt ? 0
      : (longResident ? PROPERTY_GAINS.longResidentDeduction : PROPERTY_GAINS.basicDeduction);
    var taxableBase = Math.max(0, incomeAfterLt - basicDeduction);  // 양도소득 과세표준

    // 적용 세율 (기본세율 + 중과 가산)
    var bracket = TAX_BRACKETS[TAX_BRACKETS.length - 1];
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (taxableBase <= TAX_BRACKETS[i].limit) { bracket = TAX_BRACKETS[i]; break; }
    }
    var appliedRate = bracket.rate + surcharge;
    var progressiveDeduction = bracket.deduction;
    var generalTax = fullyExempt ? 0 : Math.max(0, taxableBase * appliedRate - progressiveDeduction);

    // 단기보유 세율 (1년 미만 70% / 1~2년 60%) — 일반·중과 세액과 큰 것
    var shortRate = holdYears < 1 ? PROPERTY_GAINS.shortTerm.under1
      : (holdYears < 2 ? PROPERTY_GAINS.shortTerm.under2 : 0);
    var shortTax = fullyExempt ? 0 : roundWon(taxableBase * shortRate);
    var computedTax = Math.round(Math.max(generalTax, shortTax));
    var localTax = roundWon(computedTax * PROPERTY_GAINS.localRate);
    var totalTax = computedTax + localTax;

    // 중과 한시 완화 참고 (2026년 중과였다면)
    var oldSurcharge = 0;
    if (surchargeApplies) {
      oldSurcharge = households === 2 ? PROPERTY_GAINS.surchargeOld.two : PROPERTY_GAINS.surchargeOld.three;
    }
    var oldTax = surchargeApplies
      ? Math.max(0, taxableBase * (bracket.rate + oldSurcharge) - progressiveDeduction) : 0;
    var oldTotal = roundWon(oldTax + oldTax * PROPERTY_GAINS.localRate);
    var reliefSaving = surchargeApplies ? Math.max(0, oldTotal - totalTax) : 0;

    // 표 (가이드용)
    var ltTable = [];
    for (var y = 3; y <= 15; y++) {
      ltTable.push({
        years: y,
        rate1: pgRate1(y),
        hold2: pgRate2Hold(y),
        reside2: pgRate2Reside(y),
        sum2: pgRate2Hold(y) + pgRate2Reside(y)
      });
    }

    return {
      valid: valid,
      loss: rawGain < 0,
      salePrice: roundWon(sale),
      acqPrice: roundWon(acq),
      expenses: roundWon(expenses),
      gain: roundWon(gain),
      holdYears: holdYears,
      resideYears: resideYears,
      households: households,
      adjusted: adjusted,
      oneHome: oneHome,
      holdingOk: holdingOk,
      residenceOk: residenceOk,
      exemptEligible: exemptEligible,
      highPrice: highPrice,
      fullyExempt: fullyExempt,
      taxableRatio: taxableRatio,
      chargeableGain: chargeableGain,
      surcharge: surcharge,
      surchargeApplies: surchargeApplies,
      surchargeNotional: surchargeApplies
        ? (households === 2 ? '2주택' : '3주택 이상') : '',
      useTable2: useTable2,
      holdRate: holdRate,
      resideRate: resideRate,
      ltRate: ltRate,
      longTermDeduction: longTermDeduction,
      incomeAfterLt: incomeAfterLt,
      longResident: longResident,
      basicDeduction: basicDeduction,
      taxableBase: taxableBase,
      bracketRate: bracket.rate,
      appliedRate: appliedRate,
      progressiveDeduction: progressiveDeduction,
      generalTax: roundWon(generalTax),
      shortRate: shortRate,
      shortTax: shortTax,
      computedTax: computedTax,
      localTax: localTax,
      totalTax: totalTax,
      effectiveRate: gain > 0 ? (fullyExempt ? 0 : totalTax / gain) : 0,
      reliefSaving: reliefSaving,
      ltTable: ltTable
    };
  }

  /* =====================================================================
   * 35. 자동차세 계산기 (2026~2027 비영업용 승용 · 지방세법 §127·§128·§151)
   *    - 비영업용 승용(배기량): 1,000cc 이하 cc당 80원 / 1,600cc 이하 140원 / 1,600cc 초과 200원 [§127①1]
   *    - 전기·수소 등 배기량 없는 승용('그 밖의 승용자동차'): 비영업용 연 100,000원 정액 [§127①3, 시행령 §123]
   *      (차령 경감 없음, 지방교육세 30%는 붙음)
   *    - 차령 경감: 차령 3년부터 매년 5%p, 12년 이상 50% 한도 — 각 기분세액 = A/2 − (A/2 × 5%) × (n − 2)
   *      차령 n: 1~6월 기산일 → 과세연도 − 기산연도 + 1 (두 기분 동일)
   *              7~12월 기산일 → 제1기분 과세연도 − 기산연도, 제2기분 과세연도 − 기산연도 + 1 [시행령 §122②]
   *    - 지방교육세: 자동차세액의 30% (비영업용 승용만) [§151①7]
   *    - 연납 공제: 이자율 연 5% [§128③, 시행령 §125⑥] — 1월 연납 334/365, 3월 275/365,
   *      6월 제2기분의 5%, 9월 제2기분 × 92/184 × 5% (2027년도 5% 유지 — 3% 축소 철회)
   *    - 기분별 10원 미만 절사 (지방세기본법 §59, 국고금관리법 §47)
   *    - 연세액(자동차세) 10만 원 이하 → 제1기분(6월)에 전액 고지 가능 [§128④]
   * ===================================================================== */

  var CAR_TAX = {
    tiers: [
      { max: 1000, rate: 80 },
      { max: 1600, rate: 140 },
      { max: Infinity, rate: 200 }
    ],
    educationRate: 0.30,
    electricAnnual: 100000,       // 비영업용 전기·수소 등 정액
    discountRate: 0.05,           // 연납 공제 이자율 5% (시행령 §125⑥)
    discountCap: 0.10,            // 지방세법 §128③ 상한 10%
    lumpSumLimit: 100000,         // 연세액 10만 원 이하 → 1기분 일괄 고지 가능
    periods: ['split', 'jan', 'mar', 'jun', 'sep'],
    periodLabels: {
      split: '6월·12월 분납 (정기분·할인 없음)',
      jan: '1월 연납 (1.16~1.31 · 334/365)',
      mar: '3월 연납 (3.16~3.31 · 275/365)',
      jun: '6월 연납 (6.16~6.30 · 제2기분 5%)',
      sep: '9월 연납 (9.16~9.30 · 제2기분 92/184×5%)'
    }
  };

  function carTaxUnit(cc) {
    var c = Math.floor(nonNeg(cc));
    for (var i = 0; i < CAR_TAX.tiers.length; i++) {
      if (c <= CAR_TAX.tiers[i].max) { return CAR_TAX.tiers[i].rate; }
    }
    return 200;
  }

  function carTaxDateParts(s) {
    var m = /^(\d{4})-(\d{1,2})/.exec(String(s == null ? '' : s));
    if (!m) { return null; }
    var mo = parseInt(m[2], 10);
    if (!(mo >= 1 && mo <= 12)) { return null; }
    return { year: parseInt(m[1], 10), month: mo };
  }

  function carTaxHalf(driverBase, age, electric) {
    // driverBase = 연 자동차세 (차령 경감 전)
    if (electric) {
      return { age: 0, reduce: 0, driverTax: floor10(driverBase / 2), eduTax: floor10(floor10(driverBase / 2) * CAR_TAX.educationRate) };
    }
    if (age < 1) {
      return { age: age, reduce: 0, driverTax: 0, eduTax: 0 };
    }
    var reduce = age >= 3 ? Math.min(0.50, 0.05 * (age - 2)) : 0;
    var d = floor10((driverBase / 2) * (1 - reduce));
    var e = floor10(d * CAR_TAX.educationRate);
    return { age: age, reduce: reduce, driverTax: d, eduTax: e };
  }

  /**
   * calcCarTax(input) — 자동차세 (비영업용 승용)
   * input: {
   *   kind: 'car' | 'electric',   // 일반 승용(배기량) | 전기·수소 등 배기량 없는 승용
   *   cc: 1998,                   // 배기량 (kind 'car')
   *   regDate: '2022-03-15',      // 최초 등록일 = 차령기산일
   *   taxYear: 2027,              // 과세연도
   *   payment: 'split' | 'jan' | 'mar' | 'jun' | 'sep'
   * }
   */
  function calcCarTax(input) {
    input = input || {};
    var kind = input.kind === 'electric' ? 'electric' : 'car';
    var electric = kind === 'electric';
    var cc = electric ? 0 : Math.floor(nonNeg(input.cc));
    var taxYear = Math.floor(nonNeg(input.taxYear));
    if (taxYear < 2000) { taxYear = 2027; }
    var dp = carTaxDateParts(input.regDate);
    var unit = electric ? 0 : carTaxUnit(cc);
    var baseAnnual = electric ? CAR_TAX.electricAnnual : cc * unit;
    var valid = !!dp && (electric || cc > 0);

    var age1 = 0;
    var age2 = 0;
    if (dp) {
      if (dp.month <= 6) {
        age1 = taxYear - dp.year + 1;
        age2 = age1;
      } else {
        age1 = taxYear - dp.year;
        age2 = age1 + 1;
      }
    }
    var h1 = carTaxHalf(baseAnnual, age1, electric);
    var h2 = carTaxHalf(baseAnnual, age2, electric);
    var annualDriver = h1.driverTax + h2.driverTax;
    var annualEdu = h1.eduTax + h2.eduTax;
    var annualTotal = annualDriver + annualEdu;

    var payment = CAR_TAX.periods.indexOf(input.payment) >= 0 ? input.payment : 'split';
    var discountOf = function (p) {
      if (p === 'jan') { return floor10(annualDriver * 334 / 365 * CAR_TAX.discountRate); }
      if (p === 'mar') { return floor10(annualDriver * 275 / 365 * CAR_TAX.discountRate); }
      if (p === 'jun') { return floor10(h2.driverTax * CAR_TAX.discountRate); }
      if (p === 'sep') { return floor10(h2.driverTax * 92 / 184 * CAR_TAX.discountRate); }
      return 0;
    };
    var payOf = function (p) {
      var dc = discountOf(p);
      var after = annualDriver - dc;
      var edu = floor10(after * CAR_TAX.educationRate);
      return { discount: dc, driverAfter: after, eduAfter: edu, payTotal: after + edu, saving: annualTotal - (after + edu) };
    };
    var selected = payOf(payment);
    var options = [];
    for (var pi = 0; pi < CAR_TAX.periods.length; pi++) {
      var pk = CAR_TAX.periods[pi];
      var po = payOf(pk);
      options.push({
        key: pk, label: CAR_TAX.periodLabels[pk], discount: po.discount,
        payTotal: po.payTotal, saving: po.saving, selected: pk === payment
      });
    }

    // 연세액 10만 원 이하 → 6월 1기분 일괄 고지 가능
    var lumpEligible = annualDriver > 0 && annualDriver <= CAR_TAX.lumpSumLimit;
    var lumpDisc = floor10(h2.driverTax * CAR_TAX.discountRate);
    var lumpDriver = annualDriver - lumpDisc;
    var lumpEdu = floor10(lumpDriver * CAR_TAX.educationRate);
    var lumpTotal = lumpDriver + lumpEdu;

    // 차령별 연간 합계 표 (두 기분 동일 차령 가정)
    var ageTable = [];
    for (var a = 2; a <= 12; a++) {
      var ah1 = carTaxHalf(baseAnnual, a, electric);
      var ah2 = carTaxHalf(baseAnnual, a, electric);
      ageTable.push({
        age: a, reduce: ah1.reduce,
        driverTax: ah1.driverTax + ah2.driverTax,
        eduTax: ah1.eduTax + ah2.eduTax,
        total: ah1.driverTax + ah2.driverTax + ah1.eduTax + ah2.eduTax
      });
    }

    return {
      valid: valid,
      kind: kind,
      cc: cc,
      unit: unit,
      baseAnnual: baseAnnual,
      taxYear: taxYear,
      regYear: dp ? dp.year : 0,
      regMonth: dp ? dp.month : 0,
      age1: age1,
      age2: age2,
      h1: h1,
      h2: h2,
      annualDriver: annualDriver,
      annualEdu: annualEdu,
      annualTotal: annualTotal,
      payment: payment,
      paymentLabel: CAR_TAX.periodLabels[payment],
      discount: selected.discount,
      driverAfter: selected.driverAfter,
      eduAfter: selected.eduAfter,
      payTotal: selected.payTotal,
      saving: selected.saving,
      options: options,
      lumpEligible: lumpEligible,
      lumpDiscount: lumpDisc,
      lumpTotal: lumpTotal,
      ageTable: ageTable
    };
  }

  /* =====================================================================
   * 36. 연말정산 인적공제·자녀세액공제 계산기 (2026·2027년 귀속 · 소득세법 §50·§51·§59의2)
   *    - 기본공제: 본인·배우자·부양가족 1명당 연 150만 원 [§50]
   *      · 소득요건: 연간 소득금액 100만 원 이하 (근로소득만 있는 자는 총급여 500만 원 이하)
   *      · 나이요건: 직계존속 60세 이상, 직계비속·형제자매 20세 이하 (장애인은 나이 제한 없음)
   *    - 추가공제 [§51]: 경로우대(70세 이상) 1명당 100만 / 장애인 1명당 200만 /
   *      부녀자 50만 (종합소득금액 3,000만 원 이하 여성 근로자) / 한부모 100만 (배우자 없음 + 부양 자녀)
   *      · 부녀자·한부모 중복 시 한부모만 적용
   *    - 인적공제 한도: 인적공제 합계액이 종합소득금액을 초과하면 초과분은 공제하지 않음 [§50②]
   *    - 자녀세액공제 [§59의2①]: 1명 25만 / 2명 55만 / 3명 이상 55만 + 2명 초과 1명당 40만
   *      · 나이요건(2026~2029년 특례): 2026년 귀속 9세 이상, 2027년 10세 이상, 2028년 11세, 2029년 12세
   *        (2017년생은 특례 연령기준 미적용)
   *    - 출산·입양 세액공제 [§59의2③]: 해당 과세기간 출산·입양 신고 순서 기준
   *      첫째 30만 / 둘째 50만 / 셋째 이상 70만 원
   *    - 절세 추정: 인적공제 × 한계세율(지방소득세 10% 포함), 세액공제 × 1.1 (국세 + 지방소득세 감소 효과)
   * ===================================================================== */

  var FAMILY_DEDUCTION = {
    basicPerPerson: 1500000,
    senior: 1000000,
    disabled: 2000000,
    femaleHead: 500000,
    singleParent: 1000000,
    femaleIncomeLimit: 30000000,
    childAgeByYear: { '2026': 9, '2027': 10, '2028': 11, '2029': 12 },
    childCredit: { one: 250000, two: 550000, thirdBase: 550000, thirdExtra: 400000 },
    birth: { none: 0, first: 300000, second: 500000, third: 700000 },
    localRate: 0.10
  };

  function familyChildCredit(count) {
    var n = Math.floor(nonNeg(count));
    if (n <= 0) { return 0; }
    if (n === 1) { return FAMILY_DEDUCTION.childCredit.one; }
    if (n === 2) { return FAMILY_DEDUCTION.childCredit.two; }
    return FAMILY_DEDUCTION.childCredit.thirdBase + FAMILY_DEDUCTION.childCredit.thirdExtra * (n - 2);
  }

  /**
   * calcFamilyDeduction(input)
   * input: {
   *   gross: 60000000,          // 총급여
   *   year: '2026' | '2027',    // 귀속 연도 (자녀세액공제 나이 기준)
   *   spouse: true,             // 배우자 (기본공제)
   *   parents: 2,               // 직계존속 60세 이상 수 (기본공제)
   *   children: 1,              // 직계비속 20세 이하 수 (기본공제)
   *   siblings: 0,              // 형제자매 수 (기본공제)
   *   others: 0,                // 기타 부양가족 (위탁아동·수급자 등)
   *   elderly: 2,               // 70세 이상 경로우대 수 (기본공제대상자 중)
   *   disabled: 0,              // 장애인 수 (기본공제대상자 중)
   *   femaleHead: false,        // 부녀자 공제 해당
   *   singleParent: false,      // 한부모 공제 해당
   *   childCreditCount: 1,      // 자녀세액공제 대상 자녀 수
   *   birthCredit: 'none' | 'first' | 'second' | 'third'  // 출산·입양 자녀 순번
   * }
   */
  function calcFamilyDeduction(input) {
    input = input || {};
    var gross = nonNeg(input.gross);
    var year = String(input.year || '2026');
    if (!FAMILY_DEDUCTION.childAgeByYear[year]) { year = '2026'; }
    var spouse = !!input.spouse;
    var parents = Math.floor(nonNeg(input.parents));
    var children = Math.floor(nonNeg(input.children));
    var siblings = Math.floor(nonNeg(input.siblings));
    var others = Math.floor(nonNeg(input.others));
    var elderly = Math.floor(nonNeg(input.elderly));
    var disabled = Math.floor(nonNeg(input.disabled));
    var femaleHead = !!input.femaleHead;
    var singleParent = !!input.singleParent;
    var childCreditCount = Math.floor(nonNeg(input.childCreditCount));
    var birthKey = FAMILY_DEDUCTION.birth[input.birthCredit] !== undefined ? input.birthCredit : 'none';

    var basicCount = 1 + (spouse ? 1 : 0) + parents + children + siblings + others;
    var basicDeduction = basicCount * FAMILY_DEDUCTION.basicPerPerson;
    var incomeAmount = Math.max(0, gross - earnedIncomeDeduction(gross));  // 근로소득금액(종합소득금액)

    // 추가공제
    var elderlyDeduction = elderly * FAMILY_DEDUCTION.senior;
    var disabledDeduction = disabled * FAMILY_DEDUCTION.disabled;
    var femaleEligible = femaleHead && gross > 0 && incomeAmount <= FAMILY_DEDUCTION.femaleIncomeLimit;
    var femaleDeduction = femaleEligible ? FAMILY_DEDUCTION.femaleHead : 0;
    var singleEligible = singleParent && !spouse && children > 0;
    var singleDeduction = singleEligible ? FAMILY_DEDUCTION.singleParent : 0;
    var familyDeduction = singleEligible ? singleDeduction : femaleDeduction;
    var familyType = singleEligible ? 'singleParent' : (femaleEligible ? 'femaleHead' : 'none');
    var additionalDeduction = elderlyDeduction + disabledDeduction + familyDeduction;
    var personalDeduction = basicDeduction + additionalDeduction;       // 인적공제 합계

    var cappedDeduction = gross > 0 ? Math.min(personalDeduction, incomeAmount) : personalDeduction;
    var limitApplied = personalDeduction > cappedDeduction;

    // 세액공제
    var childCredit = familyChildCredit(childCreditCount);
    var birthCredit = FAMILY_DEDUCTION.birth[birthKey];
    var taxCreditTotal = childCredit + birthCredit;

    // 절세 효과 추정
    var taxableEstimate = Math.max(0, incomeAmount - cappedDeduction);
    var marginalRate = bracketRate(taxableEstimate);
    var incomeTaxSaving = roundWon(cappedDeduction * marginalRate);
    var deductionSaving = roundWon(incomeTaxSaving * (1 + FAMILY_DEDUCTION.localRate));
    var creditSaving = roundWon(taxCreditTotal * (1 + FAMILY_DEDUCTION.localRate));
    var totalSaving = deductionSaving + creditSaving;

    var childTable = [];
    for (var n = 1; n <= 5; n++) { childTable.push({ count: n, credit: familyChildCredit(n) }); }

    return {
      year: year,
      childAgeMin: FAMILY_DEDUCTION.childAgeByYear[year],
      gross: roundWon(gross),
      incomeAmount: roundWon(incomeAmount),
      spouse: spouse,
      parents: parents,
      children: children,
      siblings: siblings,
      others: others,
      basicCount: basicCount,
      basicDeduction: roundWon(basicDeduction),
      elderly: elderly,
      elderlyDeduction: roundWon(elderlyDeduction),
      disabled: disabled,
      disabledDeduction: roundWon(disabledDeduction),
      femaleHead: femaleHead,
      femaleEligible: femaleEligible,
      singleParent: singleParent,
      singleEligible: singleEligible,
      familyType: familyType,
      familyDeduction: roundWon(familyDeduction),
      additionalDeduction: roundWon(additionalDeduction),
      personalDeduction: roundWon(personalDeduction),
      cappedDeduction: roundWon(cappedDeduction),
      limitApplied: limitApplied,
      childCreditCount: childCreditCount,
      childCredit: roundWon(childCredit),
      birthCreditType: birthKey,
      birthCredit: roundWon(birthCredit),
      taxCreditTotal: roundWon(taxCreditTotal),
      marginalRate: marginalRate,
      incomeTaxSaving: incomeTaxSaving,
      deductionSaving: deductionSaving,
      creditSaving: creditSaving,
      totalSaving: totalSaving,
      childTable: childTable
    };
  }

  /* =====================================================================
   * 공개 API
   * ===================================================================== */

  var api = {
    // 상수
    CHANNELS: CHANNELS,
    SALARY_PROFILES: SALARY_PROFILES,
    UNEMPLOYMENT_PROFILES: UNEMPLOYMENT_PROFILES,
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
    INCOME_TAX: INCOME_TAX,
    JEONSE: JEONSE,
    INSURANCE: INSURANCE,
    INSURANCE_PROFILES: INSURANCE_PROFILES,
    PENSION_SAVING: PENSION_SAVING,
    PARTTIME: PARTTIME,
    DSR: DSR,
    CAPITAL_GAINS: CAPITAL_GAINS,
    INHERITANCE: INHERITANCE,
    CARD_DEDUCTION: CARD_DEDUCTION,
    COMPOUND: COMPOUND,
    JEONSE_INS: JEONSE_INS,
    MORTGAGE_EARLY: MORTGAGE_EARLY,
    RETIREMENT: RETIREMENT,
    JEONSE_LOAN: JEONSE_LOAN,
    GIFT_SIM: GIFT_SIM,
    VAT_SELLER: VAT_SELLER,
    PAY_CONVERT: PAY_CONVERT,
    DIVIDEND_FIRE: DIVIDEND_FIRE,
    BROKER_TAX: BROKER_TAX,
    WORK_CREDIT: WORK_CREDIT,
    ANNUAL_LEAVE: ANNUAL_LEAVE,
    PROPERTY_GAINS: PROPERTY_GAINS,
    CAR_TAX: CAR_TAX,
    FAMILY_DEDUCTION: FAMILY_DEDUCTION,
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
    calcUnemploymentCompare: calcUnemploymentCompare,
    calcRefinance: calcRefinance,
    calcYearEnd2027: calcYearEnd2027,
    calcIncomeTax: calcIncomeTax,
    calcJeonse: calcJeonse,
    calcInsurance: calcInsurance,
    calcPension: calcPension,
    calcPartTime: calcPartTime,
    calcDSR: calcDSR,
    calcCapitalGains: calcCapitalGains,
    simulateCapitalGains: simulateCapitalGains,
    calcInheritance: calcInheritance,
    calcCardDeduction: calcCardDeduction,
    simulateCardSpend: simulateCardSpend,
    calcCompound: calcCompound,
    calcJeonseInsurance: calcJeonseInsurance,
    calcMortgageEarly: calcMortgageEarly,
    calcRetirementPension: calcRetirementPension,
    calcJeonseLoan: calcJeonseLoan,
    calcGiftTaxSim: calcGiftTaxSim,
    calcVatSeller: calcVatSeller,
    calcPayConvert: calcPayConvert,
    calcDividendFire: calcDividendFire,
    calcBrokerTax: calcBrokerTax,
    calcWorkCredit: calcWorkCredit,
    calcAnnualLeave: calcAnnualLeave,
    calcPropertyGains: calcPropertyGains,
    calcCarTax: calcCarTax,
    calcFamilyDeduction: calcFamilyDeduction,
    // 보조
    unemploymentDays: unemploymentDays,
    monthlyPaymentOf: monthlyPaymentOf,
    housingNoHouseScore: housingNoHouseScore,
    housingDependentsScore: housingDependentsScore,
    housingAccountScore: housingAccountScore,
    giftBracket: giftBracket,
    bracketLabel: bracketLabel,
    jeonseLegalCap: jeonseLegalCap,
    getIndustry: getIndustry,
    earnedIncomeDeduction: earnedIncomeDeduction,
    bracketTax: bracketTax,
    bracketRate: bracketRate,
    estimateMarginalRate: estimateMarginalRate,
    workTaxCreditLimit: workTaxCreditLimit,
    calcWorkTaxCredit: calcWorkTaxCredit,
    inheritanceBracket: inheritanceBracket,
    capitalGainsTaxOf: capitalGainsTaxOf,
    cardProfile: cardProfile,
    compoundTaxOf: compoundTaxOf,
    compoundTaxRate: compoundTaxRate,
    jeonseHugBucket: jeonseHugBucket,
    amortFixed: amortFixed,
    retirementServiceDeduction: retirementServiceDeduction,
    retirementConvertedDeduction: retirementConvertedDeduction,
    retirementTaxDetail: retirementTaxDetail,
    jeonseLoanTier: jeonseLoanTier,
    giftTaxOnAmount: giftTaxOnAmount,
    dividendFireMonths: dividendFireMonths,
    btStandardRatePct: btStandardRatePct,
    alDaysForYears: alDaysForYears,
    pgRate1: pgRate1,
    pgRate2Hold: pgRate2Hold,
    pgRate2Reside: pgRate2Reside,
    carTaxUnit: carTaxUnit,
    familyChildCredit: familyChildCredit,
    wcPhaseOf: wcPhaseOf
  };

  root.MoneyEngine = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
