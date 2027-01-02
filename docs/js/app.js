/*!
 * 머니툴스 (MoneyTools) — app.js
 * DOM 연결 · 숫자 포맷 · 결과 렌더링. 계산 로직은 js/engine.js(MoneyEngine)에 있습니다.
 */
(function () {
  'use strict';

  var E = window.MoneyEngine;

  /* =====================================================================
   * 설정 (배포 시 여기만 수정하면 됩니다 — README_DEPLOY.md 참고)
   * ===================================================================== */
  var CONFIG = {
    siteUrl: 'https://janghoik1.github.io/Web-Programming/',
    contactEmail: 'bluesky2915@gmail.com', // 문의 이메일 (2026-12-25 교체)
    // 머니툴스 스토어 (검증된 살아 있는 URL만 — placeholder·빈 해시 링크 금지)
    storeUrl: 'https://litt.ly/moneytools',              // 리틀리 스토어 (1순위)
    cteeUrl: 'https://ctee.kr/place/moneytools/store',   // 크티 스토어
    // 유료 엑셀 상품 판매 링크 — 2026-12-28 실측 확인 (모두 HTTP 200)
    productLinks: {
      kmong: 'https://kmong.com/gig/912344',             // 크몽 판매 중 — 쇼핑몰 정산 CSV 대조 자동화(49,000원부터)
      littly: 'https://litt.ly/moneytools',              // 리틀리 스토어 루트
      ctee: 'https://ctee.kr/place/moneytools/store'     // 크티 스토어 루트
    },
    // 제휴 링크 (비워 두면 각 서비스 홈페이지로 연결)
    affiliateLinks: {
      klook: '',    // 예: 'https://affiliate.klook.com/redirect?aid=WID&aff_adid=AID&k_site=https%3A%2F%2Fwww.klook.com%2Fko%2F'
      trip: '',     // 예: 'https://kr.trip.com/?Allianceid=AID&SID=SID'
      coupang: ''   // 예: 'https://link.coupang.com/a/XXXX'
    }
  };

  /* =====================================================================
   * 계산 결과 직후 CTA 1순위 매핑 — 2027-01-01 라이브 확인 URL
   * (정적 .result-upsell 이 없는 페이지에서만 initResultUpsell 이 같은 내용을 삽입)
   * ===================================================================== */
  // 계산기 파일명 → 결과 직후 CTA 1순위 (2027-01-01 라이브 확인 URL)
  var RESULT_CTA = {
  'seller.html':            { ho:82, name:'해외 구매대행 마진 실행 키트', price:'49,000원부터', url:'https://litt.ly/moneytools/sale/yvWfSba',
                              line:'이 마진 계산, 주문 100건·상품 100행은 엑셀이 대신합니다' },
  'yearend.html':           { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'환급액 확인 끝 — 급여명세서·4대보험은 한 파일로' },
  'salary.html':            { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'매달 실수령액, 180행 급여대장·급여명세서 출력까지' },
  'severance.html':         { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'퇴직금·연차·4대보험을 9시트 통합마스터로' },
  'loan.html':              { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'월 상환액을 가계부에 넣으면 월별 자동결산으로 흐름이 보입니다' },
  'savings.html':           { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'배당·이자는 매매 150행·배당 80행 원장으로 — 세금까지 자동' },
  'housing.html':           { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'청약·비상금 목표를 순자산·목표 저축 시뮬레이션으로' },
  'auto.html':              { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'할부·유지비까지 가계부 월별 자동결산으로' },
  'gift.html':              { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'증여세 계산 뒤 양도·배당 절세를 한 원장에서 관리' },
  'unemployment.html':      { ho:75, name:'취업 자소서·면접 답변 실전 키트', price:'19,000원부터', url:'https://litt.ly/moneytools/sale/80UVq59',
                              line:'실업급여 기간에 면접 답변까지 준비하려면' },
  'refinance.html':         { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'갈아탄 뒤 월 절감액, 가계부 월별 결산으로 추적' },
  'yearend2027.html':       { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'카드·의료비 공제, 급여명세서와 함께 정리' },
  'tax2027.html':           { ho:12, name:'직장인 N잡 부업 건보료·종소세 트래커', price:'29,000원', url:'https://litt.ly/moneytools/sale/X4yN4Ov',
                              line:'건보료 2,000만 원 경보·종소세 예비금까지' },
  'jeonse.html':            { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'전세대출·월세를 가계부 월별 결산으로' },
  'insurance.html':         { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'4대보험·연차·퇴직금을 9시트로 자동' },
  'pension.html':           { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'연금저축 세액공제 확인 뒤 배당·양도세를 한 원장으로' },
  'parttime.html':          { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'알바 급여도 급여명세서·4대보험 형식으로' },
  'dsr.html':               { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'대출 한도와 함께 월 상환 흐름까지' },
  'capital-gains.html':     { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'매매 150행·배당 80행, 해외주식 양도세 자동' },
  'inheritance.html':       { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'상속세 계산 뒤 양도·배당 절세를 한 원장으로' },
  'card-deduction.html':    { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'카드 내역을 가계부에 넣으면 공제·목표 저축까지' },
  'compound.html':          { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'복리 계산을 매매·배당 일지로 이어서' },
  'jeonse-ins.html':        { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'보증금·대출·현금을 가계부 월별 결산으로 관리' },
  'mortgage-early.html':    { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'중도상환 후 월 현금흐름을 가계부로' },
  'retirement-pension.html':{ ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'퇴직금·퇴직소득세·연차를 9시트 통합마스터로' },
  'jeonse-loan.html':       { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'전세대출 이자를 월 지출에 넣어 가계부로 관리' },
  'gift-tax.html':          { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'증여·양도·배당 절세를 한 원장에서' },
  'vat-seller.html':        { ho:84, name:'국내 위탁판매 소싱 마진 키트', price:'39,000원부터', url:'https://litt.ly/moneytools/sale/2rqgOfj',
                              line:'간이·일반 부가세를 상품 100개 마진으로 자동 계산' },
  'pay-convert.html':       { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'시급 계산을 급여명세서·4대보험까지' },
  'dividend-fire.html':     { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'목표 배당금을 배당 캘린더 80행 원장으로' },
  'broker-tax.html':        { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'취득세·대출·관리비를 가계부 월별 결산으로' },
  'work-credit.html':       { ho:12, name:'직장인 N잡 부업 건보료·종소세 트래커', price:'29,000원', url:'https://litt.ly/moneytools/sale/X4yN4Ov',
                              line:'장려금·부업 소득·종소세를 한 파일로' },
  'annual-leave.html':      { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'연차·퇴직금·4대보험 9시트 자동' },
  'property-gains.html':    { ho:25, name:'주식·ETF 매매일지 배당 양도세', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/bdGsOBd',
                              line:'양도세·배당 절세를 한 원장에서' },
  'car-tax.html':           { ho:26, name:'스마트 자동결산 엑셀 가계부', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/TFa7YJ8',
                              line:'자동차세·할부·유지비를 가계부로' },
  'family-deduction.html':  { ho:27, name:'급여·4대보험·퇴직금·연차 통합마스터', price:'9,900원부터', url:'https://litt.ly/moneytools/sale/YcwBdCB',
                              line:'인적공제·급여명세서를 한 번에 정리' }
};

  /* =====================================================================
   * 유틸
   * ===================================================================== */
  function $(id) { return document.getElementById(id); }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function nf(n) {
    if (!isFinite(n)) { return '0'; }
    return Math.round(n).toLocaleString('ko-KR');
  }
  function won(n) { return nf(n) + '원'; }
  function wonSigned(n) {
    var v = Math.round(n);
    if (v > 0) { return '+' + nf(v) + '원'; }
    if (v < 0) { return '−' + nf(-v) + '원'; }
    return '0원';
  }
  function pct(x, digits) {
    if (!isFinite(x)) { return '0%'; }
    var d = digits === undefined ? 1 : digits;
    return (x * 100).toFixed(d) + '%';
  }
  function manwon(n) {
    return Math.round(n / 10000).toLocaleString('ko-KR') + '만';
  }
  function text(el, value) { if (el) { el.textContent = value; } }

  // 콤마 입력값 → 숫자
  function parseComma(str) {
    var digits = String(str == null ? '' : str).replace(/[^0-9]/g, '');
    return digits ? parseFloat(digits) : 0;
  }
  function numVal(el) {
    if (!el) { return 0; }
    if (el.classList.contains('num-input')) { return parseComma(el.value); }
    var v = parseFloat(el.value);
    return isFinite(v) ? v : 0;
  }

  // 콤마 포맷 + 커서 위치 보존
  function formatCommaInput(el) {
    var raw = el.value;
    var caret = el.selectionStart == null ? raw.length : el.selectionStart;
    var digitsBefore = raw.slice(0, caret).replace(/[^0-9]/g, '').length;
    var digits = raw.replace(/[^0-9]/g, '');
    if (digits.length > 12) { digits = digits.slice(0, 12); }
    digits = digits.replace(/^0+(?=\d)/, '');
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    if (formatted !== raw) { el.value = formatted; }
    if (document.activeElement === el) {
      var pos = 0;
      var count = 0;
      while (pos < formatted.length && count < digitsBefore) {
        if (formatted.charAt(pos) >= '0' && formatted.charAt(pos) <= '9') { count++; }
        pos++;
      }
      try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    }
    return digits ? parseFloat(digits) : 0;
  }

  var toastTimer = null;
  function showToast(msg) {
    var t = $('toast');
    if (!t) { return; }
    t.textContent = msg;
    t.hidden = false;
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  /* =====================================================================
   * 0. 링크 · 연락처 설정 반영
   * ===================================================================== */
  function initConfig() {
    // 연락처 이메일
    var mail = CONFIG.contactEmail;
    ['contact-email', 'contact-email-2'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.textContent = mail;
        el.setAttribute('href', 'mailto:' + mail);
      }
    });

    // 유료 상품 CTA — data-cta 키에 연결된 살아 있는 링크를 넣고, 없으면 스토어 루트로 보낸다 (빈 해시 링크·미연결 토스트 금지)
    qsa('[data-cta]').forEach(function (a) {
      var key = a.getAttribute('data-cta');
      if (key === 'upsell-inline') { return; } // 페이지 내 #product 이동
      var url = CONFIG.productLinks[key] || CONFIG.storeUrl;
      if (!url) { return; }
      a.setAttribute('href', url);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', key === 'kmong' ? 'noopener sponsored' : 'noopener');
    });

    // 제휴 링크
    qsa('[data-aff]').forEach(function (a) {
      var key = a.getAttribute('data-aff');
      var url = CONFIG.affiliateLinks[key];
      if (url) {
        a.setAttribute('href', url);
        a.setAttribute('rel', 'noopener sponsored');
      }
    });
  }

  /* =====================================================================
   * 1. 셀러 마진 계산기
   * ===================================================================== */
  function readSellerInput() {
    var taxEl = qs('input[name="seller-tax"]:checked');
    return {
      channelKey: $('seller-channel').value,
      feeRate: numVal($('seller-fee')) / 100,
      taxType: taxEl ? taxEl.value : 'simple',
      simpleTaxRate: numVal($('seller-simple-rate')) / 100,
      price: numVal($('seller-price')),
      qty: Math.max(1, Math.floor(numVal($('seller-qty')) || 1)),
      cost: numVal($('seller-cost')),
      packaging: numVal($('seller-packaging')),
      shipping: numVal($('seller-shipping')),
      adCost: numVal($('seller-ad')),
      targetMargin: numVal($('seller-target')) / 100
    };
  }

  function updateSeller() {
    var input = readSellerInput();
    var r = E.calcSeller(input);

    // KPI
    var profitEl = $('res-seller-profit');
    profitEl.textContent = won(r.netProfit);
    profitEl.classList.toggle('negative', r.netProfit < 0);
    text($('res-seller-profit-sub'), r.qty > 1 ? ('총 ' + r.qty + '개 기준 · 개당 ' + won(r.netProfit / r.qty)) : '정산예정액 − 원가 − 비용 − 부가세');

    var marginEl = $('res-seller-margin');
    marginEl.textContent = pct(r.marginRate, 1);
    marginEl.classList.toggle('negative', r.marginRate < 0);

    text($('res-seller-settlement'), won(r.settlement));
    text($('res-seller-fee-sub'), '마켓 수수료 ' + won(r.fee) + ' 차감 후');
    text($('res-seller-vat'), won(r.vat));
    text($('res-seller-vat-sub'), r.taxType === 'general' ? '일반과세 · 매출 ÷ 11' : ('간이과세 · 매출 × ' + pct(r.simpleTaxRate, 1)));
    text($('seller-qty-badge'), r.qty + '개 기준');

    // 안내/경고
    var alertEl = $('seller-alert');
    if (r.recommendedPrice === null) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '목표 마진율이 너무 높습니다. 수수료율 + 부가세율 + 목표 마진율의 합이 100%를 넘어 권장 판매가를 계산할 수 없습니다.';
    } else if (r.netProfit < 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '적자입니다. 손익분기 판매가는 ' + won(r.breakevenPrice) + '이며, 이 가격 이상으로 팔아야 순이익이 0원 이상이 됩니다.';
    } else {
      alertEl.hidden = true;
    }

    // 막대 그래프: 세그먼트 폭 = 각 금액 ÷ 매출
    var rev = r.revenue;
    function share(amount) { return rev > 0 ? Math.max(0, Math.min(1, amount / rev)) * 100 : 0; }
    var segValues = {
      cost: share(r.cost),
      packaging: share(r.packaging),
      shipping: share(r.shipping),
      ad: share(r.ad),
      fee: share(r.fee),
      vat: share(r.vat),
      profit: r.netProfit > 0 ? share(r.netProfit) : 0
    };
    qsa('#seller-bar .seg').forEach(function (seg) {
      var key = seg.getAttribute('data-seg');
      seg.style.width = segValues[key].toFixed(2) + '%';
    });
    qsa('#seller-legend [data-leg]').forEach(function (b) {
      var key = b.getAttribute('data-leg');
      var pctVal = key === 'profit' ? r.marginRate * 100 : share(r[key]);
      b.textContent = pctVal.toFixed(1) + '%';
    });
    text($('seller-bar-total'), won(r.revenue));
    $('seller-bar').setAttribute('aria-label', '판매가 ' + won(r.revenue) + ' 대비 원가 ' + pct(share(r.cost) / 100, 1) + ', 수수료 ' + pct(share(r.fee) / 100, 1) + ', 부가세 ' + pct(share(r.vat) / 100, 1) + ', 순이익 ' + pct(r.marginRate, 1));

    // 상세
    text($('res-seller-revenue'), won(r.revenue));
    text($('res-seller-fee-rate'), (r.feeRate * 100).toFixed(2).replace(/\.?0+$/, '') + '%');
    text($('res-seller-fee'), '−' + won(r.fee));
    text($('res-seller-cost'), '−' + won(r.cost));
    text($('res-seller-packaging'), '−' + won(r.packaging));
    text($('res-seller-shipping'), '−' + won(r.shipping));
    text($('res-seller-ad'), '−' + won(r.ad));
    text($('res-seller-vat2'), '−' + won(r.vat));
    text($('res-seller-totalcost'), won(r.totalCost));

    // 목표 판매가
    text($('res-seller-breakeven'), r.breakevenPrice === null ? '계산 불가' : won(r.breakevenPrice) + ' 이상');
    text($('res-seller-recommended'), r.recommendedPrice === null ? '계산 불가' : won(r.recommendedPrice));
    text($('res-seller-target-label'), pct(r.targetMargin, 0));

    // 정산 예정일
    var dateEl = $('res-seller-settlement-date');
    var orderDate = $('seller-orderdate').value;
    if (orderDate) {
      var d = new Date(orderDate + 'T00:00:00');
      if (!isNaN(d.getTime())) {
        d.setDate(d.getDate() + r.settlementDays);
        var days = ['일', '월', '화', '수', '목', '금', '토'];
        var label = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + days[d.getDay()] + ')';
        dateEl.textContent = '정산 예정일: ' + label + ' (' + r.channelName + ' 기준 주문일 + ' + r.settlementDays + '일)';
        dateEl.classList.remove('is-empty');
      }
    } else {
      dateEl.textContent = '정산 소요일: ' + r.channelName + ' 기준 약 ' + r.settlementDays + '일 (주문일을 입력하면 정산 예정일을 표시합니다)';
      dateEl.classList.add('is-empty');
    }
  }

  function initSeller() {
    var form = $('seller-form');
    if (!form) { return; }
    form.addEventListener('input', updateSeller);
    form.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t && t.id === 'seller-channel') {
        var ch = E.getChannel(t.value);
        $('seller-fee').value = (ch.fee * 100).toFixed(2).replace(/\.?0+$/, '');
        text($('seller-channel-note'), ch.note);
      }
      if (t && t.name === 'seller-tax') {
        var wrap = $('seller-simple-wrap');
        var isSimple = t.value === 'simple';
        wrap.style.opacity = isSimple ? '1' : '0.45';
        $('seller-simple-rate').disabled = !isSimple;
      }
      updateSeller();
    });
    updateSeller();
  }

  /* =====================================================================
   * 2. 연말정산 계산기
   * ===================================================================== */
  function readYearEndInput() {
    return {
      gross: numVal($('ye-gross')),
      dependents: Math.max(0, Math.floor(numVal($('ye-dependents')) || 0)),
      children: Math.max(0, Math.floor(numVal($('ye-children')) || 0)),
      credit: numVal($('ye-credit')),
      checkCard: numVal($('ye-check')),
      marketTransit: numVal($('ye-mt')),
      culture: numVal($('ye-culture')),
      pension: numVal($('ye-pension')),
      irp: numVal($('ye-irp')),
      donation: numVal($('ye-donation'))
    };
  }

  function updateYearEnd() {
    var input = readYearEndInput();
    var r = E.calcYearEnd(input);

    // KPI
    text($('res-ye-total-saving'), won(r.estimatedTotalSaving));
    text($('res-ye-deduction'), won(r.cardDeduction));
    text($('res-ye-deduction-sub'), '기본 ' + won(r.basePart) + ' + 추가 ' + won(r.extraPart));
    text($('res-ye-credit-total'), won(r.taxCreditWithLocal));
    text($('res-ye-credit-national'), won(r.taxCreditNational));
    text($('res-ye-marginal'), pct(r.marginalRateWithLocal, 1));
    text($('res-ye-deduction2'), won(r.cardDeduction));
    text($('res-ye-deduction-saving'), '약 ' + won(r.cardDeductionSaving));

    // 문턱 상태
    var stateEl = $('res-ye-state');
    var fillEl = $('ye-progress-fill');
    var threshold = r.threshold;
    if (r.gross <= 0) {
      stateEl.textContent = '총급여를 입력하세요';
      stateEl.className = 'status-badge';
      fillEl.style.width = '0%';
      fillEl.classList.remove('pass');
    } else if (r.passed) {
      stateEl.textContent = '✓ 25% 문턱 통과';
      stateEl.className = 'status-badge pass';
      fillEl.style.width = '100%';
      fillEl.classList.add('pass');
    } else {
      stateEl.textContent = won(r.shortfall) + ' 부족';
      stateEl.className = 'status-badge fail';
      fillEl.style.width = (threshold > 0 ? Math.min(100, (r.totalSpend / threshold) * 100) : 0).toFixed(1) + '%';
      fillEl.classList.remove('pass');
    }

    text($('res-ye-threshold'), won(r.threshold));
    text($('res-ye-total-spend'), won(r.totalSpend));
    if (r.gross <= 0) {
      text($('res-ye-threshold-note'), '총급여를 입력하면 최저사용금액(25%)을 계산합니다.');
    } else if (r.passed) {
      text($('res-ye-threshold-note'), '사용액 합계 ' + won(r.totalSpend) + ' · 문턱을 ' + won(r.exceeded) + ' 넘었습니다 (' + (threshold > 0 ? Math.round(r.totalSpend / threshold * 100) : 0) + '%)');
    } else {
      text($('res-ye-threshold-note'), '사용액 합계 ' + won(r.totalSpend) + ' · 문턱까지 ' + won(r.shortfall) + ' 남았습니다 (' + (threshold > 0 ? Math.round(r.totalSpend / threshold * 100) : 0) + '%)');
    }

    text($('res-ye-gap'), r.passed ? ('+' + won(r.exceeded) + ' 초과') : ('−' + won(r.shortfall) + ' 부족'));
    text($('res-ye-after-threshold'), won(r.afterThreshold));
    text($('res-ye-base-limit'), manwon(r.baseLimit) + '원');
    text($('res-ye-base-part'), won(r.basePart));
    text($('res-ye-extra-limit'), '한도 ' + manwon(r.extraLimit));
    text($('res-ye-extra-part'), won(r.extraPart));

    // 추가 결제 시뮬레이션
    var addAmount = numVal($('ye-add-amount'));
    var methodEl = $('ye-add-method');
    var method = methodEl ? methodEl.value : 'check';
    var labels = { check: '체크카드·현금영수증(30%)', marketTransit: '전통시장·대중교통(40%)', credit: '신용카드(15%)' };
    var sim = E.simulateExtraSpend(input, addAmount, method);
    var desc;
    if (r.gross <= 0) {
      desc = '총급여와 카드 사용액을 입력하면 추가 결제 시 절세액을 계산합니다.';
    } else if (addAmount <= 0) {
      desc = '추가 결제액을 입력하면 예상 절세액을 계산합니다.';
    } else if (!r.passed) {
      desc = '문턱까지 ' + won(r.shortfall) + ' 부족합니다. ' + labels[method] + '로 ' + won(addAmount) + '을 더 결제하면 사용액이 문턱을 넘어 이만큼 절세됩니다.';
    } else {
      desc = labels[method] + '로 ' + won(addAmount) + '을 더 결제하면 소득공제가 이만큼 늘어납니다. (남은 한도에 따라 실제 증가분은 달라질 수 있음)';
    }
    text($('res-ye-add-desc'), desc);
    text($('res-ye-add-deduction'), wonSigned(sim.deltaDeduction));
    var addSavingEl = $('res-ye-add-saving');
    addSavingEl.textContent = wonSigned(sim.deltaSaving);
    addSavingEl.className = sim.deltaSaving > 0 ? 'pos' : '';

    // 세액공제 내역
    text($('res-ye-pension-rate'), pct(r.pensionRate, 0));
    text($('res-ye-pension-base'), won(r.pensionCreditBase));
    text($('res-ye-pension-credit'), won(r.pensionCredit));
    text($('res-ye-donation-base'), won(r.donationEligible));
    text($('res-ye-donation-credit'), won(r.donationCredit));
    text($('res-ye-credit-total2'), won(r.taxCreditWithLocal));

    var noteText;
    if (r.gross <= 0) {
      noteText = '연금저축 600만 원 · IRP 합산 900만 원 한도. 총급여 5,500만 원 이하 15% / 초과 12%.';
    } else if (r.pensionHeadroom > 0) {
      var extraSaving = Math.round(r.pensionHeadroom * r.pensionRate * 1.1);
      noteText = '연금계좌 한도 여력 ' + won(r.pensionHeadroom) + ' — 끝까지 채우면 세액공제 약 ' + won(extraSaving) + ' 추가 (지방세 포함, 산출세액 한도 내).';
    } else {
      noteText = '연금계좌 세액공제 한도(900만 원)를 모두 채웠습니다.';
    }
    if (r.donationCapApplied) {
      noteText += ' 기부금은 소득금액의 30% 한도(' + won(r.donationLimit) + ')까지만 공제됩니다.';
    }
    text($('res-ye-pension-headroom-note'), noteText);
  }

  function initYearEnd() {
    var form = $('yearend-form');
    if (!form) { return; }
    form.addEventListener('input', updateYearEnd);
    form.addEventListener('change', updateYearEnd);
    updateYearEnd();
  }

  /* =====================================================================
   * 3. 연봉 실수령액 계산기
   * ===================================================================== */
  function readSalaryInput() {
    var yearEl = qs('input[name="salary-year"]:checked');
    return {
      year: yearEl ? yearEl.value : '2026',
      annualSalary: numVal($('sal-annual')),
      nontaxable: numVal($('sal-nontaxable')),
      dependents: Math.max(0, Math.floor(numVal($('sal-dependents')) || 0))
    };
  }

  function updateSalary() {
    var input = readSalaryInput();
    var cmp = E.calcSalaryCompare(input);
    var r = input.year === '2027' ? cmp.y2027 : cmp.y2026;
    var other = input.year === '2027' ? cmp.y2026 : cmp.y2027;
    var diff = cmp.diffMonthly; // 2027 − 2026

    text($('res-sal-monthly'), won(r.monthlyNet));
    text($('res-sal-takehome-rate'), '연봉의 ' + pct(r.takeHomeRate, 1) + ' · 세전 월 ' + won(r.annualSalary / 12));
    text($('res-sal-annual-net'), won(r.annualNet));
    text($('res-sal-annual-total'), '세전 연봉 ' + won(r.annualSalary));
    text($('sal-year-badge'), input.year + '년 기준');

    // 비교 배너
    var diffEl = $('res-sal-diff');
    var diffWord = diff < 0 ? '줄어듭니다' : (diff > 0 ? '늘어납니다' : '같습니다');
    var msg;
    if (diff === 0) {
      msg = '2026년과 2027년 실수령액이 같습니다.';
    } else if (input.year === '2026') {
      msg = '2027년에는 같은 연봉 기준 월 ' + wonSigned(diff) + ' (연 ' + wonSigned(cmp.diffAnnual) + ') ' + diffWord + '.';
    } else {
      msg = '2026년과 비교하면 월 ' + wonSigned(diff) + ' (연 ' + wonSigned(cmp.diffAnnual) + ') ' + diffWord + '.';
    }
    diffEl.textContent = msg;

    // 구성 막대
    var netRate = r.annualSalary > 0 ? Math.max(0, Math.min(1, r.annualNet / r.annualSalary)) : 0;
    var dedRate = 1 - netRate;
    $('sal-seg-net').style.width = (netRate * 100).toFixed(2) + '%';
    $('sal-seg-ded').style.width = (dedRate * 100).toFixed(2) + '%';
    text($('sal-bar-total'), pct(netRate, 1) + ' 실수령');
    text($('sal-leg-net'), pct(netRate, 1));
    text($('sal-leg-ded'), pct(dedRate, 1));

    // 월 공제 내역
    var mTax = Math.round(r.incomeTax / 12);
    var mLocal = Math.round(r.localTax / 12);
    text($('res-sal-pension'), '−' + won(r.monthly.pension));
    text($('res-sal-health'), '−' + won(r.monthly.health));
    text($('res-sal-ltc'), '−' + won(r.monthly.ltc));
    text($('res-sal-employment'), '−' + won(r.monthly.employment));
    text($('res-sal-income-tax'), '−' + won(mTax));
    text($('res-sal-local-tax'), '−' + won(mLocal));
    text($('res-sal-monthly-ded'), '−' + won(Math.round(r.totalDeductions / 12)));

    // 요율 칩
    text($('res-sal-pension-rate'), (r.rates.pension * 100).toFixed(2).replace(/\.?0+$/, '') + '%');
    text($('res-sal-ltc-rate'), (r.rates.ltc * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%');
    text($('res-sal-emp-rate'), (r.rates.employment * 100).toFixed(1).replace(/\.0$/, '') + '%');

    // 연간 세금 계산 과정
    text($('res-sal-taxable'), won(r.taxable));
    text($('res-sal-earned-ded'), '−' + won(r.earnedIncomeDeduction));
    text($('res-sal-basic-ded'), '−' + won(r.basicDeduction));
    text($('res-sal-pension-ded'), '−' + won(r.pension));
    text($('res-sal-tax-base'), won(r.taxableIncome));
    text($('res-sal-computed-tax'), won(r.computedTax));
    text($('res-sal-work-credit'), '−' + won(r.workTaxCredit));
    text($('res-sal-std-credit'), '−' + won(r.standardCredit));
    text($('res-sal-year-tax'), won(r.incomeTax));

    void other;

    // 연도 설명
    var noteEl = $('sal-year-note');
    if (input.year === '2027') {
      noteEl.textContent = '2027년 요율: 국민연금 5.0% · 건강 3.595%(동결) · 장기요양 0.4997% · 고용 1.0%(인상안 · 시행령 개정 전)';
    } else {
      noteEl.textContent = '2026년 요율: 국민연금 4.75% · 건강 3.595% · 장기요양 0.4724% · 고용 0.9%';
    }
  }

  function initSalary() {
    var form = $('salary-form');
    if (!form) { return; }
    form.addEventListener('input', updateSalary);
    form.addEventListener('change', updateSalary);

    qsa('.quick-btn[data-annual]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-annual'));
        var el = $('sal-annual');
        el.value = Number(v).toLocaleString('ko-KR');
        updateSalary();
      });
    });

    updateSalary();
  }

  /* =====================================================================
   * 4. 퇴직금 · 주휴수당 계산기
   * ===================================================================== */
  var LOAN_LABEL = { equalPayment: '원리금균등', equalPrincipal: '원금균등', bullet: '만기일시' };

  function daysInclusive(startStr, endStr) {
    if (!startStr || !endStr) { return 0; }
    var s = Date.parse(startStr + 'T00:00:00Z');
    var e = Date.parse(endStr + 'T00:00:00Z');
    if (!isFinite(s) || !isFinite(e) || e < s) { return 0; }
    return Math.floor((e - s) / 86400000) + 1;
  }

  function updateSeverance() {
    var modeEl = qs('input[name="sev-mode"]:checked');
    var mode = modeEl ? modeEl.value : 'severance';
    qsa('[data-sev-panel]').forEach(function (el) {
      el.hidden = el.getAttribute('data-sev-panel') !== mode;
    });

    // --- 퇴직금 ---
    var days = daysInclusive($('sev-start').value, $('sev-end').value);
    var pay = numVal($('sev-pay'));
    var periodDays = numVal($('sev-days3m'));
    var r = E.calcSeverance({ serviceDays: days, threeMonthPay: pay, threeMonthDays: periodDays });

    text($('res-sev-amount'), won(r.severance));
    text($('res-sev-amount-sub'), r.eligible
      ? ('1일 평균임금 ' + won(r.avgDailyWage) + ' × 30일 × ' + r.serviceYears.toFixed(2) + '년')
      : '계속근로 1년 미만 — 법정 퇴직금 없음');
    text($('res-sev-avg'), won(r.avgDailyWage));
    text($('res-sev-days'), nf(r.serviceDays) + '일');
    text($('res-sev-years'), r.serviceYears.toFixed(2) + '년');
    text($('res-sev-pay'), won(r.threeMonthPay));
    text($('res-sev-days3m-out'), nf(r.threeMonthDays) + '일');
    text($('res-sev-avg2'), won(r.avgDailyWage));
    text($('res-sev-years2'), nf(r.serviceDays) + '일 ÷ 365 = ' + r.serviceYears.toFixed(2) + '년');
    text($('res-sev-amount2'), won(r.severance));

    var sevAlert = $('sev-alert');
    if (days <= 0) {
      sevAlert.hidden = false;
      sevAlert.className = 'alert error';
      sevAlert.textContent = '입사일과 퇴사일을 확인하세요. 퇴사일이 입사일보다 빠르면 계산할 수 없습니다.';
    } else if (periodDays <= 0) {
      sevAlert.hidden = false;
      sevAlert.className = 'alert error';
      sevAlert.textContent = '최근 3개월 일수를 1 이상으로 입력하세요.';
    } else if (!r.eligible) {
      sevAlert.hidden = false;
      sevAlert.className = 'alert';
      sevAlert.textContent = '근속일수 ' + nf(r.serviceDays) + '일로 1년(365일) 미만입니다. 근로자퇴직급여보장법상 법정 퇴직금 지급 대상이 아닙니다.';
    } else {
      sevAlert.hidden = true;
    }

    // --- 주휴수당 ---
    var w = E.calcWeeklyAllowance({ hourlyWage: numVal($('wk-wage')), weeklyHours: numVal($('wk-hours')) });
    text($('res-wk-weekly'), won(w.weeklyAllowance));
    text($('res-wk-monthly'), won(w.monthlyAllowance));
    text($('res-wk-annual'), won(w.annualAllowance));
    text($('res-wk-eligible'), w.eligible ? '지급 대상' : '대상 아님');
    var eligEl = $('res-wk-eligible');
    eligEl.classList.toggle('negative', !w.eligible);
    text($('res-wk-wage'), won(w.hourlyWage));
    text($('res-wk-hours'), nf(w.weeklyHours) + '시간');
    text($('res-wk-capped'), nf(w.cappedHours) + '시간');
    text($('res-wk-formula'), w.eligible
      ? (nf(w.cappedHours) + ' ÷ 40 × 8시간 × ' + won(w.hourlyWage) + ' = ' + won(w.weeklyAllowance))
      : '주 15시간 미만은 주휴수당이 발생하지 않습니다.');
    text($('res-wk-eligible2'), w.eligible ? '지급 대상 (주 15시간 이상)' : '지급 대상 아님 (주 15시간 미만)');

    var wkAlert = $('wk-alert');
    if (!w.eligible) {
      wkAlert.hidden = false;
      wkAlert.className = 'alert';
      wkAlert.textContent = '1주 소정근로시간이 15시간 미만(' + nf(w.weeklyHours) + '시간)이면 주휴수당 지급 대상이 아닙니다.';
    } else {
      wkAlert.hidden = true;
    }
  }

  function initSeverance() {
    var form = $('severance-form');
    if (!form) { return; }
    form.addEventListener('input', updateSeverance);
    form.addEventListener('change', updateSeverance);
    qsa('.quick-btn[data-weekly-hours]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('wk-hours').value = btn.getAttribute('data-weekly-hours');
        updateSeverance();
      });
    });
    updateSeverance();
  }

  /* =====================================================================
   * 5. 대출 이자 · 원리금 상환 계산기
   * ===================================================================== */
  function readLoanInput() {
    var mEl = qs('input[name="loan-method"]:checked');
    var months = Math.floor(numVal($('loan-months')));
    if (months > 600) { months = 600; }
    return {
      principal: numVal($('loan-principal')),
      annualRate: numVal($('loan-rate')) / 100,
      months: months,
      method: mEl ? mEl.value : 'equalPayment'
    };
  }

  function updateLoan() {
    var input = readLoanInput();
    var r = E.calcLoan(input);
    var label = LOAN_LABEL[r.method];
    text($('loan-method-badge'), label);

    var alertEl = $('loan-alert');
    var valid = r.months >= 1 && r.principal > 0;
    if (!valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '대출 원금(1원 이상)과 상환 기간(1개월 이상)을 입력하세요.';
    } else {
      alertEl.hidden = true;
    }

    // KPI
    if (valid) {
      var nameEl = $('res-loan-monthly-name');
      var showMonthly;
      if (r.method === 'equalPayment') {
        nameEl.textContent = '월 상환액';
        showMonthly = r.monthlyPayment;
        text($('res-loan-monthly-sub'), '매월 동일 · ' + nf(r.months) + '개월');
      } else if (r.method === 'equalPrincipal') {
        nameEl.textContent = '첫 달 상환액';
        showMonthly = r.firstPayment;
        text($('res-loan-monthly-sub'), '매월 원금 ' + won(r.principal / r.months) + '씩 상환 → 납입액 감소');
      } else {
        nameEl.textContent = '월 이자';
        showMonthly = r.monthlyPayment;
        text($('res-loan-monthly-sub'), '만기(' + nf(r.months) + '개월)에 원금 ' + won(r.principal) + ' 일시 상환');
      }
      text($('res-loan-monthly'), won(showMonthly));
      text($('res-loan-interest'), won(r.totalInterest));
      text($('res-loan-interest-sub'), '원금의 ' + pct(r.principal > 0 ? r.totalInterest / r.principal : 0, 1));
      text($('res-loan-total'), won(r.totalPayment));
      text($('res-loan-last'), won(r.lastPayment));
      text($('res-loan-last-sub'), '첫 달 ' + won(r.firstPayment));
    } else {
      text($('res-loan-monthly-name'), '월 상환액');
      text($('res-loan-monthly'), '0원');
      text($('res-loan-monthly-sub'), '—');
      text($('res-loan-interest'), '0원');
      text($('res-loan-interest-sub'), '—');
      text($('res-loan-total'), '0원');
      text($('res-loan-last'), '0원');
      text($('res-loan-last-sub'), '—');
    }

    // 상환 방식 3종 비교표
    var keys = ['equalPayment', 'equalPrincipal', 'bullet'];
    var rows = [];
    if (valid && r.methods && r.methods.equalPayment) {
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var m = r.methods[key];
        rows.push('<tr data-loan-row="' + key + '"' + (key === r.method ? ' class="is-active"' : '') + '>' +
          '<td>' + LOAN_LABEL[key] + (key === r.method ? ' ✓' : '') + '</td>' +
          '<td>' + won(m.firstPayment) + '</td>' +
          '<td>' + won(m.lastPayment) + '</td>' +
          '<td>' + won(m.totalInterest) + '</td>' +
          '<td>' + won(m.totalPayment) + '</td></tr>');
      }
    } else {
      rows.push('<tr><td colspan="5">입력값을 확인하세요.</td></tr>');
    }
    $('loan-compare-body').innerHTML = rows.join('');

    // 상환 요약표
    text($('loan-schedule-unit'), r.scheduleUnit === 'month' ? '월별' : '연차별');
    text($('loan-schedule-period'), r.scheduleUnit === 'month' ? '회차' : '연차');
    var srows = [];
    if (valid) {
      for (var s = 0; s < r.schedule.length; s++) {
        var row = r.schedule[s];
        srows.push('<tr><td>' + row.period + (r.scheduleUnit === 'month' ? '회차' : '년차') + '</td>' +
          '<td>' + won(row.payment) + '</td>' +
          '<td>' + won(row.interest) + '</td>' +
          '<td>' + won(row.principal) + '</td>' +
          '<td>' + won(row.balance) + '</td></tr>');
      }
    } else {
      srows.push('<tr><td colspan="5">입력값을 확인하세요.</td></tr>');
    }
    $('loan-schedule-body').innerHTML = srows.join('');
  }

  function initLoan() {
    var form = $('loan-form');
    if (!form) { return; }
    form.addEventListener('input', updateLoan);
    form.addEventListener('change', updateLoan);
    qsa('.quick-btn[data-loan-months]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('loan-months').value = btn.getAttribute('data-loan-months');
        updateLoan();
      });
    });
    updateLoan();
  }

  /* =====================================================================
   * 6. 적금 · 복리 · 배당 세후 계산기
   * ===================================================================== */
  function readSavingsInput() {
    var mEl = qs('input[name="sav-mode"]:checked');
    var mode = mEl ? mEl.value : 'installment';
    var months = Math.floor(numVal($('sav-months')));
    if (months > 600) { months = 600; }
    return {
      mode: mode,
      monthly: numVal($('sav-monthly')),
      principal: numVal($('sav-principal')),
      annualRate: numVal($('sav-rate')) / 100,
      months: months,
      compound: $('sav-compound') ? $('sav-compound').value : 'annual',
      reinvest: $('sav-reinvest') ? $('sav-reinvest').value !== 'cash' : true,
      isaExempt: numVal($('sav-isa-exempt'))
    };
  }

  function updateSavings() {
    var input = readSavingsInput();
    var r = E.calcSavings(input);

    // 모드별 입력 표시
    $('sav-monthly-wrap').hidden = r.mode !== 'installment';
    $('sav-principal-wrap').hidden = r.mode === 'installment';
    $('sav-compound-wrap').hidden = r.mode !== 'lump';
    $('sav-reinvest-wrap').hidden = r.mode !== 'dividend';
    text($('sav-principal-label'), r.mode === 'dividend' ? '투자 원금 (원)' : '원금 (원)');
    text($('sav-rate-label'), r.mode === 'dividend' ? '연 배당수익률 (%)' : '연 이율 (%)');

    var modeLabel = r.mode === 'installment' ? '적금' : (r.mode === 'lump' ? '예금·복리' : '배당');
    text($('sav-mode-badge'), modeLabel + ' · ' + nf(r.months) + '개월');

    // KPI
    text($('res-sav-kpi-total'), won(r.isa.netTotal));
    text($('res-sav-kpi-total-sub'), '원금 ' + won(r.invest) + ' + 세후 수익 ' + won(r.isa.netIncome));
    text($('res-sav-kpi-gross'), won(r.grossIncome));
    text($('res-sav-kpi-gross-sub'), '세전 수익률 ' + pct(r.grossYield, 2));
    text($('res-sav-kpi-tax'), won(r.isa.tax));
    text($('res-sav-kpi-saving'), won(r.isaSaving));

    // 과세 방식 3종 비교표
    text($('res-sav-general-tax'), won(r.general.tax));
    text($('res-sav-general-net'), won(r.general.netIncome));
    text($('res-sav-general-total'), won(r.general.netTotal));
    text($('res-sav-general-yield'), pct(r.general.netYield, 2));
    text($('res-sav-isa-tax'), won(r.isa.tax));
    text($('res-sav-isa-net'), won(r.isa.netIncome));
    text($('res-sav-isa-total'), won(r.isa.netTotal));
    text($('res-sav-isa-yield'), pct(r.isa.netYield, 2));
    text($('res-sav-exempt-tax'), won(r.exempt.tax));
    text($('res-sav-exempt-net'), won(r.exempt.netIncome));
    text($('res-sav-exempt-total'), won(r.exempt.netTotal));
    text($('res-sav-exempt-yield'), pct(r.exempt.netYield, 2));

    // 상세 내역
    text($('res-sav-invest'), won(r.invest));
    text($('res-sav-gross-income'), won(r.grossIncome));
    text($('res-sav-gross-total'), won(r.grossTotal));
    text($('res-sav-general-tax2'), won(r.general.tax));
    text($('res-sav-isa-exempt-chip'), '한도 ' + manwon(r.isaExempt) + '원');
    text($('res-sav-isa-exempt'), won(r.isa.exemptAmount));
    text($('res-sav-isa-taxable'), won(r.isa.taxableIncome));
    text($('res-sav-isa-total2'), won(r.isa.netTotal));

    var alertEl = $('sav-alert');
    var needBase = r.mode === 'installment' ? input.monthly : input.principal;
    if (r.months < 1 || needBase <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = r.mode === 'installment'
        ? '월 납입액(1원 이상)과 기간(1개월 이상)을 입력하세요.'
        : '원금(1원 이상)과 기간(1개월 이상)을 입력하세요.';
    } else {
      alertEl.hidden = true;
    }
  }

  function initSavings() {
    var form = $('savings-form');
    if (!form) { return; }
    form.addEventListener('input', updateSavings);
    form.addEventListener('change', updateSavings);
    qsa('.quick-btn[data-sav-months]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('sav-months').value = btn.getAttribute('data-sav-months');
        updateSavings();
      });
    });
    updateSavings();
  }

  /* =====================================================================
   * 7. 주택 청약 가점 계산기
   * ===================================================================== */
  function formatYearsKo(years) {
    var m = Math.round((years || 0) * 12);
    if (m <= 0) { return '0년'; }
    var y = Math.floor(m / 12);
    var r = m % 12;
    if (y === 0) { return r + '개월'; }
    return r === 0 ? (y + '년') : (y + '년 ' + r + '개월');
  }

  function shortWon(n) {
    if (n >= 100000000) {
      var e = Math.round((n / 100000000) * 10) / 10;
      return e.toLocaleString('ko-KR') + '억 원';
    }
    if (n >= 10000) { return Math.round(n / 10000).toLocaleString('ko-KR') + '만 원'; }
    return won(n);
  }

  function readHousingInput() {
    return {
      noHouseYears: numVal($('hs-nohouse-years')),
      dependents: Math.floor(numVal($('hs-dependents')) || 0),
      accountYears: numVal($('hs-account-years')),
      spouseAccountYears: numVal($('hs-spouse-years'))
    };
  }

  function updateHousing() {
    var input = readHousingInput();
    var r = E.calcHousingScore(input);

    var noHouseLabel = r.noHouseYears <= 0 ? '0년(미산정·유주택)' : formatYearsKo(r.noHouseYears);
    var accountLabel = r.accountYears <= 0 ? '미가입' : formatYearsKo(r.accountYears);
    var spouseLabel = r.spouseAccountYears <= 0 ? '배우자 없음·미가입' : formatYearsKo(r.spouseAccountYears);

    text($('res-hs-total'), r.totalScore + '점');
    text($('hs-badge'), '총 ' + r.totalScore + '점 / ' + r.maxScore + '점');
    text($('res-hs-nohouse'), r.noHouseScore + '점');
    text($('res-hs-nohouse-sub'), noHouseLabel + ' · 최대 32점');
    text($('res-hs-dependents'), r.dependentsScore + '점');
    text($('res-hs-dependents-sub'), '부양가족 ' + r.dependents + '명 · 최대 35점');
    text($('res-hs-account'), r.accountScore + '점');
    text($('res-hs-account-sub'), '본인 ' + accountLabel + ' · 최대 17점');

    text($('res-hs-nohouse-detail'), noHouseLabel + ' → ' + r.noHouseScore + '점 / 32점');
    text($('res-hs-dependents-detail'), r.dependents + '명 → ' + r.dependentsScore + '점 / 35점');
    text($('res-hs-own-detail'), accountLabel + ' → ' + r.ownAccountScore + '점');
    text($('res-hs-spouse-detail'), r.spouseAccountYears <= 0 ? '배우자 없음·미가입 → 0점' : (spouseLabel + '의 50% → ' + r.spouseAccountScore + '점'));
    text($('res-hs-total-detail'), r.totalScore + '점 / ' + r.maxScore + '점');

    var alertEl = $('hs-alert');
    if (r.noHouseYears <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '무주택기간을 0점(만 30세 미만 미혼 또는 주택 소유 세대)으로 계산했습니다. 만 30세 전에 혼인했다면 혼인신고일부터의 기간을 입력하세요.';
    } else {
      alertEl.hidden = true;
    }
  }

  function initHousing() {
    var form = $('housing-form');
    if (!form) { return; }
    form.addEventListener('input', updateHousing);
    form.addEventListener('change', updateHousing);
    qsa('.quick-btn[data-hs-nohouse]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('hs-nohouse-years').value = btn.getAttribute('data-hs-nohouse');
        updateHousing();
      });
    });
    qsa('.quick-btn[data-hs-dependents]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('hs-dependents').value = btn.getAttribute('data-hs-dependents');
        updateHousing();
      });
    });
    qsa('.quick-btn[data-hs-account]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('hs-account-years').value = btn.getAttribute('data-hs-account');
        updateHousing();
      });
    });
    updateHousing();
  }

  /* =====================================================================
   * 8. 자동차 취득세 · 할부 월납입금 계산기
   * ===================================================================== */
  var AUTO_LABEL = {
    passenger: '승용차',
    compact: '경차',
    eco: '전기·수소차',
    van_truck: '승합·화물차',
    business: '영업용'
  };

  function readAutoInput() {
    return {
      price: numVal($('auto-price')),
      carType: $('auto-type').value,
      downPayment: numVal($('auto-down')),
      annualRate: numVal($('auto-rate')) / 100,
      months: Math.floor(numVal($('auto-months')))
    };
  }

  function updateAuto() {
    var input = readAutoInput();
    var r = E.calcAutoTax(input);

    text($('auto-badge'), AUTO_LABEL[r.carType] + ' · 취득세 ' + (r.rate * 100).toFixed(0) + '%');

    text($('res-auto-tax'), won(r.acquisitionTax));
    text($('res-auto-tax-sub'), r.reduction > 0
      ? ('산출 ' + won(r.grossTax) + ' − 감면 ' + won(r.reduction))
      : ('과세표준 × ' + (r.rate * 100).toFixed(0) + '%'));
    text($('res-auto-monthly'), won(r.monthlyPayment));
    text($('res-auto-monthly-sub'), nf(r.months) + '개월 · 원리금균등 상환');
    text($('res-auto-interest'), won(r.totalInterest));
    text($('res-auto-interest-sub'), '할부 원금의 ' + pct(r.installmentPrincipal > 0 ? r.totalInterest / r.installmentPrincipal : 0, 1));
    text($('res-auto-upfront'), won(r.upfrontCost));
    text($('res-auto-upfront-sub'), '선수금 ' + won(r.downPayment) + ' + 취득세 ' + won(r.acquisitionTax));

    text($('res-auto-price'), won(r.price));
    text($('res-auto-base'), won(r.taxBase) + ' (부가세 제외)');
    text($('res-auto-rate'), (r.rate * 100).toFixed(0) + '%' + (r.reductionCap > 0 ? ' · 감면 한도 ' + shortWon(r.reductionCap) : ''));
    text($('res-auto-tax-gross'), won(r.grossTax));
    text($('res-auto-reduction'), r.reduction > 0 ? '−' + won(r.reduction) : '0원');
    text($('res-auto-tax2'), won(r.acquisitionTax));
    text($('res-auto-down'), won(r.downPayment));
    text($('res-auto-principal'), won(r.installmentPrincipal));
    text($('res-auto-monthly2'), won(r.monthlyPayment) + ' × ' + nf(r.months) + '개월');
    text($('res-auto-interest2'), won(r.totalInterest));
    text($('res-auto-total'), won(r.totalPayment));
    text($('res-auto-outlay'), won(r.totalOutlay));

    var alertEl = $('auto-alert');
    if (r.price <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '차량 가격(부가세 포함 출고가)을 1원 이상 입력하세요.';
    } else if (r.downPayment > r.price) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '선수금이 차량가보다 큽니다. 할부 원금이 0원으로 계산됩니다.';
    } else if (r.months < 1) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '할부 기간을 1개월 이상 입력하세요.';
    } else {
      alertEl.hidden = true;
    }
  }

  function initAuto() {
    var form = $('auto-form');
    if (!form) { return; }
    form.addEventListener('input', updateAuto);
    form.addEventListener('change', updateAuto);
    qsa('.quick-btn[data-auto-price]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-auto-price'));
        $('auto-price').value = Number(v).toLocaleString('ko-KR');
        updateAuto();
      });
    });
    qsa('.quick-btn[data-auto-months]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('auto-months').value = btn.getAttribute('data-auto-months');
        updateAuto();
      });
    });
    updateAuto();
  }

  /* =====================================================================
   * 9. 증여세 간이 계산기
   * ===================================================================== */
  function readGiftInput() {
    return {
      relation: $('gift-relation').value,
      giftAmount: numVal($('gift-amount'))
    };
  }

  function updateGift() {
    var input = readGiftInput();
    var r = E.calcGiftTax(input);

    text($('gift-badge'), r.relationName.split(' (')[0] + ' · 공제 ' + (r.deductionLimit > 0 ? shortWon(r.deductionLimit) : '없음'));

    text($('res-gift-payable'), won(r.payableTax));
    if (r.payableTax > 0) {
      text($('res-gift-payable-sub'), '실효세율 ' + pct(r.effectiveRate, 2) + ' · 신고세액공제 반영');
    } else if (r.belowMinimum) {
      text($('res-gift-payable-sub'), '과세표준 50만 원 미만 — 증여세 미부과');
    } else if (r.giftAmount > 0) {
      text($('res-gift-payable-sub'), '증여재산공제 한도 이내 — 증여세 0원');
    } else {
      text($('res-gift-payable-sub'), '증여가액을 입력하세요');
    }
    text($('res-gift-taxable'), won(r.taxable));
    text($('res-gift-taxable-sub'), '증여가액 − 증여재산공제');
    text($('res-gift-computed'), won(r.computedTax));
    text($('res-gift-computed-sub'), '세율 ' + pct(r.appliedRate, 0) + ' − 누진공제 ' + won(r.progressiveDeduction));
    text($('res-gift-credit'), won(r.filingCredit));
    text($('res-gift-credit-sub'), '산출세액 × 3% (기한 내 신고)');

    text($('res-gift-amount'), won(r.giftAmount));
    text($('res-gift-deduction-limit'), shortWon(r.deductionLimit));
    text($('res-gift-deduction'), r.deduction > 0 ? '−' + won(r.deduction) : '0원');
    text($('res-gift-taxable2'), won(r.taxable));
    text($('res-gift-rate'), pct(r.appliedRate, 0));
    text($('res-gift-progressive'), r.progressiveDeduction > 0 ? '−' + won(r.progressiveDeduction) : '0원');
    text($('res-gift-computed2'), won(r.computedTax));
    text($('res-gift-credit2'), r.filingCredit > 0 ? '−' + won(r.filingCredit) : '0원');
    text($('res-gift-payable2'), won(r.payableTax));
    text($('res-gift-effective'), pct(r.effectiveRate, 2));

    var alertEl = $('gift-alert');
    if (r.giftAmount <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '증여가액을 1원 이상 입력하세요.';
    } else if (r.belowMinimum) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '과세표준이 50만 원 미만(' + won(r.taxable) + ')이어서 증여세를 부과하지 않습니다.';
    } else if (r.taxable <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '증여재산공제 한도(' + shortWon(r.deductionLimit) + ') 이내로 증여세가 0원입니다.';
    } else {
      alertEl.hidden = true;
    }
  }

  function initGift() {
    var form = $('gift-form');
    if (!form) { return; }
    form.addEventListener('input', updateGift);
    form.addEventListener('change', updateGift);
    qsa('.quick-btn[data-gift-amount]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-gift-amount'));
        $('gift-amount').value = Number(v).toLocaleString('ko-KR');
        updateGift();
      });
    });
    updateGift();
  }

  /* =====================================================================
   * 10. 실업급여(구직급여) 모의 계산기
   * ===================================================================== */
  var UNEMP_BASIS = {
    cap: '상한 적용',
    floor: '하한 적용',
    rate: '기초일액 60% 적용',
    none: '입력 필요'
  };

  function yearsLabel(y) {
    var v = Math.round((y || 0) * 10) / 10;
    return v.toLocaleString('ko-KR') + '년';
  }

  function readUnemploymentInput() {
    var aEl = qs('input[name="unemp-age"]:checked');
    var yEl = qs('input[name="unemp-year"]:checked');
    return {
      year: yEl ? yEl.value : '2026',
      dailyWage: numVal($('unemp-wage')),
      insuredYears: numVal($('unemp-years')),
      over50: aEl ? aEl.value === 'over50' : false,
      dailyHours: numVal($('unemp-hours'))
    };
  }

  function updateUnemployment() {
    var input = readUnemploymentInput();
    var r = E.calcUnemployment(input);
    var cmp = E.calcUnemploymentCompare(input);
    var is27 = r.year === '2027';
    var ageLabel = r.over50 ? '50세 이상·장애인' : '50세 미만';

    text($('unemp-year-badge'), is27 ? '2027년 이직 · 개정안 · 공포 전 참고' : '2026년 이직 기준');
    text($('unemp-year-note'), is27
      ? '2027년 이직 기준: 최저임금 10,700원 · 하한 68,480원 · 상한 70,568원(개정안 · 공포 전 참고)'
      : '2026년 이직 기준: 최저임금 10,320원 · 하한 66,048원 · 상한 68,100원 (시행령 제68조 시행 중)');
    text($('unemp-badge'), '피보험 ' + yearsLabel(r.insuredYears) + ' · ' + ageLabel + ' → ' + nf(r.durationDays) + '일');

    var alertEl = $('unemp-alert');
    if (!r.valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '퇴직 전 3개월 일평균임금(기초일액)을 1원 이상 입력하세요.';
    } else {
      alertEl.hidden = true;
    }

    var yearAlertEl = $('unemp-year-alert');
    if (is27) {
      yearAlertEl.hidden = false;
      yearAlertEl.className = 'alert';
      yearAlertEl.textContent = '2027년 이직 기준 — 하한 68,480원은 최저임금 10,700원(고시 제2026-60호)으로 확정된 금액입니다. 상한 70,568원은 시행령 개정안(기초일액 상한 117,614원 × 60%) 계산값으로 공포 전 참고이며, ' +
        '현행 시행령(상한 68,100원)이 그대로 유지되면 하한이 상한보다 380원 높아 법 제46조 제2항에 따라 8시간 근무자는 ' + won(r.currentDailyBenefit) + '이 적용됩니다.';
    } else {
      yearAlertEl.hidden = true;
    }

    text($('res-unemp-daily'), won(r.dailyBenefit));
    if (r.basis === 'cap') {
      text($('res-unemp-daily-sub'), (is27 ? '상한 70,568원(개정안 · 공포 전 참고)' : '상한 68,100원') + ' 적용 · 기초일액의 60% ' + won(r.rawDaily));
    } else if (r.basis === 'floor') {
      text($('res-unemp-daily-sub'), '하한 ' + won(r.floorDaily) + ' 적용 · 기초일액의 60% ' + won(r.rawDaily));
    } else if (r.basis === 'rate') {
      text($('res-unemp-daily-sub'), '기초일액의 60% 그대로 적용');
    } else {
      text($('res-unemp-daily-sub'), '일평균임금을 입력하세요');
    }
    text($('res-unemp-monthly'), won(r.monthlyAmount));
    text($('res-unemp-monthly-sub'), '4주(28일) 수령액 ' + won(r.fourWeekAmount));
    text($('res-unemp-days'), nf(r.durationDays) + '일');
    text($('res-unemp-days-sub'), yearsLabel(r.insuredYears) + ' · ' + ageLabel);
    text($('res-unemp-total'), won(r.totalBenefit));
    text($('res-unemp-total-sub'), '대기기간 ' + r.waitingDays + '일 후 지급 개시 · 약 ' + (Math.round(r.durationMonths * 10) / 10) + '개월');

    text($('unemp-floor-label'), '하한액 (최저임금 ' + nf(r.minWageHourly) + '원 × 1일 소정근로시간 × 80%)');
    text($('unemp-cap-label'), is27
      ? '상한액 · 개정안 (기초일액 상한 117,614원 × 60%)'
      : '상한액 (기초일액 상한 113,500원 × 60%)');
    text($('res-unemp-wage'), won(r.dailyWage));
    text($('res-unemp-raw'), won(r.rawDaily));
    text($('res-unemp-floor'), won(r.floorDaily));
    text($('res-unemp-cap'), is27 ? won(r.capDaily) + ' (개정안 · 공포 전 참고)' : won(r.capDaily));
    var basisLabel = UNEMP_BASIS[r.basis];
    if (is27 && r.basis === 'cap') { basisLabel = '상한 적용 · 개정안 · 공포 전 참고'; }
    text($('res-unemp-daily2'), won(r.dailyBenefit) + ' (' + basisLabel + ')');
    text($('res-unemp-years2'), yearsLabel(r.insuredYears) + (r.over50 ? ' · 50세 이상' : ' · 50세 미만'));
    text($('res-unemp-days2'), nf(r.durationDays) + '일');
    text($('res-unemp-total2'), won(r.totalBenefit));
    text($('res-unemp-monthly2'), won(r.monthlyAmount) + ' (30일 환산)');

    // 이직 연도별 비교 (2027년은 상한 개정안 기준 · 공포 전 참고)
    text($('res-unemp-cmp2026'), won(cmp.y2026.dailyBenefit) + ' · ' + won(cmp.y2026.totalBenefit));
    text($('res-unemp-cmp2027'), won(cmp.y2027.dailyBenefit) + ' · ' + won(cmp.y2027.totalBenefit));
    text($('res-unemp-diff'), wonSigned(cmp.diffTotal));
    text($('res-unemp-cmp2027cur'), won(cmp.y2027.currentDailyBenefit) + ' · ' + won(cmp.y2027.currentTotalBenefit));
  }

  function initUnemployment() {
    var form = $('unemployment-form');
    if (!form) { return; }
    form.addEventListener('input', updateUnemployment);
    form.addEventListener('change', updateUnemployment);
    qsa('.quick-btn[data-unemp-wage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-unemp-wage'));
        $('unemp-wage').value = Number(v).toLocaleString('ko-KR');
        updateUnemployment();
      });
    });
    qsa('.quick-btn[data-unemp-years]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('unemp-years').value = btn.getAttribute('data-unemp-years');
        updateUnemployment();
      });
    });
    qsa('.quick-btn[data-unemp-hours]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('unemp-hours').value = btn.getAttribute('data-unemp-hours');
        updateUnemployment();
      });
    });
    updateUnemployment();
  }

  /* =====================================================================
   * 11. 대환대출 갈아타기·중도상환수수료 손익 계산기
   * ===================================================================== */
  function readRefinanceInput() {
    var months = Math.floor(numVal($('refi-months')));
    if (months > 600) { months = 600; }
    return {
      balance: numVal($('refi-balance')),
      oldRate: numVal($('refi-old-rate')) / 100,
      newRate: numVal($('refi-new-rate')) / 100,
      remainMonths: months,
      prepayRate: numVal($('refi-prepay')) / 100,
      newCost: numVal($('refi-cost'))
    };
  }

  function signedPp(pp) {
    var v = Math.round(pp * 100) / 100;
    if (v > 0) { return '−' + v.toFixed(2) + '%p'; }
    if (v < 0) { return '+' + (-v).toFixed(2) + '%p'; }
    return '0.00%p';
  }

  function updateRefinance() {
    var input = readRefinanceInput();
    var r = E.calcRefinance(input);

    text($('refi-badge'), '금리 ' + signedPp(r.rateDiffPp) + ' · ' + nf(r.remainMonths) + '개월');

    var alertEl = $('refi-alert');
    if (!r.valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '기존 대출 잔액(1원 이상)과 남은 기간(1개월 이상)을 입력하세요.';
    } else if (r.verdict === 'benefit') {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = '갈아타기 유리 — 비용 ' + won(r.totalCost) + '을(를) 빼고도 총 ' + won(r.netSaving) + '을 아낍니다. ' +
        (r.breakEvenMonths === 0 ? '비용이 없어 바로 이득입니다.' : nf(r.breakEvenMonths) + '개월(약 ' + (Math.round(r.breakEvenYears * 10) / 10) + '년) 이후부터 순이득입니다.');
    } else if (r.interestSaved <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '지금 조건 유지가 유리 — 신규 금리가 기존 금리보다 낮지 않아 이자 절감이 없고, 비용 ' + won(r.totalCost) + '만 늘어납니다.';
    } else {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '지금 조건 유지가 유리 — 총 이자 절감 ' + won(r.interestSaved) + '보다 갈아타기 비용 ' + won(r.totalCost) + '이(가) ' + won(-r.netSaving) + ' 더 큽니다.';
    }

    text($('res-refi-monthly-saving'), wonSigned(r.monthlySaving));
    text($('res-refi-monthly-sub'), '기존 ' + won(r.oldMonthly) + ' → 신규 ' + won(r.newMonthly));
    text($('res-refi-interest-saving'), wonSigned(r.interestSaved));
    text($('res-refi-interest-sub'), '기존 ' + shortWon(r.oldTotalInterest) + ' → 신규 ' + shortWon(r.newTotalInterest));
    text($('res-refi-cost'), won(r.totalCost));
    text($('res-refi-cost-sub'), '중도상환수수료 ' + shortWon(r.prepayFee) + ' + 부대비용 ' + shortWon(r.newCost));
    if (r.breakEvenMonths === null) {
      text($('res-refi-breakeven'), '회수 불가');
      text($('res-refi-breakeven-sub'), r.verdict === 'benefit' ? '—' : '총 이자 절감이 비용에 못 미칩니다');
    } else if (r.breakEvenMonths === 0) {
      text($('res-refi-breakeven'), '0개월');
      text($('res-refi-breakeven-sub'), '비용이 없어 바로 이득');
    } else {
      text($('res-refi-breakeven'), nf(r.breakEvenMonths) + '개월');
      text($('res-refi-breakeven-sub'), '이 개월 이상 유지하면 순이득 (약 ' + (Math.round(r.breakEvenYears * 10) / 10) + '년)');
    }

    text($('res-refi-balance'), won(r.balance));
    text($('res-refi-old-rate'), pct(r.oldRate, 2));
    text($('res-refi-new-rate'), pct(r.newRate, 2));
    text($('res-refi-period'), nf(r.remainMonths) + '개월');
    text($('res-refi-old-monthly'), won(r.oldMonthly));
    text($('res-refi-new-monthly'), won(r.newMonthly));
    text($('res-refi-saving2'), wonSigned(r.monthlySaving));
    text($('res-refi-old-interest'), won(r.oldTotalInterest));
    text($('res-refi-new-interest'), won(r.newTotalInterest));
    text($('res-refi-interest2'), wonSigned(r.interestSaved));
    text($('res-refi-prepay-fee'), won(r.prepayFee) + ' (' + pct(r.prepayRate, 2) + ')');
    text($('res-refi-new-cost'), won(r.newCost));
    text($('res-refi-total-cost2'), won(r.totalCost));
    text($('res-refi-net'), wonSigned(r.netSaving));
    text($('res-refi-breakeven2'), r.breakEvenMonths === null ? '회수 불가' : (nf(r.breakEvenMonths) + '개월'));
  }

  function initRefinance() {
    var form = $('refinance-form');
    if (!form) { return; }
    form.addEventListener('input', updateRefinance);
    form.addEventListener('change', updateRefinance);
    qsa('.quick-btn[data-refi-balance]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-refi-balance'));
        $('refi-balance').value = Number(v).toLocaleString('ko-KR');
        updateRefinance();
      });
    });
    qsa('.quick-btn[data-refi-months]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('refi-months').value = btn.getAttribute('data-refi-months');
        updateRefinance();
      });
    });
    updateRefinance();
  }

  /* =====================================================================
   * 12. 2027 연말정산(2026년 귀속) 카드·월세·의료비 공제 간이 계산기
   * ===================================================================== */
  function readYearEnd2027Input() {
    var cEl = $('ye27-children');
    var rentEl = qs('input[name="ye27-rent-eligible"]:checked');
    return {
      gross: numVal($('ye27-gross')),
      credit: numVal($('ye27-credit')),
      checkCard: numVal($('ye27-check')),
      children: cEl ? (parseInt(cEl.value, 10) || 0) : 0,
      rentAnnual: numVal($('ye27-rent')),
      rentEligible: rentEl ? rentEl.value === 'yes' : true,
      medicalGeneral: numVal($('ye27-medical')),
      medicalSelf: numVal($('ye27-medical-self'))
    };
  }

  function updateYearEnd2027() {
    var input = readYearEnd2027Input();
    var r = E.calcYearEnd2027(input);

    text($('ye27-badge'), '총급여 ' + shortWon(r.gross) + ' · 카드 문턱 ' + (r.passed ? '통과' : '미달'));

    var alertEl = $('ye27-alert');
    if (r.gross <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '총급여를 1원 이상 입력하세요.';
    } else if (!r.passed && r.totalSpend > 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '카드 사용액 합계 ' + won(r.totalSpend) + '가 최저사용금액 ' + won(r.threshold) + '(총급여 25%)보다 ' + won(r.shortfall) + ' 적어 카드 소득공제는 0원입니다.';
    } else if (r.rent.annual > 0 && !r.rent.grossOk) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '총급여 8,000만 원 초과로 월세액 세액공제 대상이 아닙니다. (총급여 8,000만 원 이하) 의료비 세액공제는 그대로 반영했습니다.';
    } else if (r.rent.annual > 0 && !r.rent.userEligible) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '무주택 세대주·전입신고 등 월세 공제 요건을 충족하지 않으면 월세액 세액공제를 받을 수 없습니다.';
    } else {
      alertEl.hidden = true;
    }

    // KPI
    text($('res-ye27-total'), won(r.totalRefund));
    text($('res-ye27-total-sub'), '카드 소득공제 + 월세·의료비 세액공제 (지방세 포함)');
    text($('res-ye27-card'), won(r.cardDeduction));
    text($('res-ye27-card-sub'), '세액 환산 ' + won(r.cardSaving) + ' · 한계세율 ' + pct(r.marginalRateWithLocal, 1));
    text($('res-ye27-rent'), won(r.rent.creditWithLocal));
    if (r.rent.eligible) {
      text($('res-ye27-rent-sub'), '월세 ' + won(r.rent.base) + ' × ' + pct(r.rent.rate, 0) + ' (지방세 포함)');
    } else if (r.rent.annual <= 0) {
      text($('res-ye27-rent-sub'), '월세 지출액을 입력하세요');
    } else if (!r.rent.grossOk) {
      text($('res-ye27-rent-sub'), '총급여 8,000만 원 초과 — 대상 아님');
    } else {
      text($('res-ye27-rent-sub'), '요건 미충족 — 대상 아님');
    }
    text($('res-ye27-medical'), won(r.medical.creditWithLocal));
    text($('res-ye27-medical-sub'), '공제대상 ' + won(r.medical.generalEligible + r.medical.selfEligible) + ' × ' + pct(r.medical.rate, 0) + ' (지방세 포함)');

    // 상세
    text($('res-ye27-gross'), won(r.gross));
    text($('res-ye27-threshold'), won(r.threshold));
    text($('res-ye27-spend'), won(r.totalSpend));
    text($('res-ye27-state'), r.passed ? '초과 ' + won(r.exceeded) : '부족 ' + won(r.shortfall));
    text($('res-ye27-baselimit'), won(r.baseLimit));
    text($('res-ye27-marginal'), pct(r.marginalRateWithLocal, 1));
    text($('res-ye27-card2'), won(r.cardDeduction));
    text($('res-ye27-card-saving'), won(r.cardSaving));
    text($('res-ye27-rent-base'), won(r.rent.base) + (r.rent.eligible ? ' · ' + pct(r.rent.rate, 0) : ' · 대상 아님'));
    text($('res-ye27-rent-credit2'), won(r.rent.creditWithLocal));
    text($('res-ye27-med-threshold'), won(r.medical.threshold));
    text($('res-ye27-med-gen'), won(r.medical.generalEligible));
    text($('res-ye27-med-self'), won(r.medical.selfEligible));
    text($('res-ye27-med-credit2'), won(r.medical.creditWithLocal));
    text($('res-ye27-total2'), won(r.totalRefund));
  }

  function initYearEnd2027() {
    var form = $('yearend2027-form');
    if (!form) { return; }
    form.addEventListener('input', updateYearEnd2027);
    form.addEventListener('change', updateYearEnd2027);
    qsa('.quick-btn[data-ye27-gross]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-ye27-gross'));
        $('ye27-gross').value = Number(v).toLocaleString('ko-KR');
        updateYearEnd2027();
      });
    });
    qsa('.quick-btn[data-ye27-rent-month]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var monthly = parseFloat(btn.getAttribute('data-ye27-rent-month'));
        $('ye27-rent').value = Number(monthly * 12).toLocaleString('ko-KR');
        updateYearEnd2027();
      });
    });
    updateYearEnd2027();
  }

  /* =====================================================================
   * 13. 종합소득세 간이 계산기 (2026·2027년 귀속)
   * ===================================================================== */
  var IT_TYPE_LABEL = { employee: '근로', business: '사업', freelance: '프리랜서' };

  function readIncomeTaxInput() {
    var yEl = qs('input[name="it-year"]:checked');
    var tEl = qs('input[name="it-type"]:checked');
    var pensionRaw = $('it-pension') ? $('it-pension').value : '';
    var prepaidRaw = $('it-prepaid') ? $('it-prepaid').value : '';
    return {
      year: yEl ? yEl.value : '2026',
      incomeType: tEl ? tEl.value : 'employee',
      gross: numVal($('it-gross')),
      businessExpense: numVal($('it-expense')),
      dependents: Math.max(0, Math.floor(numVal($('it-dependents')) || 0)),
      nationalPension: String(pensionRaw).replace(/[^0-9]/g, '') === '' ? undefined : numVal($('it-pension')),
      healthInsurance: numVal($('it-health')),
      otherDeductions: numVal($('it-other')),
      prepaidTax: String(prepaidRaw).replace(/[^0-9]/g, '') === '' ? null : numVal($('it-prepaid'))
    };
  }

  function updateIncomeTax() {
    var input = readIncomeTaxInput();
    var r = E.calcIncomeTax(input);
    var isEmp = r.incomeType === 'employee';

    // 유형별 입력칸 표시
    if ($('it-expense-wrap')) { $('it-expense-wrap').hidden = isEmp; }
    if ($('it-expense-quick')) { $('it-expense-quick').hidden = isEmp; }
    if ($('it-gross-label')) {
      text($('it-gross-label'), isEmp ? '총급여 (연간, 원)' : (r.incomeType === 'freelance' ? '연간 수입금액 (3.3% 원처징수 전, 원)' : '연간 총수입금액 (원)'));
    }
    if ($('it-expense-dt')) {
      text($('it-expense-dt'), isEmp ? '근로소득공제' : '필요경비');
    }
    if ($('it-pension-hint')) {
      text($('it-pension-hint'), isEmp
        ? '비워 두면 총급여 기준으로 근로자 국민연금 보험료를 자동 반영합니다'
        : '지역가입자·사업장가입자로 본인이 납부한 국민연금 보험료 (전액 소득공제)');
    }
    if ($('it-prepaid-hint')) {
      text($('it-prepaid-hint'), r.incomeType === 'freelance'
        ? ('비워 두면 수입금액 × ' + (r.withholdingRate * 100).toFixed(1) + '% 원처징수 자동 반영 · 의료보건·보험모집인 등은 3.3% 직접 입력')
        : (isEmp ? '비워 두면 연말정산 원천징수(소득세+지방소득세) 추정액을 자동 반영' : '비워 두면 0원 (중간예납했다면 납부한 세액 입력)'));
    }

    text($('it-badge'), IT_TYPE_LABEL[r.incomeType] + ' · ' + r.year + '년 귀속 · ' + r.bracketLabel);

    // 안내/경고
    var alertEl = $('it-alert');
    if (r.gross <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = isEmp ? '총급여를 1원 이상 입력하세요.' : '연간 총수입금액을 1원 이상 입력하세요.';
    } else if (r.settlement > 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = '환급 예상 — 미리 낸 세금 ' + won(r.prepaid) + '이(가) 총 결정세액 ' + won(r.totalDecision) + '보다 많아 약 ' + won(r.refund) + '을(를) 돌려받습니다.';
    } else if (r.settlement < 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '추가납부 예상 — 미리 낸 세금 ' + won(r.prepaid) + '보다 총 결정세액이 ' + won(r.additional) + ' 더 많습니다. 5월 신고 기한 안에 납부하세요.';
    } else {
      alertEl.hidden = true;
    }

    // KPI
    var settleEl = $('res-it-settlement');
    if (r.gross <= 0) {
      settleEl.textContent = '—';
      settleEl.className = 'kpi-value';
      text($('res-it-settlement-sub'), '금액을 입력하세요');
    } else if (r.settlement > 0) {
      settleEl.textContent = wonSigned(r.refund);
      settleEl.className = 'kpi-value pos';
      text($('res-it-settlement-sub'), '예상 환급액 (기납부세액 − 총 결정세액)');
    } else if (r.settlement < 0) {
      settleEl.textContent = '−' + won(r.additional);
      settleEl.className = 'kpi-value negative';
      text($('res-it-settlement-sub'), '예상 추가납부액 (총 결정세액 − 기납부세액)');
    } else {
      settleEl.textContent = '0원';
      settleEl.className = 'kpi-value';
      text($('res-it-settlement-sub'), '낼 세금도 돌려받을 세금도 없습니다');
    }
    text($('res-it-total-decision'), won(r.totalDecision));
    text($('res-it-total-decision-sub'), '결정세액 ' + won(r.decisionTax) + ' + 지방소득세 ' + won(r.localTax));
    text($('res-it-computed'), won(r.computedTax));
    text($('res-it-computed-sub'), '과세표준 ' + won(r.taxableBase) + ' × ' + pct(r.marginalRate, 0) + ' − 누진공제');
    text($('res-it-prepaid'), won(r.prepaid));
    if (r.prepaidSource === 'withholding') {
      text($('res-it-prepaid-sub'), '원처징수 ' + pct(r.withholdingRate, 1) + ' 자동 추정');
    } else if (r.prepaidSource === 'salary') {
      text($('res-it-prepaid-sub'), '근로소득 원처징수(연말정산) 추정액');
    } else if (r.prepaidSource === 'manual') {
      text($('res-it-prepaid-sub'), '직접 입력한 기납부세액');
    } else {
      text($('res-it-prepaid-sub'), '기납부세액 없음');
    }

    // 상세
    text($('res-it-gross'), won(r.gross));
    text($('res-it-earned'), '−' + won(r.businessExpense));
    text($('res-it-income'), won(r.incomeAmount));
    text($('res-it-basic'), '−' + won(r.basicDeduction) + ' (1명당 150만 원 × ' + (1 + r.dependents) + '명)');
    text($('res-it-pension'), '−' + won(r.nationalPension) + (r.pensionAuto ? ' (자동 추정)' : ''));
    text($('res-it-health'), '−' + won(r.healthInsurance));
    text($('res-it-other'), '−' + won(r.otherDeductions));
    text($('res-it-total-ded'), won(r.totalDeduction));
    text($('res-it-taxable'), won(r.taxableBase));
    text($('res-it-rate'), r.bracketLabel + ' · 한계세율 ' + pct(r.marginalRate, 0));
    text($('res-it-computed2'), won(r.computedTax));
    text($('res-it-std'), '−' + won(r.standardCredit));
    text($('res-it-work'), isEmp ? ('−' + won(r.workCredit)) : '0원 (근로소득 없음)');
    text($('res-it-credit-total'), won(r.totalCredit));
    text($('res-it-decision'), won(r.decisionTax));
    text($('res-it-local'), won(r.localTax));
    text($('res-it-total2'), won(r.totalDecision));
    text($('res-it-prepaid2'), won(r.prepaid));
    text($('res-it-settlement2'), r.settlement > 0 ? ('환급 ' + won(r.refund)) : (r.settlement < 0 ? ('추가납부 ' + won(r.additional)) : '0원'));
    text($('res-it-effective'), pct(r.effectiveRate, 2) + ' (총 결정세액 ÷ 총수입)');
  }

  function initIncomeTax() {
    var form = $('tax2027-form');
    if (!form) { return; }
    form.addEventListener('input', updateIncomeTax);
    form.addEventListener('change', updateIncomeTax);
    qsa('.quick-btn[data-it-gross]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-it-gross'));
        $('it-gross').value = Number(v).toLocaleString('ko-KR');
        updateIncomeTax();
      });
    });
    qsa('.quick-btn[data-it-exp-pct]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pctv = parseFloat(btn.getAttribute('data-it-exp-pct'));
        var gross = numVal($('it-gross'));
        $('it-expense').value = Math.round(gross * pctv / 100).toLocaleString('ko-KR');
        updateIncomeTax();
      });
    });
    updateIncomeTax();
  }

  /* =====================================================================
   * 14. 전월세 전환율·적정 보증금 계산기
   * ===================================================================== */
  function readJeonseInput() {
    var mEl = qs('input[name="je-mode"]:checked');
    var rateRaw = $('je-rate') ? $('je-rate').value : '';
    var baseRaw = $('je-base') ? $('je-base').value : '';
    return {
      mode: mEl ? mEl.value : 'evaluate',
      jeonseDeposit: numVal($('je-jeonse')),
      deposit: numVal($('je-deposit')),
      monthlyRent: numVal($('je-rent')),
      conversionRate: String(rateRaw).replace(/[^0-9.]/g, '') === '' ? 0 : numVal($('je-rate')) / 100,
      baseRate: String(baseRaw).replace(/[^0-9.]/g, '') === '' ? undefined : numVal($('je-base')) / 100,
      loanRate: numVal($('je-loan-rate')) / 100,
      loanRatio: numVal($('je-loan-ratio')) / 100
    };
  }

  function updateJeonse() {
    var input = readJeonseInput();
    var r = E.calcJeonse(input);
    var modeLabel = r.mode === 'toMonthly' ? '보증금 → 월세' : (r.mode === 'toDeposit' ? '월세 → 보증금' : '전환율 평가');

    // 모드별 입력칸 표시
    if ($('je-deposit-wrap')) { $('je-deposit-wrap').hidden = r.mode === 'toDeposit'; }
    if ($('je-rent-wrap')) { $('je-rent-wrap').hidden = r.mode === 'toMonthly'; }
    if ($('je-rate-wrap')) { $('je-rate-wrap').hidden = r.mode === 'evaluate'; }

    text($('je-badge'), modeLabel + ' · ' + pct(r.rateShown, 2) + (r.overCap ? ' (법정 상한 초과)' : ' (상한 이내)'));

    var alertEl = $('je-alert');
    if (r.jeonseDeposit <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '전세보증금을 1원 이상 입력하세요.';
    } else if (r.mode === 'evaluate' && (r.diffDeposit <= 0 || r.monthlyRent <= 0)) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '전세보증금보다 낮은 월세 보증금과 월세를 입력해야 전환율을 계산할 수 있습니다.';
    } else if (r.overCap) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '법정 전월세 전환율 상한(' + pct(r.legalCap, 2) + ') 초과 — 적용 전환율이 ' + pct(r.rateShown, 2) + '로 ' + (Math.round(r.capGapPp * 100) / 100) + '%p 높습니다. 법정 상한 기준 월세는 ' + won(r.monthlyAtCap) + '이며, 현재 월세는 ' + won(r.excessMonthly) + ' 초과합니다.';
    } else if (r.mode === 'toMonthly') {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = '적용 전환율 ' + pct(r.rateShown, 2) + ' 기준 월세는 ' + won(r.monthlyRent) + '입니다. (법정 상한 ' + pct(r.legalCap, 2) + ' 기준 ' + won(r.monthlyAtCap) + ')';
    } else if (r.mode === 'toDeposit') {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = '적용 전환율 ' + pct(r.rateShown, 2) + ' 기준 적정 보증금은 ' + won(r.deposit) + '입니다. (법정 상한 ' + pct(r.legalCap, 2) + ' 기준 ' + won(r.depositAtCap) + ')';
    } else {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = '법정 전월세 전환율 상한(' + pct(r.legalCap, 2) + ') 이내입니다. 이 조건의 전환율은 ' + pct(r.rateShown, 2) + '로, 상한까지 ' + won(r.monthlyAtCap - r.monthlyRent > 0 ? r.monthlyAtCap - r.monthlyRent : 0) + '/월 여지가 있습니다.';
    }

    // KPI
    var rateEl = $('res-je-rate');
    rateEl.textContent = pct(r.rateShown, 2);
    rateEl.className = 'kpi-value' + (r.overCap ? ' negative' : '');
    text($('res-je-rate-sub'), '법정 상한 ' + pct(r.legalCap, 2) + ' (기준금리 ' + pct(r.baseRate, 2) + ' + 2%p)' + (r.overCap ? ' · ' + (Math.round(r.capGapPp * 100) / 100) + '%p 초과' : ' · 상한 이내'));

    if ($('res-je-monthly-name')) { text($('res-je-monthly-name'), r.mode === 'toMonthly' ? '전환 월세 (적용 전환율)' : '법정 상한 기준 최대 월세'); }
    if ($('res-je-deposit-name')) { text($('res-je-deposit-name'), r.mode === 'toDeposit' ? '전환 보증금 (적용 전환율)' : '법정 상한 기준 적정 보증금'); }

    text($('res-je-monthly'), won(r.mode === 'toMonthly' ? r.monthlyRent : r.monthlyAtCap));
    if (r.mode === 'toMonthly') {
      text($('res-je-monthly-sub'), '적용 전환율 ' + pct(r.rateShown, 2) + ' · 법정 상한 기준 ' + won(r.monthlyAtCap));
    } else if (r.excessMonthly > 0) {
      text($('res-je-monthly-sub'), '현재 월세 ' + won(r.monthlyRent) + ' · ' + won(r.excessMonthly) + ' 초과');
    } else {
      text($('res-je-monthly-sub'), '현재 월세 ' + won(r.monthlyRent) + ' · 초과 없음');
    }

    text($('res-je-deposit'), won(r.mode === 'toDeposit' ? r.deposit : r.depositAtCap));
    if (r.mode === 'toDeposit') {
      text($('res-je-deposit-sub'), '적용 전환율 ' + pct(r.rateShown, 2) + ' 기준 · 법정 상한 기준 ' + won(r.depositAtCap));
    } else {
      text($('res-je-deposit-sub'), '법정 상한 기준 · 현재 보증금 ' + won(r.deposit));
    }

    text($('res-je-loan'), won(r.loanInterestMonthly));
    var loanSub;
    if (r.monthlyDifference > 0.5) {
      loanSub = '전세대출 ' + shortWon(r.loanAmount) + ' × ' + pct(r.loanRate, 2) + ' ÷ 12 · 월세보다 ' + won(r.monthlyDifference) + ' 적음';
    } else if (r.monthlyDifference < -0.5) {
      loanSub = '전세대출 ' + shortWon(r.loanAmount) + ' × ' + pct(r.loanRate, 2) + ' ÷ 12 · 월세보다 ' + won(-r.monthlyDifference) + ' 많음';
    } else {
      loanSub = '전세대출 ' + shortWon(r.loanAmount) + ' × ' + pct(r.loanRate, 2) + ' ÷ 12';
    }
    text($('res-je-loan-sub'), loanSub);

    // 상세
    text($('res-je-jeonse'), won(r.jeonseDeposit));
    text($('res-je-dep2'), won(r.deposit));
    text($('res-je-diff'), won(r.diffDeposit));
    text($('res-je-rent2'), won(r.monthlyRent));
    text($('res-je-computed-rate'), pct(r.computedRate, 2));
    text($('res-je-cap'), pct(r.legalCap, 2));
    text($('res-je-base'), pct(r.baseRate, 2));
    text($('res-je-monthly-cap'), won(r.monthlyAtCap));
    text($('res-je-excess'), r.excessMonthly > 0 ? won(r.excessMonthly) : '0원');
    text($('res-je-deposit-cap'), won(r.depositAtCap));
    text($('res-je-loan-amount'), won(r.loanAmount) + ' (' + pct(r.loanRatio, 0) + ')');
    text($('res-je-own'), won(r.ownMoney));
    text($('res-je-loan-interest-m'), won(r.loanInterestMonthly));
    text($('res-je-loan-interest-y'), won(r.loanInterestAnnual));
    text($('res-je-rent-annual'), won(r.monthlyRentAnnual));
    text($('res-je-diff-m'), (r.monthlyDifference >= 0 ? '월세 − 이자 = ' : '이자 − 월세 = ') + won(Math.abs(r.monthlyDifference)));
    text($('res-je-diff-y'), (r.annualDifference >= 0 ? '월세 − 이자 = ' : '이자 − 월세 = ') + won(Math.abs(r.annualDifference)));
    var vEl = $('res-je-verdict');
    if (r.verdict === 'jeonse') {
      vEl.textContent = '전세가 유리 — 전세대출 이자가 월세보다 월 ' + won(r.monthlyDifference) + ' (연 ' + won(r.annualDifference) + ') 적습니다.';
    } else if (r.verdict === 'monthly') {
      vEl.textContent = '월세가 유리 — 전세대출 이자가 월세보다 월 ' + won(-r.monthlyDifference) + ' (연 ' + won(-r.annualDifference) + ') 많습니다.';
    } else {
      vEl.textContent = '전세대출 이자와 월세가 거의 같습니다.';
    }
  }

  function initJeonse() {
    var form = $('jeonse-form');
    if (!form) { return; }
    form.addEventListener('input', updateJeonse);
    form.addEventListener('change', updateJeonse);
    qsa('.quick-btn[data-je-jeonse]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-je-jeonse'));
        $('je-jeonse').value = Number(v).toLocaleString('ko-KR');
        updateJeonse();
      });
    });
    qsa('.quick-btn[data-je-deposit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-je-deposit'));
        $('je-deposit').value = Number(v).toLocaleString('ko-KR');
        updateJeonse();
      });
    });
    qsa('.quick-btn[data-je-rate]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('je-rate').value = btn.getAttribute('data-je-rate');
        updateJeonse();
      });
    });
    qsa('.quick-btn[data-je-rent]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-je-rent'));
        $('je-rent').value = Number(v).toLocaleString('ko-KR');
        updateJeonse();
      });
    });
    updateJeonse();
  }

  /* =====================================================================
   * 15. 4대보험 부담금 계산기 (2026 / 2027)
   * ===================================================================== */
  function readInsuranceInput() {
    var yEl = qs('input[name="ins-year"]:checked');
    return {
      year: yEl ? yEl.value : '2026',
      monthlySalary: numVal($('ins-salary')),
      nontaxable: numVal($('ins-nontaxable')),
      companySize: $('ins-size') ? $('ins-size').value : 'under150',
      industry: $('ins-industry') ? $('ins-industry').value : 'average',
      industryRate: $('ins-industry-rate') ? numVal($('ins-industry-rate')) / 100 : 0
    };
  }

  function updateInsurance() {
    var input = readInsuranceInput();
    var r = E.calcInsurance(input);
    var otherYear = r.year === '2027' ? '2026' : '2027';
    var cmpInput = {};
    for (var k in input) { if (Object.prototype.hasOwnProperty.call(input, k)) { cmpInput[k] = input[k]; } }
    cmpInput.year = otherYear;
    var cmp = E.calcInsurance(cmpInput);

    if ($('ins-industry-rate-wrap')) { $('ins-industry-rate-wrap').hidden = r.industry !== 'custom'; }

    text($('ins-badge'), r.year + '년 · 보수월액 ' + won(r.monthlyBase) + ' · ' + (r.monthlyBase > 0 ? ('국민연금 ' + (r.rates.pension * 100).toFixed(2).replace(/\.?0+$/, '') + '%') : '금액 입력 필요'));

    var alertEl = $('ins-alert');
    if (r.monthlySalary <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '월 급여(세전)를 1원 이상 입력하세요.';
    } else if (r.monthlyBase <= 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '비과세액이 월 급여보다 커서 보험료가 0원으로 계산됩니다.';
    } else if (r.year === '2027' && r.rates.employment === 0.01) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '2027년 고용보험료율(실업급여 2.0%)은 2026.9 고용보험 개편방안(인상안) 기준입니다. 2026.12 기준 시행령 공포 전이므로 공포 시 1.8%로 스위치가 됩니다.';
    } else {
      alertEl.hidden = true;
    }

    // KPI
    text($('res-ins-worker'), won(r.worker.total));
    text($('res-ins-worker-sub'), '급여의 ' + pct(r.monthlySalary > 0 ? r.worker.total / r.monthlySalary : 0, 2) + ' · 연 ' + won(r.annual.workerTotal));
    text($('res-ins-employer'), won(r.employer.total));
    text($('res-ins-employer-sub'), '급여의 ' + pct(r.employerBurdenRate, 2) + ' · 연 ' + won(r.annual.employerTotal));
    text($('res-ins-cost'), won(r.monthlyTotalCost));
    text($('res-ins-cost-sub'), '월 급여 ' + won(r.monthlySalary) + ' + 사업주 부담 · 연 ' + won(r.annual.totalCost));

    // 2026 vs 2027 비교 (동일 급여·조건)
    var diffEl = $('res-ins-diff');
    var label = otherYear + '년 대비';
    var wDiff = r.worker.total - cmp.worker.total;
    var eDiff = r.employer.total - cmp.employer.total;
    var wSigned = (wDiff > 0 ? '+' : (wDiff < 0 ? '−' : '')) + won(Math.abs(wDiff));
    var eSigned = (eDiff > 0 ? '+' : (eDiff < 0 ? '−' : '')) + won(Math.abs(eDiff));
    diffEl.textContent = (wDiff === 0 && eDiff === 0) ? '동일' : (wSigned + ' / ' + eSigned);
    diffEl.className = 'kpi-value' + (wDiff > 0 ? ' negative' : '');
    text($('res-ins-diff-sub'), otherYear + '년 대비 같은 급여 — 근로자 / 사업주 월 부담 차이 (' + (r.year === '2027' ? '2027년이 ' : '2026년이 ') + (wDiff + eDiff >= 0 ? '부담 큼' : '부담 적음') + ')');

    // 급여명세서 내역 — 근로자
    text($('res-ins-w-pension'), '−' + won(r.worker.pension));
    text($('res-ins-w-health'), '−' + won(r.worker.health));
    text($('res-ins-w-ltc'), '−' + won(r.worker.ltc));
    text($('res-ins-w-emp'), '−' + won(r.worker.employment));
    text($('res-ins-w-total'), '−' + won(r.worker.total));
    text($('res-ins-w-annual'), '연 ' + won(r.annual.workerTotal));
    text($('res-ins-net'), won(r.netAfterInsurance) + ' (세전 급여 − 근로자 보험료, 소득세 제외)');

    // 요율 칩
    text($('res-ins-rate-pension'), (r.rates.pension * 100).toFixed(2).replace(/\.?0+$/, '') + '%');
    text($('res-ins-rate-health'), (r.rates.health * 100).toFixed(3).replace(/\.?0+$/, '') + '%');
    text($('res-ins-rate-ltc'), (r.rates.ltc * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%');
    text($('res-ins-rate-emp'), (r.rates.employment * 100).toFixed(1).replace(/\.0$/, '') + '%');

    // 사업주 부담
    text($('res-ins-e-pension'), won(r.employer.pension));
    text($('res-ins-e-health'), won(r.employer.health));
    text($('res-ins-e-ltc'), won(r.employer.ltc));
    text($('res-ins-e-emp'), won(r.employer.employment));
    text($('res-ins-e-stab'), won(r.employer.stability));
    text($('res-ins-e-ind'), won(r.employer.industrial));
    text($('res-ins-e-total'), won(r.employer.total));
    text($('res-ins-e-annual'), '연 ' + won(r.annual.employerTotal));
    text($('res-ins-stab-label'), r.companySizeName + ' · ' + pct(r.stabilityRate, 2));
    text($('res-ins-ind-label'), r.industryName + ' · ' + pct(r.industryRate, 2));

    // 공통
    text($('res-ins-base'), won(r.monthlyBase));
    text($('res-ins-pension-base'), won(r.pensionBase));
    text($('res-ins-total-both'), won(r.totalBoth) + ' (연 ' + won(r.annual.totalBoth) + ')');
    text($('res-ins-totalcost-annual'), won(r.annual.totalCost));
    text($('res-ins-emp-label'), r.rates.employmentLabel);
  }

  function initInsurance() {
    var form = $('insurance-form');
    if (!form) { return; }
    form.addEventListener('input', updateInsurance);
    form.addEventListener('change', updateInsurance);
    qsa('.quick-btn[data-ins-salary]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = parseFloat(btn.getAttribute('data-ins-salary'));
        $('ins-salary').value = Number(v).toLocaleString('ko-KR');
        updateInsurance();
      });
    });
    qsa('.quick-btn[data-ins-nontaxable]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ins-nontaxable').value = Number(parseFloat(btn.getAttribute('data-ins-nontaxable'))).toLocaleString('ko-KR');
        updateInsurance();
      });
    });
    updateInsurance();
  }

  /* =====================================================================
   * 16. 연금저축·IRP 세액공제 & 수령액 시뮬레이터
   * ===================================================================== */
  function hoursText(h) {
    return (Math.round(h * 100) / 100).toLocaleString('ko-KR') + '시간';
  }

  function readPensionInput() {
    var ageEl = qs('input[name="pen-age"]:checked');
    var retEl = $('pen-return');
    var conEl = $('pen-contrib');
    var recEl = $('pen-receive');
    return {
      grossSalary: numVal($('pen-gross')),
      pensionSaving: numVal($('pen-saving')),
      irp: numVal($('pen-irp')),
      isaTransfer: numVal($('pen-isa')),
      returnRate: retEl ? (parseFloat(retEl.value) || 0) / 100 : 0,
      contributeYears: conEl ? parseFloat(conEl.value) : 20,
      receiveYears: recEl ? parseFloat(recEl.value) : 20,
      ageGroup: ageEl ? ageEl.value : 'under70'
    };
  }

  function updatePension() {
    var r = E.calcPension(readPensionInput());

    text($('pen-badge'), '총급여 ' + manwon(r.grossSalary) + ' 원 · 공제율 ' + pct(r.rate, 1) + ' · 공제대상 ' + manwon(r.deductible.total) + ' 원');

    // KPI 1: 세액공제
    text($('res-pen-credit'), won(r.taxCredit));
    text($('res-pen-credit-sub'), '국세 ' + won(r.taxCreditNational) + ' + 지방세 ' + won(r.taxCreditLocal) + ' · ' + (r.lowBracket ? '총급여 5,500만 원 이하 16.5%' : '총급여 5,500만 원 초과 13.2%'));

    // KPI 2: 적립금
    text($('res-pen-balance'), won(r.totalBalance));
    text($('res-pen-balance-sub'), '납입원금 ' + won(r.totalPrincipal) + ' + 운용수익 ' + won(r.investmentGain) + ' · ' + r.contributeYears + '년 후');

    // KPI 3: 연금소득세
    text($('pen-tax-name'), r.overSeparateLimit ? '연금소득세 (16.5% 분리과세)' : '연금소득세 (' + r.ageName + ')');
    text($('res-pen-tax'), won(r.pensionTax));
    text($('res-pen-tax-sub'), '과세대상 ' + won(r.taxablePension) + ' × ' + pct(r.pensionTaxRate, 1) + ' · 세후 연금 ' + won(r.netPensionTotal));

    // KPI 4: 절세 효과
    text($('res-pen-advantage'), wonSigned(r.advantage));
    text($('res-pen-advantage-sub'), '세액공제 + 연금소득세 vs 운용수익 15.4% 일반과세');
    var advEl = $('res-pen-advantage');
    if (advEl) { advEl.className = 'kpi-value' + (r.advantage < 0 ? ' negative' : ''); }

    // 경고 / 안내
    var alertEl = $('pen-alert');
    if (!r.valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '총급여(1원 이상)와 연금계좌 납입액을 입력하세요.';
    } else if (r.overContributionLimit) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '연간 납입 한도 1,800만 원을 넘었습니다. 초과분은 연금계좌에 납입할 수 없습니다.';
    } else if (r.overSeparateLimit) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '연 과세대상 연금(' + won(r.annualTaxablePension) + ')이 분리과세 기준 1,500만 원을 넘어 그해 연금 전액에 16.5% 분리과세(또는 종합과세)로 계산했습니다. 수령액을 나눠 연 1,500만 원 이하로 맞추면 3.3~5.5% 세율로 낮아집니다.';
    } else if (r.excess > 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '세액공제 한도(연금저축 600만·합산 900만 원)를 넘는 납입액 ' + won(r.excess) + '은(는) 세액공제 대상이 아닙니다. 운용수익 과세이연은 계속됩니다.';
    } else {
      alertEl.hidden = true;
    }

    // 상세 행
    text($('res-pen-rate'), pct(r.rate, 1) + ' (지방세 포함) · 국세 ' + pct(r.nationalRate, 0));
    text($('res-pen-ded-saving'), won(r.deductible.saving) + ' (한도 6,000,000원)');
    text($('res-pen-ded-combined'), won(r.deductible.combined) + ' (한도 9,000,000원)');
    text($('res-pen-ded-isa'), won(r.deductible.isaExtra) + ' (전환액의 10%, 한도 300만 원)');
    text($('res-pen-ded-total'), won(r.deductible.total));
    text($('res-pen-excess'), won(r.excess));
    text($('res-pen-credit-national'), won(r.taxCreditNational));
    text($('res-pen-credit-total'), won(r.taxCredit));
    text($('res-pen-principal'), won(r.totalPrincipal));
    text($('res-pen-gain'), won(r.investmentGain));
    text($('res-pen-total-balance'), won(r.totalBalance));
    text($('res-pen-deducted-principal'), won(r.deductedPrincipal));
    text($('res-pen-taxable'), won(r.taxablePension));
    text($('res-pen-annual-taxable'), won(r.annualTaxablePension) + ' (' + (r.overSeparateLimit ? '분리과세 기준 1,500만 원 초과' : '분리과세 기준 1,500만 원 이하') + ')');
    text($('res-pen-tax-rate'), r.overSeparateLimit ? '16.5% (분리과세·종합과세 선택)' : r.ageName);
    text($('res-pen-tax-amount'), won(r.pensionTax));
    text($('res-pen-net-pension'), won(r.netPensionTotal));
    text($('res-pen-total-benefit'), won(r.totalBenefit) + ' (세액공제 ' + won(r.taxCredit) + ' 포함)');
    text($('res-pen-annual-pension'), '세전 ' + won(r.annualPensionBeforeTax) + ' / 세후 ' + won(r.annualPensionAfterTax));
    text($('res-pen-early-tax'), won(r.earlyTax) + ' (기타소득세 16.5%)');
    text($('res-pen-net-early'), won(r.netEarly));
    text($('res-pen-general-tax'), won(r.generalTax) + ' (운용수익의 15.4%)');
    text($('res-pen-net-general'), won(r.netGeneral));
    text($('res-pen-advantage-row'), wonSigned(r.advantage));
  }

  function initPension() {
    var form = $('pension-form');
    if (!form) { return; }
    form.addEventListener('input', updatePension);
    form.addEventListener('change', updatePension);
    qsa('.quick-btn[data-pen-gross]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-gross').value = Number(parseFloat(btn.getAttribute('data-pen-gross'))).toLocaleString('ko-KR');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-saving]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-saving').value = Number(parseFloat(btn.getAttribute('data-pen-saving'))).toLocaleString('ko-KR');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-irp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-irp').value = Number(parseFloat(btn.getAttribute('data-pen-irp'))).toLocaleString('ko-KR');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-isa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-isa').value = Number(parseFloat(btn.getAttribute('data-pen-isa'))).toLocaleString('ko-KR');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-return]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-return').value = btn.getAttribute('data-pen-return');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-contrib]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-contrib').value = btn.getAttribute('data-pen-contrib');
        updatePension();
      });
    });
    qsa('.quick-btn[data-pen-receive]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pen-receive').value = btn.getAttribute('data-pen-receive');
        updatePension();
      });
    });
    updatePension();
  }

  /* =====================================================================
   * 17. 주휴수당·알바 급여·최저임금 계산기
   * ===================================================================== */
  function readPartTimeInput() {
    var yEl = qs('input[name="pt-year"]:checked');
    var tEl = qs('input[name="pt-paytype"]:checked');
    var fEl = qs('input[name="pt-fratetype"]:checked');
    return {
      year: yEl ? yEl.value : '2026',
      hourlyWage: numVal($('pt-wage')),
      hoursPerDay: $('pt-hours') ? parseFloat($('pt-hours').value) : 0,
      daysPerWeek: $('pt-days') ? parseFloat($('pt-days').value) : 0,
      payType: tEl ? tEl.value : 'employee',
      freelanceRate: fEl ? fEl.value : 'standard'
    };
  }

  function updatePartTime() {
    var r = E.calcPartTime(readPartTimeInput());

    var rateField = $('pt-fratetype-field');
    if (rateField) { rateField.hidden = (r.payType !== 'freelance'); }

    text($('pt-badge'), r.year + '년 · 시급 ' + won(r.hourlyWage) + ' · 최저임금 ' + won(r.minWage) + ' 대비 ' + pct(r.wageRatio, 1));

    text($('res-pt-holiday'), won(r.weeklyHolidayPay));
    if (r.weeklyHolidayEligible) {
      text($('res-pt-holiday-sub'), '주휴 ' + hoursText(r.weeklyHolidayHours) + ' × 시급 ' + won(r.hourlyWage) + ' · 월 ' + won(r.monthlyHolidayPay));
    } else if (r.payType === 'freelance') {
      text($('res-pt-holiday-sub'), '프리랜서(' + r.freelanceRatePct + '%)는 근로자가 아니라 주휴수당 대상이 아닙니다');
    } else {
      text($('res-pt-holiday-sub'), '주 ' + hoursText(r.weeklyHours) + ' → 15시간 미만이라 대상 아님');
    }

    text($('res-pt-weekly'), won(r.weeklyTotal));
    text($('res-pt-weekly-sub'), '기본급 ' + won(r.weeklyBasePay) + ' + 주휴수당 ' + won(r.weeklyHolidayPay));
    text($('res-pt-monthly'), won(r.monthlyGross));
    text($('res-pt-monthly-sub'), '주급 × 4.345주 · 연 ' + won(r.annualGross));
    text($('res-pt-net'), won(r.netMonthly));
    var dedText;
    if (r.deductionType === 'insurance') { dedText = '4대보험 ' + won(r.deduction.total) + ' 공제 후'; }
    else if (r.deductionType === 'freelance') { dedText = r.freelanceRatePct + '% 원천징수 ' + won(r.deduction.total) + ' 차감 후'; }
    else { dedText = '공제 없음 (초단시간)'; }
    text($('res-pt-net-sub'), dedText + ' · 연 ' + won(r.netAnnual));

    var alertEl = $('pt-alert');
    if (!r.valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '시급(1원 이상)과 1일 근무시간·주 근무일수를 입력하세요.';
    } else if (r.belowMin) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '최저임금 미달 — ' + r.year + '년 최저시급은 ' + won(r.minWage) + '입니다. 현재 시급은 ' + won(r.wageGap) + ' 부족합니다.';
    } else if (r.payType === 'freelance') {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '프리랜서(' + r.freelanceRatePct + '% 사업소득)는 근로자가 아니어서 주휴수당·최저임금 적용 대상이 아닙니다. 소득세 ' + r.freelanceIncomePct + '% + 지방소득세 ' + r.freelanceLocalPct + '%를 원천징수합니다.'
        + (r.freelanceRate === 'standard' ? ' 2027년 1월 1일 지급분부터 일반 인적용역은 2.2%입니다(예외 직종·2026년 지급분은 3.3%).' : '');
    } else if (!r.insuranceApplicable) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '월 소정근로시간이 60시간 미만(주 15시간 미만)이라 국민연금·건강보험은 가입 대상이 아닙니다. 고용보험은 3개월 이상 계속 근로하면 가입되고, 산재보험은 사업주가 전액 부담합니다.';
    } else if (r.overtimeHours > 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert';
      alertEl.textContent = '주 40시간을 넘는 ' + hoursText(r.overtimeHours) + '은 연장근로로, 가산수당(통상 시급의 50% 이상)이 별도로 붙습니다. 이 계산에는 반영하지 않았습니다.';
    } else {
      alertEl.hidden = true;
    }

    text($('res-pt-weekhours'), hoursText(r.weeklyHours));
    text($('res-pt-monthhours'), nf(r.monthlyHours) + '시간');
    text($('res-pt-minwage'), won(r.minWage) + ' (' + r.year + '년 · ' + r.minWageOrder + ')');
    text($('res-pt-ratio'), pct(r.wageRatio, 1) + (r.belowMin ? ' · 미달 ' + won(r.wageGap) : ' · 최저임금 이상'));
    text($('res-pt-eligible'), r.weeklyHolidayEligible ? '지급 대상 (주 15시간 이상)' : '대상 아님');
    text($('res-pt-holidayhours'), hoursText(r.weeklyHolidayHours));
    text($('res-pt-holidaypay'), won(r.weeklyHolidayPay));
    text($('res-pt-weekbase'), won(r.weeklyBasePay));
    text($('res-pt-weektotal'), won(r.weeklyTotal));
    text($('res-pt-monthbase'), won(r.monthlyBasePay));
    text($('res-pt-monthholiday'), won(r.monthlyHolidayPay));
    text($('res-pt-monthgross'), won(r.monthlyGross));
    text($('res-pt-pension'), r.deduction.pension > 0 ? '−' + won(r.deduction.pension) : '0원 (가입 대상 아님)');
    text($('res-pt-health'), r.deduction.health > 0 ? '−' + won(r.deduction.health) : '0원 (가입 대상 아님)');
    text($('res-pt-ltc'), r.deduction.ltc > 0 ? '−' + won(r.deduction.ltc) : '0원 (가입 대상 아님)');
    text($('res-pt-employment'), r.deduction.employment > 0 ? '−' + won(r.deduction.employment) : '0원 (가입 대상 아님)');
    if (r.payType === 'freelance') {
      text($('res-pt-incometax-label'), '소득세 (' + r.freelanceRatePct + '% 중 ' + r.freelanceIncomePct + '%)');
      text($('res-pt-localtax-label'), '지방소득세 (' + r.freelanceLocalPct + '%)');
    } else {
      text($('res-pt-incometax-label'), '소득세 (프리랜서 원천징수 시 2.2%)');
      text($('res-pt-localtax-label'), '지방소득세 (프리랜서 원천징수 시 0.2%)');
    }
    text($('res-pt-incometax'), r.deduction.incomeTax > 0 ? '−' + won(r.deduction.incomeTax) : '—');
    text($('res-pt-localtax'), r.deduction.localTax > 0 ? '−' + won(r.deduction.localTax) : '—');
    text($('res-pt-deduction'), '−' + won(r.deduction.total));
    text($('res-pt-netmonthly'), won(r.netMonthly));
    text($('res-pt-netyear'), won(r.netAnnual));
  }

  function initPartTime() {
    var form = $('parttime-form');
    if (!form) { return; }
    form.addEventListener('input', updatePartTime);
    form.addEventListener('change', updatePartTime);
    qsa('input[name="pt-year"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        var cur = numVal($('pt-wage'));
        if (cur === 10320 || cur === 10700) {
          $('pt-wage').value = (radio.value === '2027' ? 10700 : 10320).toLocaleString('ko-KR');
        }
        updatePartTime();
      });
    });
    qsa('.quick-btn[data-pt-wage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pt-wage').value = Number(parseFloat(btn.getAttribute('data-pt-wage'))).toLocaleString('ko-KR');
        updatePartTime();
      });
    });
    qsa('.quick-btn[data-pt-hours]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pt-hours').value = btn.getAttribute('data-pt-hours');
        updatePartTime();
      });
    });
    qsa('.quick-btn[data-pt-days]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pt-days').value = btn.getAttribute('data-pt-days');
        updatePartTime();
      });
    });
    updatePartTime();
  }

  /* =====================================================================
   * 18. 주택담보대출 · 스트레스 DSR 한도 계산기
   * ===================================================================== */
  function readDSRInput() {
    var lEl = qs('input[name="dsr-lender"]:checked');
    var rEl = qs('input[name="dsr-region"]:checked');
    var rateEl = $('dsr-rate');
    var termEl = $('dsr-term');
    return {
      annualIncome: numVal($('dsr-income')),
      existingAnnualRepayment: numVal($('dsr-existing')),
      desiredLoan: numVal($('dsr-loan')),
      loanRate: rateEl ? (parseFloat(rateEl.value) || 0) / 100 : 0,
      termYears: termEl ? parseFloat(termEl.value) : 30,
      method: $('dsr-method') ? $('dsr-method').value : 'equalPayment',
      region: rEl ? rEl.value : 'metro',
      productType: $('dsr-product') ? $('dsr-product').value : 'variable',
      lender: lEl ? lEl.value : 'bank'
    };
  }

  function updateDSR() {
    var r = E.calcDSR(readDSRInput());

    text($('dsr-badge'), r.regionName + ' · 산정금리 ' + pct(r.assessedRate, 2) + ' · 가산 ' + (r.stressApplied * 100).toFixed(2) + '%p');

    var ratioEl = $('res-dsr-ratio');
    ratioEl.textContent = pct(r.desiredDsr, 1);
    ratioEl.className = 'kpi-value' + (r.desiredOverCap ? ' negative' : '');
    text($('res-dsr-ratio-sub'), '기존 ' + won(r.existingAnnualRepayment) + ' + 희망 대출 ' + won(r.desiredAnnualRepayment) + ' ÷ 연소득 ' + won(r.annualIncome));

    text($('res-dsr-maxloan'), won(r.maxLoan));
    text($('res-dsr-maxloan-sub'), r.capName + ' 한도 · 최대 대출 시 월 ' + won(r.maxLoanMonthly) + ' (실제 금리)');

    var nameEl = $('dsr-monthly-name');
    if (nameEl) {
      nameEl.textContent = r.method === 'equalPrincipal' ? '첫 달 상환액' : (r.method === 'bullet' ? '월 이자' : '월 상환액');
    }
    text($('res-dsr-monthly'), won(r.monthlyPayment));
    text($('res-dsr-monthly-sub'), '실제 금리 ' + pct(r.loanRate, 2) + ' 기준 · 산정금리 ' + pct(r.assessedRate, 2) + ' 기준 월 ' + won(r.monthlyAssessed));

    text($('res-dsr-stress'), (r.stressApplied * 100).toFixed(2) + '%p');
    text($('res-dsr-stress-sub'), '스트레스 금리 ' + pct(r.stressBase, 1) + ' × 기본 ' + pct(r.baseRatio, 0) + ' × 유형 ' + pct(r.productRatio, 0));

    var alertEl = $('dsr-alert');
    if (!r.valid) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '연소득을 1원 이상 입력하세요.';
    } else if (r.existingOverCap) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '기존 대출 연 원리금(' + won(r.existingAnnualRepayment) + ')만으로 DSR ' + pct(r.existingDsr, 1) + '로 상한 ' + pct(r.cap, 0) + '를 넘습니다. 신규 대출 한도가 없습니다.';
    } else if (r.desiredOverCap) {
      alertEl.hidden = false;
      alertEl.className = 'alert error';
      alertEl.textContent = '희망 대출 ' + won(r.desiredLoan) + '은(는) DSR ' + pct(r.desiredDsr, 1) + '로 상한 ' + pct(r.cap, 0) + '를 넘습니다. DSR 기준 최대 한도는 ' + won(r.maxLoan) + '입니다.';
    } else if (r.desiredLoan > 0) {
      alertEl.hidden = false;
      alertEl.className = 'alert ok';
      alertEl.textContent = 'DSR ' + pct(r.desiredDsr, 1) + ' — ' + r.capName.replace(' · ', ' ') + ' 한도까지 ' + won(r.headroom) + ' 여유가 있습니다.';
    } else {
      alertEl.hidden = true;
    }

    text($('res-dsr-income'), won(r.annualIncome));
    text($('res-dsr-cap'), r.capName + ' (총대출 1억 원 초과 차주)');
    text($('res-dsr-existing'), won(r.existingAnnualRepayment));
    text($('res-dsr-existingdsr'), pct(r.existingDsr, 1));
    text($('res-dsr-loan'), won(r.desiredLoan));
    text($('res-dsr-rate'), pct(r.loanRate, 2));
    text($('res-dsr-stressbase'), pct(r.stressBase, 1) + (r.region === 'local' ? ' × 기본 적용비율 50% (2단계 유예)' : ' (3.0% 하한)'));
    text($('res-dsr-baseratio'), pct(r.baseRatio, 0) + (r.region === 'local' ? ' (2단계 · 2027.6.30까지)' : ' (3단계)'));
    text($('res-dsr-productratio'), pct(r.productRatio, 0) + ' · ' + r.productName);
    text($('res-dsr-stressapplied'), (r.stressApplied * 100).toFixed(2) + '%p');
    text($('res-dsr-assessed'), pct(r.assessedRate, 2) + ' (= ' + pct(r.loanRate, 2) + ' + ' + (r.stressApplied * 100).toFixed(2) + '%p)');
    text($('res-dsr-monthly-actual'), won(r.monthlyPayment));
    text($('res-dsr-monthly-assessed'), won(r.monthlyAssessed));
    text($('res-dsr-annual'), won(r.desiredAnnualRepayment) + ' (' + r.methodName + ' 기준)');
    text($('res-dsr-ratio-row'), pct(r.desiredDsr, 2) + (r.desiredOverCap ? ' · 상한 초과' : ' · 상한 이내'));
    text($('res-dsr-maxloan-row'), won(r.maxLoan));
    text($('res-dsr-maxmonthly'), won(r.maxLoanMonthly) + ' (실제 금리) / ' + won(r.maxLoanMonthlyAssessed) + ' (산정금리)');
    text($('res-dsr-headroom'), r.headroom >= 0 ? won(r.headroom) + ' 여유' : won(-r.headroom) + ' 초과');
  }

  function initDSR() {
    var form = $('dsr-form');
    if (!form) { return; }
    form.addEventListener('input', updateDSR);
    form.addEventListener('change', updateDSR);
    qsa('.quick-btn[data-dsr-income]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('dsr-income').value = Number(parseFloat(btn.getAttribute('data-dsr-income'))).toLocaleString('ko-KR');
        updateDSR();
      });
    });
    qsa('.quick-btn[data-dsr-existing]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('dsr-existing').value = Number(parseFloat(btn.getAttribute('data-dsr-existing'))).toLocaleString('ko-KR');
        updateDSR();
      });
    });
    qsa('.quick-btn[data-dsr-loan]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('dsr-loan').value = Number(parseFloat(btn.getAttribute('data-dsr-loan'))).toLocaleString('ko-KR');
        updateDSR();
      });
    });
    qsa('.quick-btn[data-dsr-term]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('dsr-term').value = btn.getAttribute('data-dsr-term');
        updateDSR();
      });
    });
    updateDSR();
  }


  /* =====================================================================
   * 19. 해외주식 양도소득세 · 손익통산 · 절세 매도 시뮬레이션 계산기
   * ===================================================================== */
  function fmtUsd(x) {
    if (!isFinite(x)) { return '$0'; }
    return '$' + Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  function readCapitalGainsInput() {
    return {
      taxType: $('cg-tax-type') ? $('cg-tax-type').value : 'general',
      buyPrice: $('cg-buy-price') ? (parseFloat($('cg-buy-price').value) || 0) : 0,
      sellPrice: $('cg-sell-price') ? (parseFloat($('cg-sell-price').value) || 0) : 0,
      shares: $('cg-shares') ? (parseFloat($('cg-shares').value) || 0) : 0,
      buyRate: $('cg-buy-rate') ? (parseFloat($('cg-buy-rate').value) || 0) : 0,
      sellRate: $('cg-sell-rate') ? (parseFloat($('cg-sell-rate').value) || 0) : 0,
      fee: numVal($('cg-fee')),
      otherGain: $('cg-other') ? (parseFloat($('cg-other').value) || 0) : 0,
      foreignTaxCredit: numVal($('cg-foreign-tax'))
    };
  }

  function updateCapitalGains() {
    var input = readCapitalGainsInput();
    var r = E.calcCapitalGains(input);
    var sim = E.simulateCapitalGains(input, numVal($('cg-extra-gain')), numVal($('cg-extra-loss')));

    text($('cg-badge'), (r.taxType === 'sme' ? '해외 상장 중소내국법인주식' : '해외주식 일반') + ' · 세율 ' + pct(r.incomeRate, 0) + ' + 지방세 ' + pct(r.incomeRate * 0.1, 0) + ' = ' + pct(r.incomeRate * 1.1, 0) + ' · 기본공제 ' + won(r.basicDeduction));

    text($('res-cg-gain'), won(r.tradeGain));
    text($('res-cg-gain-sub'), '매도 ' + won(r.sellAmountKRW) + ' − 취득 ' + won(r.buyAmountKRW) + ' − 양도비용 ' + won(r.fee));
    text($('res-cg-total'), won(r.totalGain));
    text($('res-cg-total-sub'), '이 건 양도차익 ' + won(r.tradeGain) + ' + 다른 실현 손익 ' + wonSigned(r.otherGain));
    text($('res-cg-base'), won(r.taxBase));
    text($('res-cg-base-sub'), '양도소득금액 − 기본공제 ' + won(r.appliedDeduction) + ' (남은 여력 ' + won(r.deductionHeadroom) + ')');
    text($('res-cg-tax'), won(r.taxPayable));
    text($('res-cg-tax-sub'), '국세 ' + won(r.nationalTax) + ' + 지방소득세 ' + won(r.localTax) + (r.foreignTaxCredit > 0 ? ' − 외국납부세액 ' + won(r.foreignTaxCredit) : ''));

    var alertEl = $('cg-alert');
    if (alertEl) {
      if (r.totalGain <= 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '손익통산 후 양도소득금액이 ' + won(r.totalGain) + ' — 낼 양도소득세가 없습니다. 손실은 다음 해로 이월되지 않으니 같은 해 차익과 통산해야 합니다.';
      } else if (r.status === 'exempt') {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '양도소득금액 ' + won(r.totalGain) + '이(가) 기본공제 250만 원 이하 — 세금은 0원이지만 확정신고 대상입니다(다음 해 5월 1~31일).';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '예상 세금 ' + won(r.taxPayable) + ' = 과세표준 ' + won(r.taxBase) + ' × ' + pct(r.incomeRate * 1.1, 0) + ' (국세 ' + pct(r.incomeRate, 0) + ' + 지방소득세 ' + pct(r.incomeRate * 0.1, 0) + ')'
          + (r.installmentEligible ? ' · 세액 1,000만 원 초과로 2개월 이내 분납 신청이 가능합니다.' : ' · 신고·납부는 다음 해 5월 1~31일(지방소득세는 국세 기한 + 2개월).');
      }
    }

    text($('res-cg-buyusd'), fmtUsd(r.buyPrice) + ' × ' + nf(r.shares) + '주 = ' + fmtUsd(r.buyAmountUSD));
    text($('res-cg-sellusd'), fmtUsd(r.sellPrice) + ' × ' + nf(r.shares) + '주 = ' + fmtUsd(r.sellAmountUSD));
    text($('res-cg-buykrw'), won(r.buyAmountKRW) + ' (환율 ' + nf(r.buyRate) + '원)');
    text($('res-cg-sellkrw'), won(r.sellAmountKRW) + ' (환율 ' + nf(r.sellRate) + '원)');
    text($('res-cg-fee'), won(r.fee));
    text($('res-cg-usdgain'), wonSigned(r.gainUSD * r.sellRate));
    text($('res-cg-fx'), wonSigned(r.fxEffect) + ' (매도금액 × 환율차)');
    text($('res-cg-priceeffect'), wonSigned(r.priceEffect) + ' (주가차 × 매수환율)');
    text($('res-cg-other'), wonSigned(r.otherGain));
    text($('res-cg-deduction'), won(r.appliedDeduction) + ' (남은 기본공제 여력 ' + won(r.deductionHeadroom) + ')');
    text($('res-cg-rate'), pct(r.incomeRate, 0) + ' + 지방소득세 10%(' + pct(r.incomeRate * 0.1, 0) + ') = ' + pct(r.incomeRate * 1.1, 0));
    text($('res-cg-national'), won(r.nationalTax));
    text($('res-cg-local'), won(r.localTax));
    text($('res-cg-foreign'), won(r.foreignTaxCredit));
    text($('res-cg-effective'), pct(r.effectiveRate, 1) + ' (양도소득금액 대비)');

    // 절세 매도 시뮬레이션
    text($('res-cg-sim-base'), won(sim.baseTax));
    text($('res-cg-sim-loss'), won(sim.loss.tax) + ' (통산 후 ' + won(sim.loss.total) + ')');
    text($('res-cg-sim-loss-delta'), sim.loss.saved > 0 ? '−' + won(sim.loss.saved) + ' 절세' : (sim.loss.saved < 0 ? '+' + won(-sim.loss.saved) + ' 증가' : '0원'));
    text($('res-cg-sim-gain'), won(sim.gain.tax) + ' (통산 후 ' + won(sim.gain.total) + ')');
    text($('res-cg-sim-gain-delta'), sim.gain.added > 0 ? '+' + won(sim.gain.added) + ' 증가' : (sim.gain.added < 0 ? '−' + won(-sim.gain.added) + ' 절세' : '0원'));
    text($('res-cg-sim-split'), won(sim.split.totalTax) + ' (올해 ' + won(sim.split.thisYearTax) + ' + 내년 ' + won(sim.split.nextYearTax) + ')');
    text($('res-cg-sim-split-delta'), sim.split.saved > 0 ? '−' + won(sim.split.saved) + ' 절세' : (sim.split.saved < 0 ? '+' + won(-sim.split.saved) + ' 증가' : '0원'));

    var noteEl = $('cg-sim-note');
    if (noteEl) {
      var notes = [];
      if (sim.taxFreeHeadroom > 0) {
        notes.push('올해 기본공제 여력 ' + won(sim.taxFreeHeadroom) + ' — 이 금액까지는 추가로 차익을 실현해도 세금이 늘지 않습니다.');
      }
      if (sim.loss.amount > 0) {
        if (sim.loss.saved > 0) { notes.push('손실 ' + won(sim.loss.amount) + '을 연말에 확정해 손익통산하면 세금이 ' + won(sim.loss.saved) + ' 줄어듭니다.'); }
        else { notes.push('손실 ' + won(sim.loss.amount) + '을 확정해도 이미 세금이 0원이라 줄어드는 세금이 없습니다.'); }
      }
      if (sim.gain.amount > 0) {
        if (sim.split.saved > 0) { notes.push('추가 차익 ' + won(sim.gain.amount) + '을 올해·내년에 절반씩 매도하면 한 해에 몰아 팔 때보다 ' + won(sim.split.saved) + ' 절약됩니다(두 해 모두 기본공제 250만 원 적용 가정).'); }
        else { notes.push('추가 차익 ' + won(sim.gain.amount) + '을 실현하면 세금이 ' + won(sim.gain.added) + ' 늘어납니다.'); }
      }
      if (!notes.length) { notes.push('추가 차익·손실 금액을 입력하면 손익통산·분할 매도 절세 효과를 비교해 드립니다.'); }
      noteEl.textContent = notes.join(' ');
    }
  }

  function initCapitalGains() {
    var form = $('capital-gains-form');
    if (!form) { return; }
    form.addEventListener('input', updateCapitalGains);
    form.addEventListener('change', updateCapitalGains);
    qsa('.quick-btn[data-cg-shares]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cg-shares').value = btn.getAttribute('data-cg-shares');
        updateCapitalGains();
      });
    });
    qsa('.quick-btn[data-cg-extra-gain]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cg-extra-gain').value = Number(parseFloat(btn.getAttribute('data-cg-extra-gain'))).toLocaleString('ko-KR');
        updateCapitalGains();
      });
    });
    updateCapitalGains();
  }

  /* =====================================================================
   * 20. 상속세 계산기 — 일괄공제 · 배우자공제 · 금융재산 상속공제
   * ===================================================================== */
  function readInheritanceInput() {
    var sEl = qs('input[name="inh-spouse"]:checked');
    var mEl = qs('input[name="inh-spouse-mode"]:checked');
    return {
      estateOther: numVal($('inh-estate-other')),
      financial: numVal($('inh-financial')),
      debt: numVal($('inh-debt')),
      financialDebt: numVal($('inh-fin-debt')),
      priorGift: numVal($('inh-prior-gift')),
      priorGiftDeduction: numVal($('inh-prior-gift-deduction')),
      priorGiftTax: numVal($('inh-prior-gift-tax')),
      spouse: sEl ? sEl.value === 'yes' : true,
      spouseMode: mEl ? mEl.value : 'auto',
      spouseActual: numVal($('inh-spouse-actual')),
      spousePriorGift: numVal($('inh-spouse-prior')),
      children: $('inh-children') ? (parseInt($('inh-children').value, 10) || 0) : 0,
      minorYears: $('inh-minor-years') ? (parseFloat($('inh-minor-years').value) || 0) : 0,
      elderly: $('inh-elderly') ? (parseInt($('inh-elderly').value, 10) || 0) : 0
    };
  }

  function updateInheritance() {
    var input = readInheritanceInput();
    var r = E.calcInheritance(input);

    var sp = input.spouse;
    var manual = sp && input.spouseMode === 'manual';
    var actualEl = $('inh-spouse-actual');
    if (actualEl) { actualEl.disabled = !manual; }
    var modeAuto = document.querySelector('input[name="inh-spouse-mode"][value="auto"]');
    var modeManual = document.querySelector('input[name="inh-spouse-mode"][value="manual"]');
    if (modeAuto) { modeAuto.disabled = !sp; }
    if (modeManual) { modeManual.disabled = !sp; }

    text($('inh-badge'), (r.useLumpSum ? '일괄공제 5억 적용' : (r.spouseOnly ? '배우자 단독상속 · 일괄공제 불가' : '기초+인적공제 적용')) + ' · 배우자 지분 ' + pct(r.spouseRatio, 1) + ' · 금융재산 공제 ' + won(r.financialDeduction));

    text($('res-inh-tax'), won(r.payableTax));
    text($('res-inh-tax-sub'), '산출세액 ' + won(r.computedTax) + ' − 증여세액공제 ' + won(r.giftTaxCredit) + ' − 신고세액공제 ' + won(r.filingCredit));
    text($('res-inh-base'), won(r.taxableBase));
    text($('res-inh-base-sub'), '상속세 과세가액 ' + won(r.taxableEstateValue) + ' − 상속공제 ' + won(r.totalDeduction));
    text($('res-inh-deduction'), won(r.totalDeduction));
    text($('res-inh-deduction-sub'), '기초·인적/일괄 ' + won(r.lumpSumDeduction) + ' + 배우자 ' + won(r.spouseDeduction) + ' + 금융재산 ' + won(r.financialDeduction));
    text($('res-inh-estate'), won(r.taxableEstateValue));
    text($('res-inh-estate-sub'), '부동산·기타 ' + won(r.estateOther) + ' + 금융재산 ' + won(r.financial) + ' − 채무·공과금 ' + won(r.debt) + ' + 사전증여 ' + won(r.priorGift));

    var alertEl = $('inh-alert');
    if (alertEl) {
      if (r.taxableBase === 0 || r.belowMinimum) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '상속공제 한도 내입니다 — 낼 상속세가 없습니다. (과세표준 ' + won(r.taxableBase) + (r.belowMinimum ? ', 50만 원 미만은 부과하지 않음' : '') + ')';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '과세표준 ' + won(r.taxableBase) + ' × ' + pct(r.appliedRate, 0) + ' − 누진공제 ' + won(r.progressiveDeduction) + ' = 산출세액 ' + won(r.computedTax) + (r.capApplied ? ' · 공제한도 ' + won(r.deductionCap) + ' 적용' : '') + ' · 기한 내 신고 시 3% 공제 후 ' + won(r.payableTax);
      }
    }

    text($('res-inh-gross'), won(r.grossEstate));
    text($('res-inh-debt'), won(r.debt) + (r.financialDebt > 0 ? ' (금융채무 ' + won(r.financialDebt) + ')' : ''));
    text($('res-inh-prior-gift'), won(r.priorGift) + (r.priorGift > 0 ? ' (과세표준 ' + won(r.giftTaxable) + ')' : ''));
    text($('res-inh-personal'), won(r.basePersonal) + ' (기초 2억 + 자녀 ' + r.children + '명 × 5,000만' + (r.minorYears > 0 ? ' + 미성년 연수 ' + r.minorYears + '년' : '') + (r.elderly > 0 ? ' + 65세 이상 ' + r.elderly + '명' : '') + ')');
    text($('res-inh-lump'), won(r.lumpSumDeduction) + (r.useLumpSum ? ' (일괄공제 5억 적용)' : (r.spouseOnly ? ' (배우자 단독상속 — 일괄공제 불가)' : ' (기초+인적공제가 5억보다 큼)')));
    text($('res-inh-spouse'), won(r.spouseDeduction) + (r.hasSpouse ? (r.spouseMinApplied ? ' (최소 5억 적용)' : (r.spouseDeduction < Math.min(r.spouseActual, r.spouseLimit) ? '' : '')) : ' (배우자 없음)'));
    text($('res-inh-spouse-actual'), r.hasSpouse ? won(r.spouseActual) + ' (' + (r.spouseMode === 'manual' ? '직접 입력' : '법정상속분 ' + pct(r.spouseRatio, 1) + ' 자동') + ')' : '—');
    text($('res-inh-spouse-limit'), r.hasSpouse ? won(r.spouseLimit) + ' (30억 한도)' : '—');
    text($('res-inh-netfin'), won(r.netFinancial));
    text($('res-inh-financial'), won(r.financialDeduction) + (r.netFinancial > 0 ? ' (순금융재산의 최대 20%·2억 한도)' : ''));
    text($('res-inh-cap'), won(r.deductionCap) + (r.giftTaxable > 0 ? ' (과세가액 − 가산 증여재산 과세표준 ' + won(r.giftTaxable) + ')' : ' (상속세 과세가액)'));
    text($('res-inh-total-ded'), won(r.totalDeduction) + (r.capApplied ? ' (한도 적용 · 요청 공제 ' + won(r.deductionBeforeCap) + ')' : ''));
    text($('res-inh-base-row'), won(r.taxableBase));
    text($('res-inh-bracket'), pct(r.appliedRate, 0) + (r.appliedRate > 0 ? ' · 누진공제 ' + won(r.progressiveDeduction) : ''));
    text($('res-inh-computed'), won(r.computedTax));
    text($('res-inh-gift-credit'), won(r.giftTaxCredit) + ' (한도 ' + won(r.giftCreditLimit) + ')');
    text($('res-inh-filing'), won(r.filingCredit));
    text($('res-inh-payable'), won(r.payableTax));
    text($('res-inh-effective'), pct(r.effectiveRate, 2) + ' (총 상속재산 대비)');

    var gc = r.giftCompare;
    if (gc) {
      text($('res-inh-gift-perchild'), won(gc.perChild));
      text($('res-inh-gift-tax'), won(gc.totalGiftTax) + ' (자녀 1인당 ' + won(gc.perChildTax) + ')');
      text($('res-inh-compare-tax'), won(r.payableTax));
      text($('res-inh-compare-diff'), gc.difference < 0 ? '상속이 ' + won(-gc.difference) + ' 적음' : (gc.difference > 0 ? '증여가 ' + won(gc.difference) + ' 적음' : '같음'));
    } else {
      text($('res-inh-gift-perchild'), '—');
      text($('res-inh-gift-tax'), '자녀가 없으면 비교하지 않습니다.');
      text($('res-inh-compare-tax'), won(r.payableTax));
      text($('res-inh-compare-diff'), '—');
    }
  }

  function initInheritance() {
    var form = $('inheritance-form');
    if (!form) { return; }
    form.addEventListener('input', updateInheritance);
    form.addEventListener('change', updateInheritance);
    qsa('.quick-btn[data-inh-estate-other]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('inh-estate-other').value = Number(parseFloat(btn.getAttribute('data-inh-estate-other'))).toLocaleString('ko-KR');
        updateInheritance();
      });
    });
    qsa('.quick-btn[data-inh-financial]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('inh-financial').value = Number(parseFloat(btn.getAttribute('data-inh-financial'))).toLocaleString('ko-KR');
        updateInheritance();
      });
    });
    updateInheritance();
  }

  /* =====================================================================
   * 21. 연말정산 신용카드·체크카드·현금영수증 소득공제 최적화 계산기
   * ===================================================================== */
  function readCardDeductionInput() {
    var yEl = qs('input[name="cd-year"]:checked');
    var tEl = qs('input[name="cd-transit-method"]:checked');
    return {
      year: yEl ? yEl.value : '2026',
      gross: numVal($('cd-gross')),
      credit: numVal($('cd-credit')),
      checkCard: numVal($('cd-check')),
      market: numVal($('cd-market')),
      transit: numVal($('cd-transit')),
      culture: numVal($('cd-culture')),
      children: $('cd-children') ? (parseInt($('cd-children').value, 10) || 0) : 0,
      transitMethod: tEl ? tEl.value : 'credit'
    };
  }

  var CD_LABELS = { credit: '신용카드', check: '체크·현금', market: '전통시장', transit: '대중교통', culture: '문화체육' };

  function updateCardDeduction() {
    var input = readCardDeductionInput();
    var r = E.calcCardDeduction(input);
    var sim = E.simulateCardSpend(input, numVal($('cd-extra')));
    var is2027 = r.year === '2027';

    text($('cd-badge'), r.year + '년 귀속(' + r.settle + ') · 문턱 ' + won(r.threshold) + ' · 기본한도 ' + won(r.baseLimit) + (is2027 ? ' · 2027년 개정 반영' : ''));

    text($('res-cd-deduction'), won(r.deduction));
    text($('res-cd-deduction-sub'), '기본 ' + won(r.basePart) + ' + 추가 ' + won(r.extraPart) + ' (현재 구성 최대 ' + won(r.maxDeduction) + ')');
    text($('res-cd-saving'), won(r.saving));
    text($('res-cd-saving-sub'), '추정 한계세율 ' + pct(r.marginalRate, 0) + ' + 지방세 → ' + pct(r.marginalRateLocal, 1) + ' (부양가족 없는 근로자 가정)');
    text($('res-cd-threshold'), won(r.threshold));
    text($('res-cd-threshold-sub'), r.passed ? '초과 ' + won(r.exceeded) + ' (사용 ' + won(r.totalSpend) + ')' : '부족 ' + won(r.shortfall) + ' (사용 ' + won(r.totalSpend) + ')');
    text($('res-cd-headroom'), won(r.remainingHeadroom));
    text($('res-cd-headroom-sub'), r.limitReached ? '한도 도달 — 추가 지출로 공제 증가 없음' : '체크·현금 30% · 전통시장 40%가 신용 15%보다 유리');

    var alertEl = $('cd-alert');
    if (alertEl) {
      if (!r.passed) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '총급여 25% 문턱(' + won(r.threshold) + ')에 ' + won(r.shortfall) + ' 부족해 지금은 소득공제가 0원입니다. 문턱까지는 신용카드로 채우고, 문턱을 넘는 금액부터 체크·현금(30%)·전통시장(40%)을 쓰는 것이 유리합니다.';
      } else if (r.limitReached) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '소득공제 한도(' + won(r.maxDeduction) + ')에 도달했습니다 — 추가 사용은 공제에 영향을 주지 않습니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '문턱 통과 — 남은 공제 여유 ' + won(r.remainingHeadroom) + '. 추가 지출은 체크·현금(30%)·전통시장(40%)이 신용(15%)보다 유리합니다.';
      }
    }

    text($('res-cd-total'), won(r.totalSpend));
    text($('res-cd-exceed'), won(r.exceeded));
    text($('res-cd-raw'), won(r.rawDeduction));
    text($('res-cd-take'), '−' + won(r.thresholdDeduction));
    text($('res-cd-after'), won(r.afterThreshold));
    text($('res-cd-baselimit'), won(r.baseLimit) + (r.childBonus > 0 ? ' (자녀 가산 ' + won(r.childBonus) + ')' : ''));
    text($('res-cd-basepart'), won(r.basePart));
    text($('res-cd-extralimit'), won(r.extraLimit) + (is2027 ? ' (2027년 개정)' : ''));
    text($('res-cd-extracat'), won(r.extraCategoryDeduction) + (is2027 ? ' (전통시장 + 문화체육)' : ' (전통시장 + 대중교통 + 문화체육)'));
    text($('res-cd-extra'), won(r.extraPart));
    text($('res-cd-max'), won(r.maxDeduction));
    text($('res-cd-rate'), pct(r.marginalRate, 0) + ' + 지방세 = ' + pct(r.marginalRateLocal, 1));

    ['credit', 'check', 'market', 'transit', 'culture'].forEach(function (m) {
      var o = sim.options[m];
      var el = $('res-cd-sim-' + m);
      if (!el) { return; }
      if (o.deltaDeduction > 0) {
        el.textContent = '+' + won(o.deltaDeduction) + ' (절세 +' + won(o.deltaSaving) + ')';
      } else {
        el.textContent = '0원 (문턱·한도 흡수)';
      }
    });

    var noteEl = $('cd-sim-note');
    if (noteEl) {
      if (sim.amount <= 0) {
        noteEl.textContent = '추가 지출 금액을 입력하면 결제수단별 소득공제 증가분을 비교해 드립니다.';
      } else if (r.limitReached) {
        noteEl.textContent = '이미 공제 한도에 도달해 추가 ' + won(sim.amount) + '을 어느 수단으로 써도 소득공제는 늘지 않습니다.';
      } else if (!r.passed) {
        var gap = r.shortfall;
        if (sim.amount <= gap) {
          noteEl.textContent = '아직 문턱까지 ' + won(gap) + ' 남았습니다. 추가 ' + won(sim.amount) + '은 어느 카드로 써도 이번엔 공제 0원 — 문턱까지 남은 ' + won(gap) + '은 신용카드로 채우고, 문턱을 넘는 지출부터 체크·현금(30%)·전통시장(40%)이 유리합니다.';
        } else {
          noteEl.textContent = '추가 ' + won(sim.amount) + '으로 문턱을 넘으면 ' + CD_LABELS[sim.bestMethod] + ' 결제가 가장 유리합니다(공제 +' + won(sim.bestDelta) + ', 절세 +' + won(sim.options[sim.bestMethod].deltaSaving) + '). 문턱 통과 전 ' + won(gap) + '은 신용카드로 채우세요.';
        }
      } else {
        noteEl.textContent = '추가 ' + won(sim.amount) + '은 ' + CD_LABELS[sim.bestMethod] + ' 결제가 가장 유리합니다(공제 +' + won(sim.bestDelta) + ', 절세 +' + won(sim.options[sim.bestMethod].deltaSaving) + ') — 신용카드는 +' + won(sim.options.credit.deltaDeduction) + ', 체크·현금은 +' + won(sim.options.check.deltaDeduction) + '입니다.';
      }
    }
  }

  function initCardDeduction() {
    var form = $('card-deduction-form');
    if (!form) { return; }
    form.addEventListener('input', updateCardDeduction);
    form.addEventListener('change', updateCardDeduction);
    qsa('.quick-btn[data-cd-gross]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cd-gross').value = Number(parseFloat(btn.getAttribute('data-cd-gross'))).toLocaleString('ko-KR');
        updateCardDeduction();
      });
    });
    qsa('.quick-btn[data-cd-extra]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cd-extra').value = Number(parseFloat(btn.getAttribute('data-cd-extra'))).toLocaleString('ko-KR');
        updateCardDeduction();
      });
    });
    updateCardDeduction();
  }

  /* =====================================================================
   * 22. 복리·적립식 투자 계산기 (S&P500·배당 재투자 세전/세후)
   * ===================================================================== */
  var CP_LABELS = { general: '일반 15.4%', overseas: '해외주식 22%', isa: 'ISA 9.9%', taxfree: '비과세·과세이연' };

  function readCompoundInput() {
    var tEl = qs('input[name="cp-tax"]:checked');
    return {
      initial: numVal($('cp-initial')),
      monthly: numVal($('cp-monthly')),
      annualReturn: $('cp-return') ? (parseFloat($('cp-return').value) || 0) : 0,
      years: $('cp-years') ? (parseFloat($('cp-years').value) || 0) : 0,
      taxType: tEl ? tEl.value : 'general',
      inflation: $('cp-inflation') ? (parseFloat($('cp-inflation').value) || 0) : 0
    };
  }

  function updateCompound() {
    var input = readCompoundInput();
    var r = E.calcCompound(input);

    text($('cp-badge'), r.years + '년 · 연 ' + pct(r.annualReturn, 1) + ' · 월 ' + won(r.monthly) + ' 적립 · ' + CP_LABELS[r.taxType]);

    text($('res-cp-aftertax'), won(r.afterTaxAssets));
    text($('res-cp-aftertax-sub'), '납입 원금 ' + won(r.contributions) + ' 대비 ×' + r.multiple.toFixed(2));
    text($('res-cp-gross'), won(r.grossAssets));
    text($('res-cp-gross-sub'), '세전 수익 ' + won(r.gain));
    text($('res-cp-tax'), won(r.tax));
    text($('res-cp-tax-sub'), r.taxType === 'taxfree' ? '비과세·과세이연 계좌 가정' : CP_LABELS[r.taxType] + ' · 세율 ' + pct(r.taxRate, 1));
    text($('res-cp-bonus'), won(r.compoundingBonus));
    text($('res-cp-bonus-sub'), '단리 이자 ' + won(r.simpleInterest) + ' 대비 복리 효과');

    var alertEl = $('cp-alert');
    if (alertEl) {
      if (r.contributions <= 0 || r.years <= 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '초기 원금·월 적립금·기간을 입력하면 복리 수익을 계산합니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '세전 ' + won(r.grossAssets) + ' − 세금 ' + won(r.tax) + ' = 세후 ' + won(r.afterTaxAssets)
          + ' · 세후 수익률 ' + pct(r.afterTaxReturnPct, 1)
          + ' · 물가상승 ' + pct(r.inflation, 1) + ' 반영 실질 구매력 ' + won(r.realValue);
      }
    }

    // 복리 효과 시각화 (연도별 납입 원금 vs 수익)
    var chart = $('cp-chart');
    if (chart) {
      var maxBal = 0;
      for (var i = 0; i < r.schedule.length; i++) {
        if (r.schedule[i].balance > maxBal) { maxBal = r.schedule[i].balance; }
      }
      var cols = [];
      for (var j = 0; j < r.schedule.length; j++) {
        var s = r.schedule[j];
        var hC = maxBal > 0 ? (s.contributions / maxBal * 100) : 0;
        var hG = maxBal > 0 ? (s.gain / maxBal * 100) : 0;
        cols.push('<span class="growth-col" title="' + s.year + '년 · 원금 ' + won(s.contributions) + ' · 수익 ' + won(s.gain) + '">'
          + '<i class="growth-contrib" style="height:' + hC.toFixed(2) + '%"></i>'
          + '<i class="growth-gain" style="height:' + hG.toFixed(2) + '%"></i></span>');
      }
      chart.innerHTML = cols.join('');
    }
    var axis = $('cp-chart-axis');
    if (axis) {
      if (r.years <= 0) { axis.innerHTML = ''; }
      else {
        var ticks = [1];
        if (r.years > 1) {
          var q = Math.round(r.years / 4);
          var cand = [1 + Math.round((r.years - 1) / 4), 1 + Math.round((r.years - 1) / 2), 1 + Math.round((r.years - 1) * 3 / 4), r.years];
          for (var t = 0; t < cand.length; t++) {
            if (cand[t] > ticks[ticks.length - 1]) { ticks.push(cand[t]); }
          }
          void q;
        }
        axis.innerHTML = ticks.map(function (y) { return '<span>' + y + '년</span>'; }).join('');
      }
    }
    text($('cp-leg-contrib'), won(r.contributions));
    text($('cp-leg-gain'), won(r.gain));
    text($('cp-leg-tax'), won(r.tax));

    text($('res-cp-contrib'), won(r.contributions));
    text($('res-cp-gross2'), won(r.grossAssets));
    text($('res-cp-gain2'), won(r.gain));
    text($('res-cp-tax2'), '−' + won(r.tax));
    text($('res-cp-aftertax2'), won(r.afterTaxAssets));
    text($('res-cp-aftertaxgain'), won(r.afterTaxGain));
    text($('res-cp-simple'), won(r.simpleInterest));
    text($('res-cp-bonus2'), won(r.compoundingBonus));
    text($('res-cp-real'), won(r.realValue) + ' (물가 ' + pct(r.inflation, 1) + ' 기준)');
    text($('res-cp-multiple'), '×' + r.multiple.toFixed(2));

    ['general', 'overseas', 'isa', 'taxfree'].forEach(function (k) {
      var b = r.byTax[k];
      var el = $('res-cp-bytax-' + k);
      if (el && b) {
        el.textContent = '세금 ' + won(b.tax) + ' · 세후 ' + won(b.afterTaxAssets);
      }
    });

    var body = $('cp-schedule-body');
    if (body) {
      var rows = [];
      for (var y = 0; y < r.schedule.length; y++) {
        var row = r.schedule[y];
        rows.push('<tr><td>' + row.year + '년</td><td>' + won(row.contributions) + '</td><td>' + won(row.balance) + '</td><td>' + won(row.gain) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initCompound() {
    var form = $('compound-form');
    if (!form) { return; }
    form.addEventListener('input', updateCompound);
    form.addEventListener('change', updateCompound);
    qsa('.quick-btn[data-cp-initial]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cp-initial').value = Number(parseFloat(btn.getAttribute('data-cp-initial'))).toLocaleString('ko-KR');
        updateCompound();
      });
    });
    qsa('.quick-btn[data-cp-monthly]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cp-monthly').value = Number(parseFloat(btn.getAttribute('data-cp-monthly'))).toLocaleString('ko-KR');
        updateCompound();
      });
    });
    qsa('.quick-btn[data-cp-years]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('cp-years').value = btn.getAttribute('data-cp-years');
        updateCompound();
      });
    });
    updateCompound();
  }

  /* =====================================================================
   * 23. 전세보증금 반환보증료 · 전세사기 안전도 계산기
   * ===================================================================== */
  var JI_TYPE = { apartment: '아파트·오피스텔', other: '기타 주택(빌라·연립·다세대·단독·다가구)' };
  var JI_REGION = { metro: '수도권(7억 원 이하)', other: '수도권 외(5억 원 이하)' };
  var JI_RISK = { safe: '안전', caution: '주의', danger: '위험' };

  function readJeonseInsInput() {
    var yEl = qs('input[name="ji-year"]:checked');
    var bEl = qs('input[name="ji-price-base"]:checked');
    var rEl = qs('input[name="ji-region"]:checked');
    return {
      year: yEl ? yEl.value : '2026',
      deposit: numVal($('ji-deposit')),
      monthlyRent: numVal($('ji-monthly')),
      housePrice: numVal($('ji-price')),
      priceBase: bEl ? bEl.value : 'market',
      seniorDebt: numVal($('ji-senior')),
      housingType: $('ji-type') ? $('ji-type').value : 'apartment',
      region: rEl ? rEl.value : 'metro',
      contractYears: $('ji-years') ? (parseFloat($('ji-years').value) || 2) : 2,
      discount: $('ji-discount') ? $('ji-discount').value : 'none',
      eContract: $('ji-econtract') ? $('ji-econtract').checked : false
    };
  }

  function updateJeonseIns() {
    var input = readJeonseInsInput();
    var r = E.calcJeonseInsurance(input);

    text($('ji-badge'), (input.housingType === 'other' ? '기타 주택' : '아파트') + ' · ' + (input.region === 'other' ? '지방' : '수도권')
      + ' · 부채비율 ' + pct(r.debtRatio, 1) + ' · HUG 연 ' + pct(r.hugEffectiveRate, 3) + ' · ' + r.contractYears + '년');

    text($('res-ji-hugfee'), won(r.hugFee));
    text($('res-ji-hugfee-sub'), r.contractYears + '년 계약 · 연 ' + won(r.hugFeeAnnual)
      + (r.eligible ? '' : ' · 가입 조건 미충족(참고)') + ' · 할인·할증 전 ' + won(r.hugFeeBase));
    text($('res-ji-hugrate'), pct(r.hugEffectiveRate, 3));
    text($('res-ji-hugrate-sub'), '기본 ' + pct(r.hugBaseRate, 3) + (r.surchargeApplied ? ' × 1.1 할증' : '')
      + (r.discountRate > 0 ? ' · 할인 ' + pct(r.discountRate, 0) : '') + (r.eDiscount > 0 ? ' · 전자계약 3%' : ''));
    text($('res-ji-limit'), won(r.hugLimit));
    text($('res-ji-limit-sub'), '주택가액 ' + won(r.houseValue) + ' − 선순위 ' + won(r.seniorDebt));
    text($('res-ji-debtratio'), pct(r.debtRatio, 1));
    text($('res-ji-debtratio-sub'), '전세가율 ' + pct(r.jeonseRatio, 1) + ' · 선순위 포함 ' + pct(r.combinedRatio, 1) + ' · ' + JI_RISK[r.riskLevel]);

    var alertEl = $('ji-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '전세보증금과 주택가격(매매시세 또는 공시가격)을 입력하세요.';
      } else if (r.eligible) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = 'HUG 전세보증금반환보증 가입 조건 충족 — 부채비율 ' + pct(r.debtRatio, 1) + '(90% 룰), 선순위 비율 ' + pct(r.seniorRatio, 1) + '(60% 이내), 보증금 ' + won(r.effectiveDeposit) + ' ≤ 상한 ' + won(r.regionCap)
          + '. 예상 보증료 ' + won(r.hugFee) + ' (' + r.contractYears + '년).';
      } else {
        var why = [];
        if (!r.capOk) { why.push('보증금 상한 ' + won(r.regionCap) + ' 초과'); }
        if (!r.seniorOk) { why.push('선순위채권이 주택가격의 60% 초과'); }
        if (!r.debtOk) { why.push('부채비율 100% 초과(보증한도 ' + won(r.hugLimit) + ' < 보증금 ' + won(r.effectiveDeposit) + ')'); }
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = 'HUG 가입 조건 미충족 — ' + why.join(' · ') + '. SGI(전세금보장신용보험) 또는 HF 가능 여부를 함께 확인하세요.';
      }
    }

    text($('res-ji-hug-fee'), won(r.hugFee) + (r.eligible ? '' : ' (조건 미충족 · 참고)'));
    text($('res-ji-hug-r'), '연 ' + pct(r.hugEffectiveRate, 3) + ' (기본 ' + pct(r.hugBaseRate, 3) + ')');
    text($('res-ji-hf-fee'), r.hfEligible ? won(r.hfFee) : '—');
    text($('res-ji-hf-r'), 'LTV ' + pct(r.hfLtv, 1) + ' → 연 ' + pct(r.hfRate, 3) + (r.hfEligible ? ' (HF 전세자금보증 이용자 한정)' : ' (조건 미충족)'));
    text($('res-ji-sgi-fee'), r.sgiEligible ? won(r.sgiFee) : '—');
    text($('res-ji-sgi-r'), 'LTV ' + pct(r.sgiLtv, 1) + ' · 연 ' + pct(r.sgiRate, 3) + (r.sgiEligible ? '' : ' (한도 초과)'));

    text($('res-ji-effective'), won(r.effectiveDeposit) + (r.convertedMonthly > 0 ? ' (월세 환산 ' + won(r.convertedMonthly) + ' · 전환율 ' + pct(r.conversionRate, 1) + ')' : ''));
    text($('res-ji-houseprice'), won(r.housePrice) + (r.priceBase === 'official' ? ' (공시가격 × 140%)' : ' (매매시세)'));
    text($('res-ji-housevalue'), won(r.houseValue) + ' (주택가격 × 90%)');
    text($('res-ji-senior'), won(r.seniorDebt) + ' (주택가격의 ' + pct(r.seniorRatio, 1) + ')');
    text($('res-ji-jratio'), pct(r.jeonseRatio, 1));
    text($('res-ji-combined'), pct(r.combinedRatio, 1));
    text($('res-ji-debtratio2'), pct(r.debtRatio, 1) + ' (기준 90% 룰 · 100% 이하)');
    text($('res-ji-huglimit'), won(r.hugLimit));
    text($('res-ji-seniorlimit'), won(r.housePrice * 0.60) + ' (주택가격의 60%)');
    text($('res-ji-cap'), won(r.regionCap) + ' (' + (input.region === 'other' ? '수도권 외' : '수도권') + ')');
    text($('res-ji-surcharge'), r.surchargeApplied ? '10% 할증 (선순위 > 주택가액 50%)' : '없음');
    text($('res-ji-discount'), (r.discountRate > 0 ? '사회배려 ' + pct(r.discountRate, 0) : '없음') + (r.eDiscount > 0 ? ' + 부동산 전자계약 3%' : ''));
    text($('res-ji-hugbase'), won(r.hugFeeBase));
    text($('res-ji-hugfee2'), won(r.hugFee));
    text($('res-ji-hfltv'), pct(r.hfLtv, 1) + ' → 연 ' + pct(r.hfRate, 3) + (r.hfEligible ? ' · ' + won(r.hfFee) : ' · 조건 미충족'));
    text($('res-ji-sgilgtv'), pct(r.sgiLtv, 1) + ' → 연 ' + pct(r.sgiRate, 3) + (r.sgiEligible ? ' · ' + won(r.sgiFee) : ' · 한도 초과'));
    text($('res-ji-rule126'), r.official126
      ? won(r.official126.limit) + ' (보증금+선순위 ' + won(r.official126.combined) + ') · ' + (r.official126.ok ? '충족' : '초과')
      : '공시가격으로 입력하면 자동 확인');
    text($('res-ji-stress'), '시세 10% 하락(' + won(r.stress.priceDown) + ') 시 부채비율 ' + pct(r.stress.debtRatio, 1) + ' · ' + (r.stress.eligible ? '가입 가능' : '가입 불가'));
    text($('ji-risk'), JI_RISK[r.riskLevel] + ' — 전세가율 ' + pct(r.jeonseRatio, 1) + ' · 선순위 포함 ' + pct(r.combinedRatio, 1) + ' (70% 미만 안전 / 70~80% 주의 / 80% 이상 위험)');
    var riskEl = $('ji-risk');
    if (riskEl) { riskEl.className = 'alert ' + (r.riskLevel === 'safe' ? 'ok' : (r.riskLevel === 'caution' ? '' : 'error')); }
  }

  function initJeonseIns() {
    var form = $('jeonse-ins-form');
    if (!form) { return; }
    form.addEventListener('input', updateJeonseIns);
    form.addEventListener('change', updateJeonseIns);
    qsa('.quick-btn[data-ji-deposit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ji-deposit').value = Number(parseFloat(btn.getAttribute('data-ji-deposit'))).toLocaleString('ko-KR');
        updateJeonseIns();
      });
    });
    qsa('.quick-btn[data-ji-price]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ji-price').value = Number(parseFloat(btn.getAttribute('data-ji-price'))).toLocaleString('ko-KR');
        updateJeonseIns();
      });
    });
    qsa('.quick-btn[data-ji-senior]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ji-senior').value = Number(parseFloat(btn.getAttribute('data-ji-senior'))).toLocaleString('ko-KR');
        updateJeonseIns();
      });
    });
    updateJeonseIns();
  }

  /* =====================================================================
   * 24. 주택담보대출 중도상환·조기상환 절감 이자 계산기
   * ===================================================================== */
  var ME_METHOD = { equalPayment: '원리금균등', equalPrincipal: '원금균등' };

  function readMortgageEarlyInput() {
    var mEl = qs('input[name="me-method"]:checked');
    var moEl = qs('input[name="me-mode"]:checked');
    return {
      balance: numVal($('me-balance')),
      annualRate: $('me-rate') ? (parseFloat($('me-rate').value) || 0) : 0,
      remainMonths: $('me-remain') ? (parseInt($('me-remain').value, 10) || 0) : 0,
      method: mEl ? mEl.value : 'equalPayment',
      elapsedMonths: numVal($('me-elapsed')),
      prepay: numVal($('me-prepay')),
      feeRate: ($('me-fee-rate') ? (parseFloat($('me-fee-rate').value) || 0) : 0) / 100,
      annualFree: numVal($('me-free')),
      includeFee: $('me-include-fee') ? $('me-include-fee').checked : true,
      mode: moEl ? moEl.value : 'shorten'
    };
  }

  function updateMortgageEarly() {
    var input = readMortgageEarlyInput();
    var r = E.calcMortgageEarly(input);
    var shortenMode = r.mode !== 'reduce';

    text($('me-badge'), ME_METHOD[r.method] + ' · ' + r.remainMonths + '개월 남음 · ' + r.elapsedMonths + '개월 경과 · 수수료율 ' + pct(r.feeRate, 2)
      + (r.feeWaived ? ' · 3년 경과 면제' : ' · 잔존 ' + Math.round(r.remainingFeeDays) + '일'));

    text($('res-me-interest'), won(r.interestSaved));
    text($('res-me-interest-sub'), shortenMode ? '월 납입액 유지 · 만기 단축 기준' : '만기 유지 · 월 납입액 감소 기준');
    text($('res-me-fee'), won(r.fee));
    text($('res-me-fee-sub'), r.feeWaived ? '3년 경과 — 수수료 면제'
      : (r.includeFee ? '잔존 ' + Math.round(r.remainingFeeDays) + '일 ÷ ' + Math.round(r.feePeriodDays) + '일 × ' + pct(r.feeRate, 2) : '수수료 미포함(면제 가정)'));
    text($('res-me-net'), won(r.netSaving));
    text($('res-me-net-sub'), '절감 이자 ' + won(r.interestSaved) + ' − 수수료 ' + won(r.fee));

    if (shortenMode) {
      text($('me-kpi4-name'), '만기 단축');
      text($('res-me-kpi4'), r.shorten.monthsSaved + '개월');
      text($('res-me-kpi4-sub'), '남은 기간 ' + r.remainMonths + '개월 → ' + r.shorten.months + '개월 (월 ' + won(r.shorten.monthlyPayment) + ' 유지)');
    } else {
      text($('me-kpi4-name'), '월 납입액 감소');
      text($('res-me-kpi4'), won(r.reduce.monthlyReduction));
      text($('res-me-kpi4-sub'), '월 ' + won(r.baseMonthlyPayment) + ' → ' + won(r.reduce.monthlyPayment) + ' (만기 ' + r.remainMonths + '개월 유지)');
    }

    var alertEl = $('me-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '대출 잔액·금리·남은 기간을 확인하세요.';
      } else if (r.prepayAmount <= 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert';
        alertEl.textContent = '중도상환할 원금을 입력하면 절감 이자와 중도상환수수료를 비교합니다.';
      } else if (r.netSaving > 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '이 상환은 유리합니다 — 절감 이자 ' + won(r.interestSaved) + ' − 수수료 ' + won(r.fee) + ' = 순절감 ' + won(r.netSaving)
          + '. ' + (r.feeWaived ? '대출 실행 3년 경과로 수수료가 면제됩니다. ' : '')
          + (shortenMode ? '월 납입액을 그대로 두면 만기가 ' + r.shorten.monthsSaved + '개월 단축됩니다.' : '만기를 유지하면 월 납입액이 ' + won(r.reduce.monthlyReduction) + ' 줄어듭니다.');
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '절감 이자 ' + won(r.interestSaved) + '가 중도상환수수료 ' + won(r.fee) + '보다 적어 지금 상환은 불리합니다(순절감 ' + won(r.netSaving)
          + '). 3년 경과 후(수수료 면제)나 연간 면제 한도 활용을 확인하세요.';
      }
    }

    text($('res-me-shorten-monthly'), won(r.shorten.monthlyPayment) + ' 유지');
    text($('res-me-shorten-term'), r.shorten.monthsSaved + '개월 단축 (' + r.remainMonths + '→' + r.shorten.months + ')');
    text($('res-me-shorten-interest'), won(r.shorten.interestSaved));
    text($('res-me-reduce-monthly'), won(r.reduce.monthlyPayment));
    text($('res-me-reduce-cut'), won(r.reduce.monthlyReduction) + ' 감소');
    text($('res-me-reduce-interest'), won(r.reduce.interestSaved));

    text($('res-me-balance'), won(r.balance));
    text($('res-me-prepay'), won(r.prepayAmount) + ' (' + pct(r.prepayRatio, 1) + ')');
    text($('res-me-newbalance'), won(r.newBalance));
    text($('res-me-beforemonthly'), won(r.monthlyPaymentBefore) + (r.method === 'equalPrincipal' ? ' (첫 달)' : ''));
    text($('res-me-beforeinterest'), won(r.totalInterestBefore));
    text($('res-me-shortmonths'), r.shorten.months + '개월 (기존 ' + r.remainMonths + '개월)');
    text($('res-me-shortinterest'), won(r.shorten.totalInterest));
    text($('res-me-reducemonthly'), won(r.reduce.monthlyPayment));
    text($('res-me-reduceinterest'), won(r.reduce.totalInterest));
    text($('res-me-feerate'), pct(r.feeRate, 2) + ' (연)');
    text($('res-me-feedays'), Math.round(r.remainingFeeDays) + '일 ÷ ' + Math.round(r.feePeriodDays) + '일');
    text($('res-me-feebase'), won(r.feeBase) + (r.feeWaived ? ' (3년 경과 면제)' : ''));
    text($('res-me-free'), won(r.annualFree));
    text($('res-me-fee2'), won(r.fee));
    text($('res-me-net2'), won(r.netSaving));
  }

  function initMortgageEarly() {
    var form = $('mortgage-early-form');
    if (!form) { return; }
    form.addEventListener('input', updateMortgageEarly);
    form.addEventListener('change', updateMortgageEarly);
    qsa('.quick-btn[data-me-balance]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('me-balance').value = Number(parseFloat(btn.getAttribute('data-me-balance'))).toLocaleString('ko-KR');
        updateMortgageEarly();
      });
    });
    qsa('.quick-btn[data-me-prepay]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('me-prepay').value = Number(parseFloat(btn.getAttribute('data-me-prepay'))).toLocaleString('ko-KR');
        updateMortgageEarly();
      });
    });
    qsa('.quick-btn[data-me-elapsed]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('me-elapsed').value = btn.getAttribute('data-me-elapsed');
        updateMortgageEarly();
      });
    });
    var fullBtn = $('me-pay-full');
    if (fullBtn) {
      fullBtn.addEventListener('click', function () {
        $('me-prepay').value = Number(numVal($('me-balance'))).toLocaleString('ko-KR');
        updateMortgageEarly();
      });
    }
    updateMortgageEarly();
  }

  /* =====================================================================
   * 25. 퇴직연금 DB형·DC형·퇴직소득세 비교 계산기
   * ===================================================================== */
  function readRetirementInput() {
    return {
      annualSalary: numVal($('rp-salary')),
      years: numVal($('rp-years')),
      salaryGrowth: $('rp-growth') ? (parseFloat($('rp-growth').value) || 0) : 0,
      dcReturn: $('rp-return') ? (parseFloat($('rp-return').value) || 0) : 0
    };
  }

  function updateRetirement() {
    var input = readRetirementInput();
    var r = E.calcRetirementPension(input);

    text($('rp-badge'), '근속 ' + r.years + '년 · 연봉 ' + won(r.annualSalary) + ' · 연봉 상승 ' + pct(r.salaryGrowth, 1) + ' · DC 운용 ' + pct(r.dcReturn, 1));

    text($('res-rp-db'), won(r.dbSeverance));
    text($('res-rp-db-sub'), '퇴직 직전 월 평균임금 ' + won(r.finalMonthlyWage) + ' × ' + r.years + '년');
    text($('res-rp-dc'), won(r.dcBalance));
    text($('res-rp-dc-sub'), '납입 부담금 ' + won(r.dcContributions) + ' + 운용수익 ' + won(r.dcGain));

    var wEl = $('res-rp-winner');
    var wsEl = $('res-rp-winner-sub');
    if (r.winner === 'dc') {
      text(wEl, 'DC형 +' + won(r.diff));
    } else if (r.winner === 'db') {
      text(wEl, 'DB형 +' + won(-r.diff));
    } else {
      text(wEl, '동일');
    }
    text(wsEl, (r.dcBreakEvenReturn === null ? '손익분기 없음' : '손익분기 DC 운용수익률 ' + pct(r.dcBreakEvenReturn, 2))
      + ' · 연봉 상승률 ' + pct(r.salaryGrowth, 1) + (r.winner === 'dc' ? '보다 DC 수익률이 높음' : (r.winner === 'db' ? '보다 DC 수익률이 낮음' : '와 같음')));

    text($('res-rp-aftertax'), won(r.taxDc.afterTax));
    text($('res-rp-aftertax-sub'), 'DC형 세후 · 퇴직소득세 ' + won(r.taxDc.totalTax) + ' (지방소득세 포함)');

    var alertEl = $('rp-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '연봉과 근속연수(1년 이상)를 입력하면 DB형·DC형 퇴직급여와 퇴직소득세를 계산합니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = (r.winner === 'dc'
          ? 'DC형이 DB형보다 ' + won(r.diff) + ' 많습니다.'
          : (r.winner === 'db' ? 'DB형이 DC형보다 ' + won(-r.diff) + ' 많습니다.' : 'DB형과 DC형이 같습니다.'))
          + ' DB형 세후 ' + won(r.taxDb.afterTax) + ' · DC형 세후 ' + won(r.taxDc.afterTax)
          + ' · 손익분기 DC 운용수익률 ' + (r.dcBreakEvenReturn === null ? '—' : pct(r.dcBreakEvenReturn, 2));
      }
    }

    text($('res-rp-final-salary'), won(r.finalYearSalary));
    text($('res-rp-final-monthly'), won(r.finalMonthlyWage));
    text($('res-rp-db-pay'), won(r.dbSeverance));
    text($('res-rp-dc-contrib'), won(r.dcContributions));
    text($('res-rp-dc-gain'), won(r.dcGain));
    text($('res-rp-dc-bal'), won(r.dcBalance));

    text($('res-rp-db-serviceded'), won(r.taxDb.serviceDeduction));
    text($('res-rp-dc-serviceded'), won(r.taxDc.serviceDeduction));
    text($('res-rp-db-converted'), won(r.taxDb.convertedSalary));
    text($('res-rp-dc-converted'), won(r.taxDc.convertedSalary));
    text($('res-rp-db-convded'), won(r.taxDb.convertedDeduction));
    text($('res-rp-dc-convded'), won(r.taxDc.convertedDeduction));
    text($('res-rp-db-taxable'), won(r.taxDb.taxableBase));
    text($('res-rp-dc-taxable'), won(r.taxDc.taxableBase));
    text($('res-rp-db-rate'), pct(r.taxDb.appliedRate, 0) + (r.taxDb.progressiveDeduction > 0 ? ' · 누진공제 ' + won(r.taxDb.progressiveDeduction) : ''));
    text($('res-rp-dc-rate'), pct(r.taxDc.appliedRate, 0) + (r.taxDc.progressiveDeduction > 0 ? ' · 누진공제 ' + won(r.taxDc.progressiveDeduction) : ''));
    text($('res-rp-db-incometax'), won(r.taxDb.incomeTax));
    text($('res-rp-dc-incometax'), won(r.taxDc.incomeTax));
    text($('res-rp-db-local'), won(r.taxDb.localTax));
    text($('res-rp-dc-local'), won(r.taxDc.localTax));
    text($('res-rp-db-total'), won(r.taxDb.totalTax));
    text($('res-rp-dc-total'), won(r.taxDc.totalTax));
    text($('res-rp-db-aftertax'), won(r.taxDb.afterTax));
    text($('res-rp-dc-aftertax'), won(r.taxDc.afterTax));
    text($('res-rp-db-eff'), pct(r.taxDb.effectiveRate, 2));
    text($('res-rp-dc-eff'), pct(r.taxDc.effectiveRate, 2));

    text($('res-rp-db-p10'), won(r.taxDb.pensionTax.upTo10));
    text($('res-rp-dc-p10'), won(r.taxDc.pensionTax.upTo10));
    text($('res-rp-db-p20'), won(r.taxDb.pensionTax.upTo20));
    text($('res-rp-dc-p20'), won(r.taxDc.pensionTax.upTo20));
    text($('res-rp-db-pover'), won(r.taxDb.pensionTax.over20));
    text($('res-rp-dc-pover'), won(r.taxDc.pensionTax.over20));

    var body = $('rp-schedule-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < r.schedule.length; i++) {
        var row = r.schedule[i];
        rows.push('<tr><td>' + row.year + '년</td><td>' + won(row.yearSalary) + '</td><td>' + won(row.contribution)
          + '</td><td>' + won(row.dcBalance) + '</td><td>' + won(row.dbSeverance) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initRetirement() {
    var form = $('retirement-pension-form');
    if (!form) { return; }
    form.addEventListener('input', updateRetirement);
    form.addEventListener('change', updateRetirement);
    qsa('.quick-btn[data-rp-salary]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('rp-salary').value = Number(parseFloat(btn.getAttribute('data-rp-salary'))).toLocaleString('ko-KR');
        updateRetirement();
      });
    });
    qsa('.quick-btn[data-rp-years]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('rp-years').value = btn.getAttribute('data-rp-years');
        updateRetirement();
      });
    });
    qsa('.quick-btn[data-rp-growth]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('rp-growth').value = btn.getAttribute('data-rp-growth');
        updateRetirement();
      });
    });
    qsa('.quick-btn[data-rp-return]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('rp-return').value = btn.getAttribute('data-rp-return');
        updateRetirement();
      });
    });
    updateRetirement();
  }

  /* =====================================================================
   * 26. 전세자금대출 이자·한도 비교 계산기 (버팀목·신생아 특례·청년·시중은행)
   * ===================================================================== */
  var JL_ORDER = ['buteumokGeneral', 'buteumokNewlywed', 'buteumokTwoChild', 'youth', 'newborn', 'bank'];
  var JL_HOUSEHOLD = { general: '일반', newlywed: '신혼부부', twoChild: '2자녀 이상' };

  function readJeonseLoanInput() {
    var rEl = qs('input[name="jl-region"]:checked');
    return {
      deposit: numVal($('jl-deposit')),
      region: rEl ? rEl.value : 'metro',
      income: numVal($('jl-income')),
      age: numVal($('jl-age')),
      household: $('jl-household') ? $('jl-household').value : 'general',
      newborn: $('jl-newborn') ? $('jl-newborn').checked : false,
      netWorth: numVal($('jl-networth')),
      bankRate: $('jl-bank-rate') ? (parseFloat($('jl-bank-rate').value) || 0) : 4.7,
      termYears: $('jl-term') ? (parseFloat($('jl-term').value) || 2) : 2
    };
  }

  function updateJeonseLoan() {
    var input = readJeonseLoanInput();
    var r = E.calcJeonseLoan(input);
    var bestP = r.best ? r.products[r.best] : null;

    text($('jl-badge'), '보증금 ' + won(r.deposit) + ' · ' + (r.region === 'other' ? '지방' : '수도권') + ' · 연소득 ' + won(r.income)
      + ' · ' + JL_HOUSEHOLD[r.household] + (r.newborn ? ' · 신생아' : '') + ' · ' + r.termYears + '년 만기일시');

    text($('res-jl-best'), bestP ? bestP.name : '해당 없음');
    text($('res-jl-best-sub'), bestP ? '연 ' + bestP.ratePct.toFixed(2) + '% · 대출 비중 ' + pct(bestP.loanShare, 1) + ' (' + Math.round(bestP.ratio * 100) + '% 한도)' : '입력 조건에 맞는 상품이 없습니다');
    text($('res-jl-limit'), won(r.bestLoan));
    text($('res-jl-limit-sub'), bestP ? '호당 한도 ' + won(bestP.hoLimit) + ' · 보증금의 ' + Math.round(bestP.ratio * 100) + '% 이내' : '—');
    text($('res-jl-monthly'), won(r.bestMonthly));
    text($('res-jl-monthly-sub'), bestP ? won(r.bestLoan) + ' × 연 ' + bestP.ratePct.toFixed(2) + '% ÷ 12' : '—');
    text($('res-jl-saving'), won(r.bestSavingVsBank));
    text($('res-jl-saving-sub'), r.products.bank.eligible
      ? r.termYears + '년 · 같은 대출액을 시중은행 ' + r.bankRate.toFixed(2) + '%로 빌렸을 때 대비'
      : '시중은행 자격(보증금 상한) 미충족');

    var alertEl = $('jl-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '전세보증금을 입력하면 상품별 한도·금리·이자를 비교합니다.';
      } else if (!bestP) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '입력 조건에 맞는 전세자금대출 상품이 없습니다. 연소득·순자산·보증금을 확인하세요.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '가장 유리한 상품은 ' + bestP.name + ' — 연 ' + bestP.ratePct.toFixed(2) + '% · 최대 ' + won(bestP.loan)
          + ' · 월 이자 ' + won(bestP.monthlyInterest) + ' · ' + r.termYears + '년 총 이자 ' + won(bestP.totalInterest)
          + (r.products.bank.eligible ? ' (같은 대출액 시중은행 금리 대비 ' + won(r.bestSavingVsBank) + ' 절감)' : '')
          + ' · 자기자금 ' + won(bestP.selfFunding) + ' 필요';
      }
    }

    var body = $('jl-compare-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < JL_ORDER.length; i++) {
        var p = r.products[JL_ORDER[i]];
        var isBest = p.key === r.best;
        var status = p.eligible
          ? (isBest ? '최적 · 자격 충족' : '자격 충족')
          : ('불가 — ' + p.reasons.join(', '));
        rows.push('<tr' + (isBest ? ' class="is-active"' : '') + '><td style="min-width:112px"><strong>' + p.name + '</strong><br><span class="hint">' + status + '</span></td>'
          + '<td class="nowrap">' + p.ratePct.toFixed(2) + '%</td>'
          + '<td class="nowrap">' + (p.eligible ? won(p.loan) + '<br><span class="hint">' + pct(p.loanShare, 1) + '</span>' : '—') + '</td>'
          + '<td class="nowrap">' + (p.eligible ? won(p.monthlyInterest) : '—') + '</td>'
          + '<td class="nowrap">' + (p.eligible ? won(p.totalInterest) : '—')
          + (p.eligible && r.products.bank.eligible ? '<br><span class="hint">시중 대비 −' + won(p.savingVsBank) + '</span>' : '') + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }

    text($('res-jl-deposit'), won(r.deposit));
    text($('res-jl-self'), won(r.bestSelfFunding));
    text($('res-jl-share'), pct(r.bestLoan / (r.deposit || 1), 1));
    text($('res-jl-income'), won(r.income));
    text($('res-jl-networth'), won(r.netWorth) + (r.netWorthOk ? ' (3.45억 이하 충족)' : ' (3.45억 초과 · 정책대출 불가)'));
    text($('res-jl-term'), r.termYears + '년 (만기일시상환 단리)');
    text($('res-jl-bank-rate'), r.bankRate.toFixed(2) + '%');
    text($('res-jl-bank-total'), r.products.bank.eligible ? won(r.products.bank.totalInterest) : '보증금 상한 초과');
    text($('res-jl-best-total'), won(r.bestTotal));
    text($('res-jl-best-saving'), won(r.bestSavingVsBank));
  }

  function initJeonseLoan() {
    var form = $('jeonse-loan-form');
    if (!form) { return; }
    form.addEventListener('input', updateJeonseLoan);
    form.addEventListener('change', updateJeonseLoan);
    qsa('.quick-btn[data-jl-deposit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('jl-deposit').value = Number(parseFloat(btn.getAttribute('data-jl-deposit'))).toLocaleString('ko-KR');
        updateJeonseLoan();
      });
    });
    qsa('.quick-btn[data-jl-income]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('jl-income').value = Number(parseFloat(btn.getAttribute('data-jl-income'))).toLocaleString('ko-KR');
        updateJeonseLoan();
      });
    });
    updateJeonseLoan();
  }

  /* =====================================================================
   * 27. 증여세 면제한도·세율·절세 시뮬레이터 (10년 합산·혼인·출산 공제)
   * ===================================================================== */
  function readGiftTaxSimInput() {
    return {
      relation: $('gt-relation') ? $('gt-relation').value : 'childAdult',
      giftAmount: numVal($('gt-amount')),
      priorGift: numVal($('gt-prior')),
      marriageEligible: $('gt-marriage') ? $('gt-marriage').checked : false,
      marriageUsed: numVal($('gt-marriage-used')),
      filingOnTime: $('gt-ontime') ? $('gt-ontime').checked : true
    };
  }

  function updateGiftTaxSim() {
    var input = readGiftTaxSimInput();
    var r = E.calcGiftTaxSim(input);

    text($('gt-badge'), r.relationName.split(' ')[0] + ' · 증여 ' + won(r.giftAmount) + ' · 10년 합산 ' + won(r.aggregate)
      + (r.marriageEligible ? ' · 혼인·출산 공제 적용' : ''));

    text($('res-gt-payable'), won(r.payableTax));
    text($('res-gt-payable-sub'), '산출세액 ' + won(r.computedTax) + ' − 신고세액공제 ' + won(r.filingCredit));
    text($('res-gt-taxable'), won(r.taxable));
    text($('res-gt-taxable-sub'), '10년 합산 ' + won(r.aggregate) + ' − 공제 ' + won(r.totalDeduction));
    text($('res-gt-remaining'), won(r.remainingTotal));
    text($('res-gt-remaining-sub'), '기본 ' + won(r.remainingGeneral) + ' + 혼인·출산 ' + won(r.remainingMarriage));
    text($('res-gt-save'), won(Math.max(r.simulator.savingSplit2, r.simulator.savingSplit3)));
    text($('res-gt-save-sub'), '2회 분할 ' + won(r.simulator.savingSplit2) + ' · 3회 분할 ' + won(r.simulator.savingSplit3) + ' 절세');

    var alertEl = $('gt-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '증여가액을 입력하면 증여세와 남은 면제 한도, 절세 시뮬레이션을 계산합니다.';
      } else if (r.payableTax === 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = (r.belowMinimum ? '과세표준이 50만 원 미만이라 증여세가 0원입니다.' : '공제 한도 이내로 증여세가 0원입니다.')
          + ' 남은 면제 한도는 ' + won(r.remainingTotal) + '입니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '과세표준 ' + won(r.taxable) + ' · 세율 ' + pct(r.appliedRate, 0) + ' → 산출세액 ' + won(r.computedTax)
          + ' − 기한 내 신고 3% ' + won(r.filingCredit) + ' = 납부세액 ' + won(r.payableTax)
          + (r.marriageSaving > 0 ? ' · 혼인·출산 공제로 ' + won(r.marriageSaving) + ' 절세' : '');
      }
    }

    text($('res-gt-aggregate'), won(r.aggregate) + (r.priorGift > 0 ? ' (기증여 ' + won(r.priorGift) + ' + 이번 ' + won(r.giftAmount) + ')' : ''));
    text($('res-gt-generallimit'), won(r.generalLimit) + ' (10년 합산)');
    text($('res-gt-generald'), won(r.generalDeduction));
    text($('res-gt-marriage'), r.marriageEligible
      ? won(r.marriageDeduction) + ' (한도 1억 · 이미 사용 ' + won(r.marriageUsed) + ')'
      : '해당 없음 (직계존속 증여 + 혼인·출산 요건)');
    text($('res-gt-totalded'), won(r.totalDeduction));
    text($('res-gt-taxable2'), won(r.taxable));
    text($('res-gt-rate'), (r.taxable > 0 ? pct(r.appliedRate, 0) : '0%') + (r.progressiveDeduction > 0 ? ' · 누진공제 ' + won(r.progressiveDeduction) : ''));
    text($('res-gt-computed'), won(r.computedTax));
    text($('res-gt-credit'), won(r.filingCredit) + (r.filingOnTime ? '' : ' (기한 내 신고 아님)'));
    text($('res-gt-payable2'), won(r.payableTax));
    text($('res-gt-effective'), pct(r.effectiveRate, 2));

    text($('res-gt-single'), won(r.single.payableTax));
    text($('res-gt-additional'), won(r.additionalByAggregation) + (r.additionalByAggregation > 0 ? ' 추가 부담' : ''));
    text($('res-gt-remgen'), won(r.remainingGeneral));
    text($('res-gt-remmar'), won(r.remainingMarriage));

    text($('res-gt-sim-lump'), won(r.simulator.lump));
    text($('res-gt-sim-split2'), won(r.simulator.split2));
    text($('res-gt-sim-split3'), won(r.simulator.split3));
    text($('res-gt-sim-save2'), won(r.simulator.savingSplit2));
    text($('res-gt-sim-save3'), won(r.simulator.savingSplit3));
    text($('res-gt-sim-marriage-off'), won(r.marriageOff));
    text($('res-gt-sim-marriage-saving'), won(r.marriageSaving));
  }

  function initGiftTaxSim() {
    var form = $('gift-tax-form');
    if (!form) { return; }
    form.addEventListener('input', updateGiftTaxSim);
    form.addEventListener('change', updateGiftTaxSim);
    qsa('.quick-btn[data-gt-amount]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('gt-amount').value = Number(parseFloat(btn.getAttribute('data-gt-amount'))).toLocaleString('ko-KR');
        updateGiftTaxSim();
      });
    });
    updateGiftTaxSim();
  }

  /* =====================================================================
   * 28. 간이과세자 vs 일반과세자 부가세·세부담 비교 계산기
   * ===================================================================== */
  function readVatSellerInput() {
    return {
      industry: $('vs-industry') ? $('vs-industry').value : 'retail',
      annualSales: numVal($('vs-sales')),
      annualPurchase: numVal($('vs-purchase')),
      specialIndustry: $('vs-special') ? $('vs-special').checked : false
    };
  }

  function updateVatSeller() {
    var input = readVatSellerInput();
    var r = E.calcVatSeller(input);

    text($('vs-badge'), r.industryName + ' · 부가가치율 ' + pct(r.valueAddedRate, 0) + ' (간이 부가세율 '
      + pct(r.effectiveSimpleRate, 1) + ') · 매출 ' + won(r.annualSales) + ' · 매입 ' + won(r.annualPurchase));

    text($('res-vs-simple'), won(r.simpleTax));
    text($('res-vs-simple-sub'), r.exempt ? '납부의무 면제 (공급대가 4,800만 원 미만)'
      : '산출 ' + won(r.simpleOutputTax) + ' − 매입공제 ' + won(r.simplePurchaseCredit));
    text($('res-vs-general'), won(r.generalTax));
    text($('res-vs-general-sub'), '매출세액 ' + won(r.generalOutputTax) + ' − 매입세액 ' + won(r.generalInputTax)
      + (r.generalRefund > 0 ? ' (환급 ' + won(r.generalRefund) + ')' : ''));

    var wName = r.winner === 'simple' ? '간이과세' : (r.winner === 'general' ? '일반과세' : '동일');
    text($('res-vs-winner'), wName);
    text($('res-vs-winner-sub'), r.winner === 'even' ? '두 유형의 납부세액이 같습니다'
      : (r.winner === 'simple' ? '일반과세보다 ' + won(Math.abs(r.diff)) + ' 적음'
        : (r.simpleEligible ? '간이과세보다 ' + won(Math.abs(r.diff)) + ' 적음' : '간이과세 불가(기준 초과) — 일반과세 적용')));

    text($('res-vs-breakeven'), r.breakEvenPurchaseRatio === null ? '—' : pct(r.breakEvenPurchaseRatio, 1));
    text($('res-vs-breakeven-sub'), r.breakEvenPurchase === null
      ? (r.exempt ? '납부의무 면제 구간 — 간이과세가 항상 유리' : '간이과세 기준 초과 — 손익분기 없음')
      : '매입이 매출의 ' + pct(r.breakEvenPurchaseRatio, 1) + '(' + won(r.breakEvenPurchase) + ')를 넘으면 일반과세가 유리');

    var alertEl = $('vs-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '연간 매출(공급대가)을 입력하면 간이과세와 일반과세의 부가세 부담을 비교합니다.';
      } else if (!r.simpleEligible) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '연간 공급대가 ' + won(r.annualSales) + '이 간이과세 기준 ' + won(r.threshold)
          + ' 이상이므로 일반과세 대상입니다. 일반과세 납부세액은 ' + won(r.generalTax) + '입니다.';
      } else if (r.exempt) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '연간 공급대가가 4,800만 원 미만이라 간이과세 납부의무가 면제됩니다(신고는 필요). 일반과세라면 '
          + won(r.generalTax) + '을 납부합니다.';
      } else if (r.winner === 'simple') {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '간이과세가 유리합니다 — 간이과세 ' + won(r.simpleTax) + ' vs 일반과세 ' + won(r.generalTax)
          + ' (차이 ' + won(r.diff) + '). 매입이 매출의 ' + pct(r.breakEvenPurchaseRatio, 1) + '를 넘으면 일반과세가 유리합니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '일반과세가 유리합니다 — 일반과세 ' + won(r.generalTax) + ' vs 간이과세 ' + won(r.simpleTax)
          + ' (차이 ' + won(-r.diff) + '). 매입 비중이 매출의 ' + pct(r.breakEvenPurchaseRatio, 1) + '를 넘으면 일반과세가 유리합니다.';
      }
    }

    text($('res-vs-sales'), won(r.annualSales));
    text($('res-vs-purchase'), won(r.annualPurchase) + ' (매출의 ' + pct(r.purchaseRatio, 1) + ')');
    text($('res-vs-industry'), r.industryName + ' — 부가가치율 ' + pct(r.valueAddedRate, 0) + ' → 간이 부가세율 ' + pct(r.effectiveSimpleRate, 1));
    text($('res-vs-simple-output'), won(r.simpleOutputTax) + ' (' + won(r.annualSales) + ' × ' + pct(r.valueAddedRate, 0) + ' × 10%)');
    text($('res-vs-simple-credit'), '−' + won(r.simplePurchaseCredit) + ' (매입 ' + won(r.annualPurchase) + ' × 0.5%)');
    text($('res-vs-simple-tax'), won(r.simpleTaxBeforeExempt) + (r.exempt ? ' → 납부의무 면제 0원' : ''));
    text($('res-vs-simple-exempt'), r.exempt ? '면제 (공급대가 4,800만 원 미만)' : '해당 없음');
    text($('res-vs-simple-prepaid'), r.simplePrepaid > 0 ? won(r.simplePrepaid) + ' (7월 예정부과 · 전기 납부세액의 50% 가정)' : '없음 (50만 원 미만)');
    text($('res-vs-simple-eff'), pct(r.simpleEffectiveRate, 2));
    text($('res-vs-general-output'), won(r.generalOutputTax) + ' (' + won(r.annualSales) + ' ÷ 11)');
    text($('res-vs-general-input'), '−' + won(r.generalInputTax) + ' (' + won(r.annualPurchase) + ' ÷ 11)');
    text($('res-vs-general-tax'), won(r.generalTax) + (r.generalRefund > 0 ? ' (환급 ' + won(r.generalRefund) + ')' : ''));
    text($('res-vs-general-eff'), pct(r.generalEffectiveRate, 2));
    text($('res-vs-diff'), wonSigned(r.diff) + ' (일반과세 − 간이과세)');
    text($('res-vs-eligibility'), r.simpleEligible
      ? '충족 — 공급대가 ' + won(r.annualSales) + ' < 기준 ' + won(r.threshold)
      : '초과 — 공급대가 ' + won(r.annualSales) + ' ≥ 기준 ' + won(r.threshold) + ' (일반과세로 전환)');
    text($('res-vs-receipt'), r.receiptRequired ? '발급 의무 있음 (직전 연도 공급대가 4,800만 원 이상)' : '의무 없음 — 영수증만 발급 (4,800만 원 미만)');

    var body = $('vs-scenario-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < r.scenarios.length; i++) {
        var s = r.scenarios[i];
        var w = s.winner === 'simple' ? '간이과세' : (s.winner === 'general' ? '일반과세' : '동일');
        var note = '';
        if (!s.simpleEligible) { note = ' <span class="hint">(간이 기준 초과)</span>'; }
        else if (s.exempt) { note = ' <span class="hint">(납부의무 면제)</span>'; }
        rows.push('<tr' + (s.sales === r.annualSales ? ' class="is-active"' : '') + '><td class="nowrap">' + won(s.sales) + '</td>'
          + '<td class="nowrap">' + won(s.simpleTax) + note + '</td>'
          + '<td class="nowrap">' + won(s.generalTax) + '</td>'
          + '<td class="nowrap">' + won(s.diff > 0 ? s.diff : -s.diff) + (s.diff > 0 ? ' (간이 유리)' : (s.diff < 0 ? ' (일반 유리)' : '')) + '</td>'
          + '<td class="nowrap">' + w + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initVatSeller() {
    var form = $('vat-seller-form');
    if (!form) { return; }
    form.addEventListener('input', updateVatSeller);
    form.addEventListener('change', updateVatSeller);
    qsa('.quick-btn[data-vs-sales]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('vs-sales').value = Number(parseFloat(btn.getAttribute('data-vs-sales'))).toLocaleString('ko-KR');
        updateVatSeller();
      });
    });
    qsa('.quick-btn[data-vs-purchase]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('vs-purchase').value = Number(parseFloat(btn.getAttribute('data-vs-purchase'))).toLocaleString('ko-KR');
        updateVatSeller();
      });
    });
    updateVatSeller();
  }

  /* =====================================================================
   * 29. 시급·일급·주급·월급·연봉 실시간 환산기 (주휴수당 포함/미포함)
   * ===================================================================== */
  var PC_BASIS_LABEL = { hourly: '시급', daily: '일급', weekly: '주급', monthly: '월급', annual: '연봉' };

  function readPayConvertInput() {
    return {
      basis: $('pc-basis') ? $('pc-basis').value : 'hourly',
      amount: numVal($('pc-amount')),
      hoursPerDay: $('pc-hours') ? (parseFloat($('pc-hours').value) || 0) : 8,
      daysPerWeek: $('pc-days') ? (parseFloat($('pc-days').value) || 0) : 5,
      includeHoliday: $('pc-holiday') ? $('pc-holiday').checked : true
    };
  }

  function updatePayConvert() {
    var input = readPayConvertInput();
    var r = E.calcPayConvert(input);

    text($('pc-badge'), r.basisName + ' ' + won(r.amount) + ' → 시급 ' + won(r.hourlyRounded) + ' · 주 ' + r.weeklyHours + '시간 · '
      + (r.includeHoliday ? (r.holidayEligible ? '주휴수당 포함' : '주휴수당 대상 아님(주 15시간 미만)') : '주휴수당 미포함'));

    text($('res-pc-hourly'), won(r.hourlyRounded));
    text($('res-pc-hourly-sub'), r.holidayEligible ? '주휴 반영 실질 시급 ' + won(r.effectiveHourly) : '주휴수당 미포함 기준 시급');
    text($('res-pc-daily'), won(r.dailyPay));
    text($('res-pc-daily-sub'), '시급 × ' + r.hoursPerDay + '시간');
    text($('res-pc-weekly'), won(r.weeklyTotal));
    text($('res-pc-weekly-sub'), '기본 ' + won(r.weeklyBasePay) + ' + 주휴 ' + won(r.weeklyHolidayPay));
    text($('res-pc-monthly'), won(r.monthlyTotal));
    text($('res-pc-monthly-sub'), '기본 ' + won(r.monthlyBasePay) + ' + 주휴 ' + won(r.monthlyHolidayPay));

    var alertEl = $('pc-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '금액과 근무시간(1일 시간·주 근무일수)을 확인하세요.';
      } else if (r.belowMin2027) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '환산 시급 ' + won(r.hourlyRounded) + '은 ' + (r.belowMin2026 ? '2026년 최저임금 ' + won(r.minWage2026) + '(부족 '
          + won(r.gap2026) + ')과 ' : '') + '2027년 최저임금 ' + won(r.minWage2027) + '보다 ' + won(r.gap2027) + ' 낮습니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '환산 시급 ' + won(r.hourlyRounded) + '은 2026년 최저임금 ' + won(r.minWage2026) + '('
          + pct(r.ratio2026, 1) + '), 2027년 최저임금 ' + won(r.minWage2027) + '(' + pct(r.ratio2027, 1) + ') 이상입니다 · 월급 '
          + won(r.monthlyTotal) + ' · 연봉 ' + won(r.annualTotal);
      }
    }

    text($('res-pc-basis'), r.basisName + ' ' + won(r.amount) + ' 기준');
    text($('res-pc-annual'), won(r.annualTotal));
    text($('res-pc-weekly-base'), won(r.weeklyBasePay));
    text($('res-pc-weekly-holiday'), won(r.weeklyHolidayPay) + ' (' + r.weeklyHolidayHours + '시간)');
    text($('res-pc-monthly-base'), won(r.monthlyBasePay));
    text($('res-pc-monthly-holiday'), won(r.monthlyHolidayPay));
    text($('res-pc-weeklyhours'), r.weeklyHours + '시간 (' + r.hoursPerDay + '시간 × ' + r.daysPerWeek + '일)');
    text($('res-pc-holidayhours'), r.weeklyHolidayHours + '시간' + (r.holidayEligible ? '' : ' — 주 15시간 미만이거나 미포함'));
    text($('res-pc-monthlyhours'), r.monthlyPaidHours + '시간 (월 평균 4.345주)');
    text($('res-pc-effective'), won(r.effectiveHourly));
    text($('res-pc-min2026'), (r.belowMin2026 ? '미달 — 부족 ' + won(r.gap2026) : '이상') + ' · 최저임금 대비 ' + pct(r.ratio2026, 1));
    text($('res-pc-min2027'), (r.belowMin2027 ? '미달 — 부족 ' + won(r.gap2027) : '이상') + ' · 최저임금 대비 ' + pct(r.ratio2027, 1));
  }

  function initPayConvert() {
    var form = $('pay-convert-form');
    if (!form) { return; }
    form.addEventListener('input', updatePayConvert);
    form.addEventListener('change', updatePayConvert);
    qsa('.quick-btn[data-pc-amount]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if ($('pc-basis')) { $('pc-basis').value = 'hourly'; }
        $('pc-amount').value = Number(parseFloat(btn.getAttribute('data-pc-amount'))).toLocaleString('ko-KR');
        updatePayConvert();
      });
    });
    updatePayConvert();
  }

  /* =====================================================================
   * 30. 배당금 월수령 · 은퇴 FIRE 목표자산 계산기
   * ===================================================================== */
  function readDividendFireInput() {
    return {
      targetMonthly: numVal($('df-target')),
      currentAssets: numVal($('df-current')),
      monthlyInvest: numVal($('df-monthly')),
      dividendYield: $('df-yield') ? (parseFloat($('df-yield').value) || 0) : 3.5,
      currentAge: $('df-age') ? (parseInt($('df-age').value, 10) || 0) : 30
    };
  }

  function dfPeriodText(r) {
    if (!r.achieved) { return '달성 불가'; }
    if (r.monthsToGoal === 0) { return '이미 달성'; }
    return r.yearsToGoal + '년 ' + r.monthsPart + '개월';
  }

  function updateDividendFire() {
    var input = readDividendFireInput();
    var r = E.calcDividendFire(input);

    text($('df-badge'), '목표 월 ' + won(r.targetMonthly) + '(세후) · 수익률 ' + pct(r.dividendYield, 1)
      + ' · 현재 ' + won(r.currentAssets) + ' · 월 ' + won(r.monthlyInvest) + ' 적립');

    text($('res-df-target-assets'), won(r.targetAssets));
    text($('res-df-target-assets-sub'), '목표 월 ' + won(r.targetMonthly) + '(세후) · 연 세전 배당 ' + won(r.targetAnnualGross));
    text($('res-df-current-monthly'), won(r.currentMonthlyAfterTax));
    text($('res-df-current-monthly-sub'), '현재 자산 ' + won(r.currentAssets) + ' × ' + pct(r.dividendYield, 1) + ' × (1 − 15.4%) ÷ 12');
    text($('res-df-shortfall'), won(r.shortfall));
    text($('res-df-shortfall-sub'), '목표의 ' + pct(r.progress, 1) + ' 달성');
    text($('res-df-time'), dfPeriodText(r));
    text($('res-df-time-sub'), r.achieved
      ? (r.reachedAge !== null ? '만 ' + r.reachedAge + '세 무렵 · ' + r.monthsToGoal + '개월' : r.monthsToGoal + '개월')
      : '60년 안에 도달하지 못합니다 — 월 투자금을 늘려 보세요');

    var alertEl = $('df-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '목표 월 배당금과 배당수익률(0% 초과)을 입력하세요.';
      } else if (!r.achieved) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '현재 자산 ' + won(r.currentAssets) + '과 월 투자금 ' + won(r.monthlyInvest)
          + '으로는 60년 안에 목표 자산 ' + won(r.targetAssets) + '에 도달하지 못합니다. 월 투자금이나 배당수익률을 높여 보세요.';
      } else if (r.monthsToGoal === 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '이미 목표 자산 ' + won(r.targetAssets) + '을 넘었습니다 — 현재 자산 ' + won(r.currentAssets)
          + '으로 월 배당 ' + won(r.currentMonthlyAfterTax) + '(세후)을 받습니다.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '목표 월 배당 ' + won(r.targetMonthly) + '(세후) → 목표 자산 ' + won(r.targetAssets)
          + ' · 현재 자산 ' + won(r.currentAssets) + ' + 월 ' + won(r.monthlyInvest) + ' 적립 시 ' + dfPeriodText(r)
          + (r.reachedAge !== null ? ' (만 ' + r.reachedAge + '세 무렵)' : '') + ' · 세전 연 배당 ' + won(r.targetAnnualGross);
      }
    }

    var compEl = $('df-comprehensive');
    if (compEl) {
      compEl.hidden = !(r.valid && r.comprehensive);
      compEl.textContent = '목표 연간 세전 배당 ' + won(r.targetAnnualGross) + '원은 금융소득종합과세 기준(연 2,000만 원)을 넘습니다. '
        + '이자·배당 등 금융소득 합계가 2,000만 원을 초과하면 다른 소득과 합산해 종합과세될 수 있어 실제 세부담은 15.4%보다 커질 수 있습니다.';
    }

    text($('res-df-target-monthly'), won(r.targetMonthly) + ' (세후)');
    text($('res-df-target-annual-gross'), won(r.targetAnnualGross));
    text($('res-df-tax'), won(r.targetAnnualTax) + ' (15.4%)');
    text($('res-df-target-assets2'), won(r.targetAssets));
    text($('res-df-current'), won(r.currentAssets));
    text($('res-df-progress'), pct(r.progress, 2));
    text($('res-df-shortfall2'), won(r.shortfall));
    text($('res-df-monthly'), won(r.monthlyInvest));
    text($('res-df-yield'), pct(r.dividendYield, 1));
    text($('res-df-months'), r.achieved ? (r.monthsToGoal + '개월 (' + dfPeriodText(r) + ')') : '달성 불가 (60년 초과)');
    text($('res-df-age'), r.achieved && r.reachedAge !== null ? '만 ' + r.reachedAge + '세' : '—');
    text($('res-df-current-annual'), won(r.currentAnnualGross));
    text($('res-df-current-monthly2'), won(r.currentMonthlyAfterTax));

    var yieldBody = $('df-yield-body');
    if (yieldBody) {
      var rows = [];
      for (var i = 0; i < r.yieldTable.length; i++) {
        var y = r.yieldTable[i];
        var period = y.months === null ? '달성 불가' : (y.years + '년 ' + y.monthsPart + '개월');
        rows.push('<tr' + (Math.abs(y.yield - r.dividendYield) < 1e-9 ? ' class="is-active"' : '') + '>'
          + '<td class="nowrap">연 ' + pct(y.yield, 1) + '</td><td class="nowrap">' + won(y.targetAssets) + '</td>'
          + '<td class="nowrap">' + period + '</td></tr>');
      }
      yieldBody.innerHTML = rows.join('');
    }

    var schedBody = $('df-schedule-body');
    if (schedBody) {
      var srows = [];
      for (var j = 0; j < r.schedule.length; j++) {
        var s = r.schedule[j];
        srows.push('<tr><td class="nowrap">' + s.year + '년</td><td class="nowrap">' + won(s.balance) + '</td>'
          + '<td class="nowrap">' + won(s.annualGross) + '</td><td class="nowrap">' + won(s.annualAfterTax) + '</td>'
          + '<td class="nowrap">' + won(s.monthlyAfterTax) + '</td></tr>');
      }
      schedBody.innerHTML = srows.join('');
    }
  }

  function initDividendFire() {
    var form = $('dividend-fire-form');
    if (!form) { return; }
    form.addEventListener('input', updateDividendFire);
    form.addEventListener('change', updateDividendFire);
    qsa('.quick-btn[data-df-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('df-target').value = Number(parseFloat(btn.getAttribute('data-df-target'))).toLocaleString('ko-KR');
        updateDividendFire();
      });
    });
    qsa('.quick-btn[data-df-current]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('df-current').value = Number(parseFloat(btn.getAttribute('data-df-current'))).toLocaleString('ko-KR');
        updateDividendFire();
      });
    });
    updateDividendFire();
  }

  /* =====================================================================
   * 31. 부동산 중개보수 · 취득세 통합 계산기
   * ===================================================================== */
  function readBrokerTaxInput() {
    var dealEl = qs('input[name="bt-deal"]:checked');
    return {
      dealType: dealEl ? dealEl.value : 'sale',
      propertyType: $('bt-property') ? $('bt-property').value : 'house',
      price: numVal($('bt-price')),
      monthlyRent: numVal($('bt-rent')),
      households: $('bt-households') ? parseInt($('bt-households').value, 10) || 1 : 1,
      adjusted: $('bt-adjusted') ? $('bt-adjusted').checked : false,
      areaOver85: $('bt-area') ? $('bt-area').checked : false,
      temporary2: $('bt-temp2') ? $('bt-temp2').checked : false,
      corporate: $('bt-corp') ? $('bt-corp').checked : false,
      firstTime: $('bt-first') ? $('bt-first').checked : false
    };
  }

  var BT_DEAL_LABEL = { sale: '매매', jeonse: '전세', monthly: '월세' };
  var BT_PROP_LABEL = { house: '주택', officetel: '오피스텔(85㎡ 이하)', other: '주택 외(상가·토지 등)' };
  var BT_RULE_LABEL = {
    sale: '매매가격', jeonse: '전세 보증금', x100: '보증금 + 월세 × 100', x70: '보증금 + 월세 × 70 (5천만 원 미만)'
  };

  function updateBrokerTax() {
    var input = readBrokerTaxInput();
    var r = E.calcBrokerTax(input);

    qsa('[data-bt-monthly]').forEach(function (el) { el.hidden = input.dealType !== 'monthly'; });
    qsa('[data-bt-sale]').forEach(function (el) { el.hidden = input.dealType !== 'sale'; });

    text($('bt-badge'), BT_DEAL_LABEL[r.dealType] + ' · ' + BT_PROP_LABEL[r.propertyType] + ' · 거래금액 ' + won(r.dealAmount)
      + ' · 상한요율 ' + pct(r.feeRate, 1) + (r.acqApplicable ? ' · 취득세율 ' + r.acqRatePct + '%' : ' · 취득세 없음'));

    text($('res-bt-fee'), won(r.feeTotal));
    text($('res-bt-fee-sub'), '상한 ' + won(r.feeCap) + ' + 부가세 ' + won(r.feeVat) + ' (10%)');

    if (r.acqApplicable) {
      text($('res-bt-acq'), won(r.acqTotal));
      text($('res-bt-acq-sub'), '취득세 ' + won(r.acqTaxAfter) + ' + 지방교육세 ' + won(r.eduTax)
        + (r.ruralTax > 0 ? ' + 농특세 ' + won(r.ruralTax) : ''));
    } else {
      text($('res-bt-acq'), '—');
      text($('res-bt-acq-sub'), '임대차 거래는 취득세가 없습니다');
    }

    text($('res-bt-total'), won(r.acqApplicable ? r.buyerTotal : r.feeTotal));
    text($('res-bt-total-sub'), r.acqApplicable ? '취득세 + 매수인 중개보수(부가세 포함)' : '임차인 중개보수(부가세 포함)');

    text($('res-bt-rate'), r.acqApplicable ? pct(r.acqTotalRate, 2) : '—');
    text($('res-bt-rate-sub'), r.acqApplicable
      ? ('취득세율 ' + r.acqRatePct + '%' + (r.surcharge ? ' (중과)' : (r.temporaryApplied ? ' (일시적 2주택 일반세율)' : '')))
      : '취득세 없음');

    var alertEl = $('bt-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '거래금액(매매가격 또는 보증금)을 입력하면 중개보수 상한과 취득세를 계산합니다.';
      } else if (!r.acqApplicable) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = (r.dealType === 'sale'
          ? '주택 외 자산(오피스텔·상가·토지)의 취득세는 세율이 별도(4.6% 등)라 이 계산기는 주택 취득세만 계산합니다 · 중개보수 상한은 '
          : BT_DEAL_LABEL[r.dealType] + ' 거래는 취득세가 없습니다 · 중개보수 상한은 ')
          + won(r.feeCap) + (r.feeVat > 0 ? ' + 부가세 ' + won(r.feeVat) : '') + ' (거래금액 ' + won(r.dealAmount) + ')입니다.';
      } else if (r.surcharge) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '다주택 중과 대상입니다 — 취득세율 ' + r.acqRatePct + '% (' + (r.corporate ? '법인' : '조정대상지역 여부·주택 수 기준')
          + '). 일시적 2주택이면 일반세율 1~3%를 적용받을 수 있으니 체크해 보세요.';
      } else if (r.temporaryApplied) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '일시적 2주택으로 일반세율 ' + r.acqRatePct + '%를 적용했습니다 — 신규 주택 취득 후 3년 내 종전 주택 처분(둘 다 조정대상지역이면 2년) 조건입니다.';
      } else if (r.firstTimeEligible) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '생애최초 취득세 감면 ' + won(r.firstTimeDiscount) + '을 반영했습니다 (12억 원 이하 1주택, 최대 200만 원).';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '취득세율 ' + r.acqRatePct + '% 적용 · 취득세 본세 ' + won(r.acqTax) + ' + 지방교육세 '
          + won(r.eduTax) + (r.ruralTax > 0 ? ' + 농어촌특별세 ' + won(r.ruralTax) : '')
          + ' = ' + won(r.acqTotal) + ' · 중개보수 상한 ' + won(r.feeTotal) + ' (부가세 포함)';
      }
    }

    text($('res-bt-dealamount'), won(r.dealAmount));
    text($('res-bt-dealrule'), BT_RULE_LABEL[r.rentRule]);
    text($('res-bt-tier'), pct(r.feeRate, 1) + (r.feeLimit !== null ? ' · 한도 ' + won(r.feeLimit) : ' · 한도 없음'));
    text($('res-bt-fee-cap'), won(r.feeCap));
    text($('res-bt-vat'), won(r.feeVat) + ' (10%)');
    text($('res-bt-feetotal'), won(r.feeTotal));
    text($('res-bt-both'), won(r.feeBothTotal) + ' (매도인·매수인 각각 부담, 부가세 포함)');

    text($('res-bt-acq-applicable'), r.acqApplicable ? '적용 (주택 유상취득)' : '해당 없음 (임대차)');
    text($('res-bt-qtax'), r.acqApplicable
      ? (r.acqRatePct + '% → ' + won(r.acqTax) + (r.firstTimeDiscount > 0 ? ' − 감면 ' + won(r.firstTimeDiscount) + ' = ' + won(r.acqTaxAfter) : ''))
      : '—');
    text($('res-bt-edu'), r.acqApplicable ? won(r.eduTax) + (r.surcharge ? ' (중과 0.4%)' : ' (취득세액의 10%)') : '—');
    text($('res-bt-rural'), r.acqApplicable
      ? (r.ruralTax > 0 ? won(r.ruralTax) + ' (85㎡ 초과)' : '0원 (85㎡ 이하 — 비과세)')
      : '—');
    text($('res-bt-first'), r.firstTimeEligible ? '−' + won(r.firstTimeDiscount) : '해당 없음');
    text($('res-bt-acqtotal'), r.acqApplicable ? won(r.acqTotal) + ' (' + pct(r.acqTotalRate, 2) + ')' : '—');

    var body = $('bt-price-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < r.priceTable.length; i++) {
        var p = r.priceTable[i];
        rows.push('<tr' + (r.acqApplicable && Math.abs(p.price - r.price) < 1 ? ' class="is-active"' : '') + '>'
          + '<td class="nowrap">' + (p.price >= 100000000 ? (p.price / 100000000) + '억' : won(p.price)) + '</td>'
          + '<td class="nowrap">' + p.ratePct + '%</td>'
          + '<td class="nowrap">' + won(p.totalUnder) + '</td>'
          + '<td class="nowrap">' + won(p.totalOver) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initBrokerTax() {
    var form = $('broker-tax-form');
    if (!form) { return; }
    form.addEventListener('input', updateBrokerTax);
    form.addEventListener('change', updateBrokerTax);
    qsa('.quick-btn[data-bt-price]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('bt-price').value = Number(parseFloat(btn.getAttribute('data-bt-price'))).toLocaleString('ko-KR');
        updateBrokerTax();
      });
    });
    qsa('.quick-btn[data-bt-rent]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('bt-rent').value = Number(parseFloat(btn.getAttribute('data-bt-rent'))).toLocaleString('ko-KR');
        var m = qs('input[name="bt-deal"][value="monthly"]');
        if (m) { m.checked = true; }
        updateBrokerTax();
      });
    });
    updateBrokerTax();
  }

  /* =====================================================================
   * 32. 근로장려금 · 자녀장려금 모의계산기
   * ===================================================================== */
  function readWorkCreditInput() {
    var hhEl = qs('input[name="wc-household"]:checked');
    return {
      household: hhEl ? hhEl.value : 'singleEarner',
      children: $('wc-children') ? (parseInt($('wc-children').value, 10) || 0) : 0,
      income: numVal($('wc-income')),
      property: numVal($('wc-property')),
      late: $('wc-late') ? $('wc-late').checked : false
    };
  }

  var WC_PHASE_LABEL = {
    none: '—', inc: '점증구간 (소득이 늘수록 장려금 증가)', flat: '평탄구간 (최대금액)',
    dec: '점감구간 (소득이 늘수록 장려금 감소)', end: '소득기준 초과'
  };

  function updateWorkCredit() {
    var input = readWorkCreditInput();
    var r = E.calcWorkCredit(input);

    text($('wc-badge'), r.householdName + ' · 부양자녀 ' + r.children + '명 · 연간 총소득 ' + won(r.income)
      + ' · 재산 ' + won(r.property));

    text($('res-wc-eitc'), won(r.eitcFinal));
    text($('res-wc-eitc-sub'), r.eitcEligible
      ? ('산정표 ' + won(r.eitcTableAmount) + (r.eitcMinAdjusted > r.eitcTableAmount ? ' → 최소지급 보정 ' + won(r.eitcMinAdjusted) : '')
        + (r.reduced ? ' → 재산 50% 감액' : '') + (r.late ? ' → 기한 후 95%' : ''))
      : '지급 대상 아님');

    text($('res-wc-ctc'), won(r.ctcFinal));
    text($('res-wc-ctc-sub'), r.ctcEligible
      ? ('자녀 1인당 ' + won(r.ctcPerChild) + ' × ' + r.children + '명' + (r.reduced ? ' → 재산 50% 감액' : '') + (r.late ? ' → 기한 후 95%' : ''))
      : (r.ctcReason === 'single' ? '단독가구는 자녀장려금 대상 아님'
        : (r.ctcReason === 'noChildren' ? '부양자녀 없음'
          : (r.ctcReason === 'overIncome' ? '총소득 7,000만 원 이상' : '지급 대상 아님'))));

    text($('res-wc-total'), won(r.totalFinal));
    text($('res-wc-total-sub'), '근로장려금 ' + won(r.eitcFinal) + ' + 자녀장려금 ' + won(r.ctcFinal));

    var statusLabel, statusSub;
    if (r.status === 'overProperty') { statusLabel = '대상 아님'; statusSub = '재산 2억 4,000만 원 이상'; }
    else if (r.status === 'overIncome') { statusLabel = '대상 아님'; statusSub = '총소득이 ' + r.householdName + ' 기준 ' + won(r.incomeLimit) + ' 이상'; }
    else if (r.status === 'ok') { statusLabel = '신청 가능'; statusSub = r.reduced ? '재산 1.7억~2.4억 원 — 산정액의 50% 지급' : '소득·재산 요건 충족'; }
    else { statusLabel = '대상 아님'; statusSub = '산정액 1만 5,000원 미만 (또는 요건 미달)'; }
    text($('res-wc-status'), statusLabel);
    text($('res-wc-status-sub'), statusSub);

    var alertEl = $('wc-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '연간 총소득(총급여액 등)을 입력하면 근로장려금·자녀장려금 예상액을 계산합니다.';
      } else if (r.status === 'overProperty') {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '가구원 재산 합계 ' + won(r.property) + '은 재산 요건(2억 4,000만 원 미만)을 넘어 지급 대상이 아닙니다. 부채는 차감하지 않습니다.';
      } else if (r.status === 'overIncome') {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '연간 총소득 ' + won(r.income) + '은 ' + r.householdName + ' 근로장려금 소득기준(' + won(r.incomeLimit)
          + ' 미만)을 넘습니다.' + (r.household !== 'single' && r.income >= 70000000 ? ' 자녀장려금 기준(7,000만 원 미만)도 넘습니다.' : '');
      } else if (r.status === 'ok') {
        alertEl.hidden = false;
        alertEl.className = r.reduced ? 'alert error' : 'alert ok';
        alertEl.textContent = '근로장려금 ' + won(r.eitcFinal) + ' + 자녀장려금 ' + won(r.ctcFinal) + ' = 합계 ' + won(r.totalFinal)
          + (r.reduced ? ' (재산 1.7억~2.4억 원으로 50% 감액 반영)' : '')
          + (r.late ? ' (기한 후 신청 95% 반영)' : '') + ' · 정기신청 5월 1일~6월 1일, 지급 8월 말 예정';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = '입력한 조건에서는 예상 지급액이 0원입니다 — 산정액이 1만 5,000원 미만이면 지급되지 않습니다.';
      }
    }

    text($('res-wc-household'), r.householdName + ' · 최대 ' + won(r.maxAmount));
    text($('res-wc-income'), won(r.income));
    text($('res-wc-limit'), won(r.incomeLimit) + ' 미만' + (r.overIncome ? ' — 초과' : ' — 충족'));
    text($('res-wc-property'), won(r.property));
    text($('res-wc-proplevel'), r.overProperty ? '2억 4,000만 원 이상 — 대상 제외'
      : (r.reduced ? '1억 7,000만 원 이상 — 산정액의 50% 지급' : '1억 7,000만 원 미만 — 감액 없음'));
    text($('res-wc-phase'), WC_PHASE_LABEL[r.phase] || '—');
    text($('res-wc-eitc-table'), r.eitcEligible ? won(r.eitcTableAmount) : '—');
    text($('res-wc-eitc-min'), r.eitcEligible ? won(r.eitcMinAdjusted) : '—');
    text($('res-wc-eitc-before'), r.eitcEligible ? won(r.eitcBeforeReduce) : '—');
    text($('res-wc-eitc-after'), r.eitcEligible ? won(r.eitcAfterReduce) : '—');
    text($('res-wc-eitc-final'), won(r.eitcFinal));
    text($('res-wc-ctc-per'), r.ctcEligible ? won(r.ctcPerChild) : '—');
    text($('res-wc-ctc-before'), r.ctcEligible ? won(r.ctcBeforeReduce) : '—');
    text($('res-wc-ctc-after'), r.ctcEligible ? won(r.ctcAfterReduce) : '—');
    text($('res-wc-ctc-final'), won(r.ctcFinal));
    text($('res-wc-total-before'), won(r.totalBeforeReduce));
    text($('res-wc-late'), r.late ? '적용 — 95% 지급' : '미적용 (정기신청 100%)');
    text($('res-wc-total-final'), won(r.totalFinal));

    var body = $('wc-income-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < r.incomeTable.length; i++) {
        var t = r.incomeTable[i];
        var active = Math.floor(r.income / 5000000) === Math.floor(t.income / 5000000) && r.income >= t.income && r.income < t.income + 5000000;
        rows.push('<tr' + (active ? ' class="is-active"' : '') + '>'
          + '<td class="nowrap">' + nf(t.income / 10000) + '만 원</td>'
          + '<td class="nowrap">' + won(t.eitc) + '</td>'
          + '<td class="nowrap">' + won(t.ctc) + '</td>'
          + '<td class="nowrap">' + won(t.total) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initWorkCredit() {
    var form = $('work-credit-form');
    if (!form) { return; }
    form.addEventListener('input', updateWorkCredit);
    form.addEventListener('change', updateWorkCredit);
    qsa('.quick-btn[data-wc-income]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('wc-income').value = Number(parseFloat(btn.getAttribute('data-wc-income'))).toLocaleString('ko-KR');
        updateWorkCredit();
      });
    });
    qsa('.quick-btn[data-wc-property]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('wc-property').value = Number(parseFloat(btn.getAttribute('data-wc-property'))).toLocaleString('ko-KR');
        updateWorkCredit();
      });
    });
    qsa('.quick-btn[data-wc-children]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('wc-children').value = btn.getAttribute('data-wc-children');
        updateWorkCredit();
      });
    });
    updateWorkCredit();
  }

  /* =====================================================================
   * 33. 연차수당 · 연차휴가 계산기
   * ===================================================================== */
  function readAnnualLeaveInput() {
    return {
      joinDate: $('al-join') ? $('al-join').value : '',
      baseDate: $('al-base') ? $('al-base').value : '',
      monthlyWage: numVal($('al-wage')),
      usedDays: $('al-used') ? (parseFloat($('al-used').value) || 0) : 0,
      monthlyHours: $('al-hours') ? (parseFloat($('al-hours').value) || 209) : 209,
      dailyHours: 8,
      attended: $('al-attended') ? $('al-attended').checked : true,
      fullMonths: $('al-fullmonths') ? (parseInt($('al-fullmonths').value, 10) || 0) : 0
    };
  }

  function updateAnnualLeave() {
    var input = readAnnualLeaveInput();
    var r = E.calcAnnualLeave(input);

    qsa('[data-al-below80]').forEach(function (el) { el.hidden = input.attended; });

    text($('al-badge'), (r.valid ? ('근속 ' + r.years + '년 ' + (r.months % 12) + '개월 · ') : '') + '월 통상임금 ' + won(r.monthlyWage)
      + ' ÷ ' + r.monthlyHours + '시간 × ' + r.dailyHours + '시간');

    text($('res-al-entitlement'), r.entitlement + '일');
    text($('res-al-entitlement-sub'), r.phase === 'firstYear' ? '1년 미만 — 개근한 달 ' + r.months + '개월 × 1일 (최대 11일)'
      : (r.phase === 'below80' ? '출근율 80% 미만 — 개근한 달 ' + r.fullMonths + '개월 × 1일'
        : '1년 이상 80% 이상 출근 — 15일' + (r.years >= 3 ? ' + 가산 ' + (r.entitlement - 15) + '일' : '')));

    text($('res-al-unused'), r.unusedDays + '일');
    text($('res-al-unused-sub'), '발생 ' + r.entitlement + '일 − 사용 ' + nf(r.usedDays) + '일'
      + (r.usedDays > r.entitlement ? ' (사용일수가 발생일수보다 많아 0일)' : ''));

    text($('res-al-daily'), won(r.dailyWage));
    text($('res-al-daily-sub'), '통상시급 ' + won(r.hourlyWage) + ' × 1일 ' + r.dailyHours + '시간');

    text($('res-al-allowance'), won(r.allowance));
    text($('res-al-allowance-sub'), '1일 통상임금 ' + won(r.dailyWage) + ' × 미사용 ' + r.unusedDays + '일 (세전)');

    var alertEl = $('al-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false;
        alertEl.className = 'alert error';
        alertEl.textContent = r.error === 'order'
          ? '기준일(퇴직일)이 입사일보다 빠릅니다. 날짜를 확인하세요.'
          : '입사일과 기준일(퇴직일·오늘)을 입력하면 발생 연차와 연차수당을 계산합니다.';
      } else if (r.phase === 'firstYear') {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '입사 ' + r.months + '개월 차 — 1개월 개근할 때마다 1일(최대 11일)이 생깁니다. 1년 미만 연차는 입사일부터 1년이 되는 날 소멸합니다.';
      } else if (r.unusedDays > 0) {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '발생 연차 ' + r.entitlement + '일 중 ' + r.unusedDays + '일 미사용 — 연차수당 ' + won(r.allowance)
          + ' (세전). 연차 1일 가치는 ' + won(r.dailyWage) + ', 지급 시기·소멸은 회사 취업규칙과 사용촉진 여부를 확인하세요.';
      } else {
        alertEl.hidden = false;
        alertEl.className = 'alert ok';
        alertEl.textContent = '발생 연차 ' + r.entitlement + '일을 모두 사용했습니다 (' + nf(r.usedDays) + '일 사용). 미사용 연차수당은 0원입니다.';
      }
    }

    text($('res-al-tenure'), r.valid ? (nf(r.days) + '일 (' + r.years + '년 ' + (r.months % 12) + '개월)') : '—');
    text($('res-al-years'), r.valid ? (r.years + '년 ' + (r.months % 12) + '개월 (' + r.months + '개월)') : '—');
    text($('res-al-phase'), r.phase === 'firstYear' ? '1년 미만 (월 1일)'
      : (r.phase === 'below80' ? '1년 이상 · 출근율 80% 미만' : '1년 이상 · 출근율 80% 이상'));
    text($('res-al-entitlement2'), r.entitlement + '일');
    text($('res-al-used'), nf(r.usedDays) + '일');
    text($('res-al-unused2'), r.unusedDays + '일');
    text($('res-al-hourly'), won(r.hourlyWage) + ' (' + won(r.monthlyWage) + ' ÷ ' + r.monthlyHours + '시간)');
    text($('res-al-daily2'), won(r.dailyWage));
    text($('res-al-allowance2'), won(r.allowance));
    text($('res-al-totalvalue'), won(r.totalValue));

    var body = $('al-table-body');
    if (body) {
      var rows = [];
      for (var i = 0; i < r.table.length; i++) {
        var t = r.table[i];
        rows.push('<tr' + (r.valid && t.years === r.years ? ' class="is-active"' : '') + '>'
          + '<td class="nowrap">' + t.years + '년 차' + (t.years === 21 ? ' 이상' : '') + '</td>'
          + '<td class="nowrap">' + t.days + '일</td>'
          + '<td class="nowrap">' + (t.years >= 3 ? '+' + (t.days - 15) + '일' : '기본') + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initAnnualLeave() {
    var form = $('annual-leave-form');
    if (!form) { return; }
    form.addEventListener('input', updateAnnualLeave);
    form.addEventListener('change', updateAnnualLeave);
    qsa('.quick-btn[data-al-wage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('al-wage').value = Number(parseFloat(btn.getAttribute('data-al-wage'))).toLocaleString('ko-KR');
        updateAnnualLeave();
      });
    });
    updateAnnualLeave();
  }

  /* =====================================================================
   * 34. 주택 양도소득세 계산기 (property-gains.html)
   * ===================================================================== */
  function readPropertyGainsInput() {
    return {
      salePrice: numVal($('pg-sale')),
      acqPrice: numVal($('pg-acq')),
      expenses: numVal($('pg-expense')),
      holdYears: Math.floor(numVal($('pg-hold'))),
      resideYears: Math.floor(numVal($('pg-reside'))),
      households: parseInt($('pg-households') ? $('pg-households').value : '1', 10) || 1,
      adjusted: $('pg-adjusted') ? $('pg-adjusted').checked : false
    };
  }

  function updatePropertyGains() {
    var r = E.calcPropertyGains(readPropertyGainsInput());

    var hhLabel = r.households === 1 ? '1세대 1주택' : (r.households === 2 ? '2주택' : '3주택 이상');
    var areaLabel = r.adjusted ? '조정대상지역' : '비조정대상지역';
    var stateLabel = !r.valid ? '금액 입력'
      : (r.fullyExempt ? '1세대 1주택 비과세'
        : (r.exemptEligible && r.highPrice ? '고가주택 — 12억 초과분 과세' : '과세 대상'));
    text($('pg-badge'), hhLabel + ' · ' + areaLabel + ' · ' + stateLabel + ' · 보유 ' + r.holdYears + '년·거주 ' + r.resideYears + '년');

    // KPI
    text($('res-pg-total'), won(r.totalTax));
    text($('res-pg-total-sub'), r.fullyExempt ? '1세대 1주택 비과세 (양도가액 12억 원 이하)'
      : ('양도소득세 ' + won(r.computedTax) + ' + 지방소득세 ' + won(r.localTax)));
    text($('res-pg-computed'), won(r.computedTax));
    text($('res-pg-computed-sub'), r.fullyExempt ? '비과세' : ('적용 세율 ' + pct(r.appliedRate, 0)
      + (r.shortRate > 0 ? ' · 단기보유 세율 ' + pct(r.shortRate, 0) + ' 비교' : '')));
    text($('res-pg-taxable'), won(r.taxableBase));
    text($('res-pg-taxable-sub'), '양도소득금액 ' + won(r.incomeAfterLt) + ' − 기본공제 ' + won(r.basicDeduction));
    text($('res-pg-gain'), won(r.gain));
    text($('res-pg-gain-sub'), '양도가액 − 취득가액 − 필요경비');

    // 안내/경고
    var alertEl = $('pg-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '양도가액과 취득가액을 입력하면 양도소득세를 계산합니다.';
      } else if (r.fullyExempt) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '1세대 1주택 비과세 요건을 충족하고 양도가액이 12억 원 이하라 양도소득세가 0원입니다. '
          + '(보유 ' + r.holdYears + '년' + (r.adjusted ? ' · 조정대상지역 거주 ' + r.resideYears + '년' : '') + ')';
      } else if (r.exemptEligible && r.highPrice) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '고가주택입니다 — 양도가액 12억 원 초과분 비율(' + pct(r.taxableRatio, 1) + ')의 양도차익에만 과세합니다. '
          + '과세대상 양도차익 ' + won(r.chargeableGain) + '.';
      } else if (r.surchargeApplies) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '조정대상지역 다주택(' + r.surchargeNotional + ') — 2027년 한시 완화 중과세율 기본세율 +' + pct(r.surcharge, 0) + 'p를 적용하고, '
          + '중과 대상은 장기보유특별공제가 배제됩니다. 2026년 중과라면 ' + won(r.reliefSaving) + ' 더 냈습니다.';
      } else if (!r.oneHome) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '비조정대상지역 다주택 — 기본세율과 장기보유특별공제 표1(보유 ' + pct(r.holdRate, 0) + ')을 적용합니다.';
      } else if (!r.exemptEligible) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '1세대 1주택이지만 비과세 요건(보유 2년 이상' + (r.adjusted ? ' · 조정대상지역 취득 시 거주 2년 이상' : '')
          + ')을 충족하지 않아 과세됩니다.';
      } else if (r.longResident) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '장기거주 1주택(거주 ' + r.resideYears + '년 · 양도가액 30억 원 이하)이라 양도소득 기본공제 2,500만 원이 적용됩니다 (2027.1.1. 이후 양도분).';
      } else {
        alertEl.hidden = true;
      }
    }

    // 상세
    text($('res-pg-saleprice'), won(r.salePrice));
    text($('res-pg-acqprice'), won(r.acqPrice));
    text($('res-pg-expenses'), '−' + won(r.expenses));
    text($('res-pg-gain2'), won(r.gain) + (r.loss ? ' (양도차손 — 과세 없음)' : ''));
    text($('res-pg-exempt'), r.fullyExempt ? '전액 비과세'
      : (r.exemptEligible && r.highPrice ? '고가주택 — 12억 초과분 비율 ' + pct(r.taxableRatio, 1) + '만 과세'
        : (r.oneHome ? '과세 — 1세대 1주택 비과세 요건 미충족' : (r.adjusted ? '과세 — 다주택 조정대상지역 중과' : '과세 — 다주택 기본세율'))));
    text($('res-pg-chargeable'), won(r.chargeableGain) + (r.taxableRatio < 1 ? ' (' + won(r.gain) + ' × ' + pct(r.taxableRatio, 1) + ')' : ''));
    text($('res-pg-holdrate'), r.fullyExempt ? '—' : (r.useTable2 ? pct(r.holdRate, 0) + ' (표2 · 보유 ' + r.holdYears + '년)'
      : (r.surchargeApplies ? '배제 (중과 대상)' : pct(r.holdRate, 0) + ' (표1 · 보유 ' + r.holdYears + '년)')));
    text($('res-pg-residerate'), r.fullyExempt ? '—' : (r.useTable2 ? pct(r.resideRate, 0) + ' (거주 ' + r.resideYears + '년)' : '0% (표2 요건 미충족)'));
    text($('res-pg-ltrate'), r.fullyExempt ? '—' : pct(r.ltRate, 0));
    text($('res-pg-ltded'), '−' + won(r.longTermDeduction));
    text($('res-pg-income'), won(r.incomeAfterLt));
    text($('res-pg-basic'), (r.longResident ? '2,500만 원 (장기거주 1주택 특례)' : '250만 원') + ' → −' + won(r.basicDeduction));
    text($('res-pg-taxable2'), won(r.taxableBase));
    text($('res-pg-appliedrate'), r.fullyExempt ? '—' : (pct(r.bracketRate, 0)
      + (r.surchargeApplies ? ' + ' + pct(r.surcharge, 0) + 'p = ' + pct(r.appliedRate, 0) + ' (중과)' : ' (기본세율)')
      + (r.shortRate > 0 ? ' · 단기 ' + pct(r.shortRate, 0) + ' 비교' : '')));
    text($('res-pg-computed2'), won(r.computedTax));
    text($('res-pg-local'), won(r.localTax));
    text($('res-pg-total2'), won(r.totalTax));
    text($('res-pg-effective'), r.gain > 0 ? pct(r.effectiveRate, 2) + ' (양도차익 대비)' : '—');
    text($('res-pg-surcharge'), r.surchargeApplies ? r.surchargeNotional + ' · 기본세율 +' + pct(r.surcharge, 0) + 'p (2027년 한시 완화)' : '해당 없음');
    text($('res-pg-relief'), r.surchargeApplies ? won(r.reliefSaving) + ' (2026년 중과 대비 절감)' : '해당 없음');
    text($('res-pg-short'), r.shortRate > 0 ? '보유 ' + (r.holdYears < 1 ? '1년 미만 ' : '1~2년 ') + pct(r.shortRate, 0) + ' 적용 (일반세율과 큰 금액)' : '해당 없음');

    // 기간별 공제율 표
    var body = $('pg-rate-body');
    if (body && r.ltTable) {
      var rows = [];
      for (var i = 0; i < r.ltTable.length; i++) {
        var t = r.ltTable[i];
        rows.push('<tr' + (t.years === r.holdYears ? ' class="is-active"' : '') + '><td>' + t.years + '년</td>'
          + '<td>' + pct(t.rate1, 0) + '</td>'
          + '<td>' + pct(t.hold2, 0) + '</td>'
          + '<td>' + pct(t.reside2, 0) + '</td>'
          + '<td>' + pct(t.sum2, 0) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initPropertyGains() {
    var form = $('property-gains-form');
    if (!form) { return; }
    form.addEventListener('input', updatePropertyGains);
    form.addEventListener('change', updatePropertyGains);
    qsa('.quick-btn[data-pg-sale]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('pg-sale').value = Number(parseFloat(btn.getAttribute('data-pg-sale'))).toLocaleString('ko-KR');
        updatePropertyGains();
      });
    });
    updatePropertyGains();
  }

  /* =====================================================================
   * 35. 자동차세 계산기 (car-tax.html)
   * ===================================================================== */
  function readCarTaxInput() {
    return {
      kind: $('ct-kind') ? $('ct-kind').value : 'car',
      cc: numVal($('ct-cc')),
      regDate: $('ct-reg') ? $('ct-reg').value : '',
      taxYear: parseInt($('ct-year') ? $('ct-year').value : '2027', 10) || 2027,
      payment: $('ct-payment') ? $('ct-payment').value : 'split'
    };
  }

  function updateCarTax() {
    var r = E.calcCarTax(readCarTaxInput());
    var ccField = document.querySelector('[data-ct-cc-field]');
    if (ccField) {
      if (r.kind === 'electric') { ccField.hidden = true; } else { ccField.hidden = false; }
    }

    var kindLabel = r.kind === 'electric' ? '전기·수소 등(배기량 없음)' : '일반 승용 ' + nf(r.cc) + 'cc';
    var ageLabel = r.kind === 'electric' ? '차령 경감 없음'
      : ('차령 ' + r.age1 + '년(1기분) / ' + r.age2 + '년(2기분)');
    text($('ct-badge'), r.taxYear + '년 · ' + kindLabel + ' · ' + ageLabel);

    // KPI
    text($('res-ct-total'), won(r.annualTotal));
    text($('res-ct-total-sub'), '자동차세 + 지방교육세 (연간)');
    text($('res-ct-driver'), won(r.annualDriver));
    text($('res-ct-driver-sub'), r.kind === 'electric' ? '정액 100,000원 (차령 경감 없음)'
      : ('경감 후 (기준 ' + won(r.baseAnnual) + ')'));
    text($('res-ct-edu'), won(r.annualEdu));
    text($('res-ct-edu-sub'), '자동차세의 30%');
    text($('res-ct-pay'), won(r.payTotal));
    text($('res-ct-pay-sub'), r.payment === 'split' ? '6월·12월 분납 (할인 없음)'
      : (r.paymentLabel.split(' (')[0] + ' · 절약 ' + won(r.saving)));

    // 안내/경고
    var alertEl = $('ct-alert');
    if (alertEl) {
      if (!r.valid) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '배기량과 최초 등록일을 입력하면 자동차세를 계산합니다.';
      } else if (r.kind === 'electric') {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '전기·수소 등 배기량이 없는 승용차는 「그 밖의 승용자동차」로 비영업용 연 100,000원 정액입니다. '
          + '차령 경감은 없고 지방교육세 30%를 더해 연 130,000원' + (r.lumpEligible ? '이며, 연세액이 10만 원 이하라 6월 1기분에 전액 고지되면 ' + won(r.lumpTotal) + '입니다.' : '입니다.');
      } else if (r.lumpEligible) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '연세액(자동차세)이 10만 원 이하라 제1기분(6월)에 1년 치가 전액 고지될 수 있습니다 — 일괄 고지 시 ' + won(r.lumpTotal)
          + ' (제2기분 세액의 5% ' + won(r.lumpDiscount) + ' 공제).';
      } else if (r.payment !== 'split') {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = r.paymentLabel + ' 선택 → 자동차세 공제 ' + won(r.discount) + ', 지방교육세 포함 총 ' + won(r.payTotal)
          + ' 납부 (분납 대비 ' + won(r.saving) + ' 절약).';
      } else {
        alertEl.hidden = true;
      }
    }

    // 상세
    text($('res-ct-kind'), r.kind === 'electric' ? '전기·수소 등 배기량 없는 승용 (비영업용)' : '일반 승용 자동차 (비영업용)');
    text($('res-ct-cc'), r.kind === 'electric' ? '배기량 없음 (정액 과세)' : nf(r.cc) + 'cc');
    text($('res-ct-unit'), r.kind === 'electric' ? '연 100,000원 정액' : 'cc당 ' + nf(r.unit) + '원');
    text($('res-ct-base'), won(r.baseAnnual));
    text($('res-ct-age1'), r.kind === 'electric' ? '경감 없음' : (r.age1 + '년 → ' + pct(r.h1.reduce, 0) + ' 경감'));
    text($('res-ct-age2'), r.kind === 'electric' ? '경감 없음' : (r.age2 + '년 → ' + pct(r.h2.reduce, 0) + ' 경감'));
    text($('res-ct-half1'), won(r.h1.driverTax) + ' + ' + won(r.h1.eduTax) + ' = ' + won(r.h1.driverTax + r.h1.eduTax));
    text($('res-ct-half2'), won(r.h2.driverTax) + ' + ' + won(r.h2.eduTax) + ' = ' + won(r.h2.driverTax + r.h2.eduTax));
    text($('res-ct-annualdriver'), won(r.annualDriver));
    text($('res-ct-annualedu'), won(r.annualEdu));
    text($('res-ct-annualtotal'), won(r.annualTotal));
    text($('res-ct-mode'), r.paymentLabel);
    text($('res-ct-discount'), '−' + won(r.discount));
    text($('res-ct-after'), won(r.driverAfter) + ' + ' + won(r.eduAfter) + ' = ' + won(r.payTotal));
    text($('res-ct-saving'), won(r.saving));
    text($('res-ct-lump'), r.lumpEligible ? won(r.lumpTotal) + ' (제2기분의 5% ' + won(r.lumpDiscount) + ' 공제)' : '해당 없음 (연세액 10만 원 초과)');

    var payBody = $('ct-pay-body');
    if (payBody && r.options) {
      var prow = [];
      for (var i = 0; i < r.options.length; i++) {
        var o = r.options[i];
        prow.push('<tr' + (o.selected ? ' class="is-active"' : '') + '><td>' + o.label + '</td>'
          + '<td>' + won(o.discount) + '</td>'
          + '<td>' + won(o.payTotal) + '</td>'
          + '<td>' + (o.saving > 0 ? won(o.saving) : '—') + '</td></tr>');
      }
      payBody.innerHTML = prow.join('');
    }

    var ageBody = $('ct-age-body');
    if (ageBody && r.ageTable) {
      if (r.kind === 'electric') {
        ageBody.innerHTML = '<tr><td colspan="4">전기·수소 등 배기량 없는 승용은 차령 경감이 없습니다 (연 100,000원 + 지방교육세 30,000원 = 130,000원).</td></tr>';
      } else {
        var arow = [];
        for (var a = 0; a < r.ageTable.length; a++) {
          var t = r.ageTable[a];
          arow.push('<tr' + (t.age === r.age1 && t.age === r.age2 ? ' class="is-active"' : '') + '><td>' + t.age + '년' + (t.age === 12 ? ' 이상' : '') + '</td>'
            + '<td>' + pct(t.reduce, 0) + '</td>'
            + '<td>' + won(t.driverTax) + '</td>'
            + '<td>' + won(t.eduTax) + '</td>'
            + '<td>' + won(t.total) + '</td></tr>');
        }
        ageBody.innerHTML = arow.join('');
      }
    }
  }

  function initCarTax() {
    var form = $('car-tax-form');
    if (!form) { return; }
    form.addEventListener('input', updateCarTax);
    form.addEventListener('change', updateCarTax);
    qsa('.quick-btn[data-ct-cc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ct-cc').value = btn.getAttribute('data-ct-cc');
        updateCarTax();
      });
    });
    updateCarTax();
  }

  /* =====================================================================
   * 36. 연말정산 인적공제·자녀세액공제 계산기 (family-deduction.html)
   * ===================================================================== */
  function readFamilyDeductionInput() {
    return {
      gross: numVal($('fd-gross')),
      year: $('fd-year') ? $('fd-year').value : '2026',
      spouse: $('fd-spouse') ? $('fd-spouse').checked : false,
      parents: Math.floor(numVal($('fd-parents'))),
      children: Math.floor(numVal($('fd-children'))),
      siblings: Math.floor(numVal($('fd-siblings'))),
      others: Math.floor(numVal($('fd-others'))),
      elderly: Math.floor(numVal($('fd-elderly'))),
      disabled: Math.floor(numVal($('fd-disabled'))),
      femaleHead: $('fd-female') ? $('fd-female').checked : false,
      singleParent: $('fd-single') ? $('fd-single').checked : false,
      childCreditCount: Math.floor(numVal($('fd-childcredit'))),
      birthCredit: $('fd-birth') ? $('fd-birth').value : 'none'
    };
  }

  function updateFamilyDeduction() {
    var r = E.calcFamilyDeduction(readFamilyDeductionInput());

    text($('fd-badge'), r.year + '년 귀속 · 자녀세액공제 ' + r.childAgeMin + '세 이상 · 기본공제 ' + r.basicCount + '명');

    // KPI
    text($('res-fd-personal'), won(r.personalDeduction));
    text($('res-fd-personal-sub'), '기본공제 ' + won(r.basicDeduction) + ' + 추가공제 ' + won(r.additionalDeduction));
    text($('res-fd-basic'), won(r.basicDeduction));
    text($('res-fd-basic-sub'), '본인 포함 ' + r.basicCount + '명 × 150만 원');
    text($('res-fd-taxcredit'), won(r.taxCreditTotal));
    text($('res-fd-taxcredit-sub'), '자녀세액공제 ' + won(r.childCredit) + ' + 출산·입양 ' + won(r.birthCredit));
    text($('res-fd-saving'), won(r.totalSaving));
    text($('res-fd-saving-sub'), '소득공제 절세 ' + won(r.deductionSaving) + ' + 세액공제 ' + won(r.creditSaving));

    // 안내/경고
    var alertEl = $('fd-alert');
    if (alertEl) {
      if (r.gross <= 0) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '총급여를 입력하면 인적공제 한도(종합소득금액)와 한계세율을 반영한 절세액을 계산합니다.';
      } else if (r.limitApplied) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '인적공제 합계 ' + won(r.personalDeduction) + '이 종합소득금액 ' + won(r.incomeAmount)
          + '을 초과해 초과분은 공제되지 않습니다(한도 적용 → ' + won(r.cappedDeduction) + ').';
      } else if (r.singleEligible && r.femaleHead) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '부녀자 공제(50만)와 한부모 공제(100만)가 중복되면 한부모 공제만 적용됩니다.';
      } else if (r.singleParent && !r.singleEligible) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '한부모 공제는 배우자가 없고 기본공제대상 직계비속(20세 이하 자녀 등)이 있어야 적용됩니다.';
      } else if (r.femaleHead && !r.femaleEligible) {
        alertEl.hidden = false; alertEl.className = 'alert error';
        alertEl.textContent = '부녀자 공제는 종합소득금액 3,000만 원 이하인 여성 근로자로서 배우자가 있거나 기본공제대상자가 있는 세대주만 해당합니다.';
      } else if (r.taxCreditTotal > 0) {
        alertEl.hidden = false; alertEl.className = 'alert ok';
        alertEl.textContent = '세액공제 ' + won(r.taxCreditTotal) + ' — 자녀세액공제 ' + won(r.childCredit)
          + (r.birthCredit > 0 ? ' + 출산·입양 세액공제 ' + won(r.birthCredit) : '') + '. 산출세액에서 직접 뺍니다.';
      } else {
        alertEl.hidden = true;
      }
    }

    // 상세
    text($('res-fd-gross'), won(r.gross));
    text($('res-fd-income'), won(r.incomeAmount) + ' (총급여 − 근로소득공제)');
    text($('res-fd-basiccount'), r.basicCount + '명 (본인 1 + 배우자 ' + (r.spouse ? 1 : 0) + ' + 직계존속 ' + r.parents
      + ' + 직계비속 ' + r.children + ' + 형제자매 ' + r.siblings + ' + 기타 ' + r.others + ')');
    text($('res-fd-basic2'), won(r.basicDeduction));
    text($('res-fd-elderly'), r.elderly + '명 × 100만 원 = ' + won(r.elderlyDeduction));
    text($('res-fd-disabled'), r.disabled + '명 × 200만 원 = ' + won(r.disabledDeduction));
    var famLabel = r.familyType === 'singleParent' ? '한부모 공제 100만 원'
      : (r.familyType === 'femaleHead' ? '부녀자 공제 50만 원' : '해당 없음');
    text($('res-fd-family'), famLabel + (r.familyDeduction > 0 ? ' = ' + won(r.familyDeduction) : ''));
    text($('res-fd-additional'), won(r.additionalDeduction));
    text($('res-fd-personal2'), won(r.personalDeduction));
    text($('res-fd-capped'), won(r.cappedDeduction) + (r.limitApplied ? ' (종합소득금액 한도 적용)' : ' (한도 내 전액 공제)'));
    text($('res-fd-childcount'), r.childCreditCount + '명 → ' + won(r.childCredit));
    var birthLabel = r.birthCreditType === 'first' ? '첫째 30만 원'
      : (r.birthCreditType === 'second' ? '둘째 50만 원' : (r.birthCreditType === 'third' ? '셋째 이상 70만 원' : '해당 없음'));
    text($('res-fd-birthorder'), birthLabel + (r.birthCredit > 0 ? ' = ' + won(r.birthCredit) : ''));
    text($('res-fd-taxcredit2'), won(r.taxCreditTotal));
    text($('res-fd-marginal'), pct(r.marginalRate, 0) + ' (지방소득세 포함 ' + pct(r.marginalRate * 1.1, 1) + ')');
    text($('res-fd-dedsaving'), won(r.deductionSaving));
    text($('res-fd-creditsaving'), won(r.creditSaving));
    text($('res-fd-totalsaving'), won(r.totalSaving));

    var hint = $('fd-age-hint');
    if (hint) {
      hint.textContent = r.year + '년 귀속 자녀세액공제 대상 나이는 ' + r.childAgeMin + '세 이상입니다 (2026년 9세 · 2027년 10세 · 2028년 11세 · 2029년 12세, 2017년생은 특례 제외).';
    }

    var body = $('fd-credit-body');
    if (body && r.childTable) {
      var rows = [];
      for (var i = 0; i < r.childTable.length; i++) {
        var t = r.childTable[i];
        rows.push('<tr' + (t.count === r.childCreditCount ? ' class="is-active"' : '') + '><td>' + t.count + '명</td><td>'
          + won(t.credit) + '</td></tr>');
      }
      body.innerHTML = rows.join('');
    }
  }

  function initFamilyDeduction() {
    var form = $('family-deduction-form');
    if (!form) { return; }
    form.addEventListener('input', updateFamilyDeduction);
    form.addEventListener('change', updateFamilyDeduction);
    qsa('.quick-btn[data-fd-gross]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('fd-gross').value = Number(parseFloat(btn.getAttribute('data-fd-gross'))).toLocaleString('ko-KR');
        updateFamilyDeduction();
      });
    });
    updateFamilyDeduction();
  }

  /* =====================================================================
   * 공통 초기화
   * ===================================================================== */
  /* =====================================================================
   * 허브 계산기 검색 필터 (index.html #calc-search)
   * ===================================================================== */
  function initHubFilter() {
    var input = $('calc-search');
    if (!input) { return; }
    var cards = qsa('#calculators .hero-card');
    var countEl = $('calc-search-count');
    function apply() {
      var q = String(input.value || '').trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (card) {
        var hit = !q || (card.textContent || '').toLowerCase().indexOf(q) !== -1;
        if (hit) { card.classList.remove('is-filtered-out'); shown++; }
        else { card.classList.add('is-filtered-out'); }
      });
      if (countEl) {
        countEl.textContent = q ? (shown + '개 표시 / ' + cards.length + '개') : (cards.length + '개 계산기');
      }
    }
    input.addEventListener('input', apply);
    apply();
  }

  function initNumberInputs() {
    qsa('.num-input').forEach(function (el) {
      el.addEventListener('input', function () { formatCommaInput(el); });
      el.addEventListener('blur', function () { formatCommaInput(el); });
      // 초기값 포맷 통일
      if (el.value) { el.value = Number(parseComma(el.value)).toLocaleString('ko-KR'); }
    });
  }

  function initToTop() {
    var btn = $('to-top');
    if (!btn) { return; }
    function onScroll() {
      if (window.scrollY > 600) { btn.classList.add('show'); } else { btn.classList.remove('show'); }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    onScroll();
  }

  // 계산 결과 직후 슬림 CTA — 정적 HTML이 이미 있으면 그대로 두고, 없을 때만 RESULT_CTA 로 삽입
  function initResultUpsell() {
    var file = (location.pathname || '').split('/').pop() || '';
    var cta = RESULT_CTA[file];
    if (!cta || qs('.result-upsell')) { return; }
    var basis = qs('.basis-box');
    if (!basis || !basis.parentNode) { return; }
    var box = document.createElement('div');
    box.className = 'result-upsell';
    var span = document.createElement('span');
    var strong = document.createElement('strong');
    strong.textContent = cta.line + ' →';
    span.appendChild(strong);
    span.appendChild(document.createTextNode(' ' + cta.name));
    var link = document.createElement('a');
    link.className = 'btn btn-primary';
    link.href = cta.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '리틀리에서 보기 · ' + cta.price + ' →';
    box.appendChild(span);
    box.appendChild(link);
    basis.parentNode.insertBefore(box, basis);
  }

  function init() {
    initConfig();
    initNumberInputs();
    initSeller();
    initYearEnd();
    initSalary();
    initSeverance();
    initLoan();
    initSavings();
    initHousing();
    initAuto();
    initGift();
    initUnemployment();
    initRefinance();
    initYearEnd2027();
    initIncomeTax();
    initJeonse();
    initInsurance();
    initPension();
    initPartTime();
    initDSR();
    initCapitalGains();
    initInheritance();
    initCardDeduction();
    initCompound();
    initJeonseIns();
    initMortgageEarly();
    initRetirement();
    initJeonseLoan();
    initGiftTaxSim();
    initVatSeller();
    initPayConvert();
    initDividendFire();
    initBrokerTax();
    initWorkCredit();
    initAnnualLeave();
    initPropertyGains();
    initCarTax();
    initFamilyDeduction();
    initResultUpsell();
    initHubFilter();
    initToTop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
