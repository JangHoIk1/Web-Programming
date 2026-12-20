/* Jeonse Radar — front-end. Plain JS, no build step. */
(() => {
  "use strict";

  const I18N = {
    en: {
      tagline: "Read the lease like a scammer would — before you wire the deposit.",
      introLead:
        "Jeonse Radar audits a Korean housing lease (전세·월세 계약서) before you sign. Upload photos of the contract and the registry extract (등기부등본): an open vision-language model reads every page, the numbers are checked deterministically, and the rules are grounded with a live web search.",
      introSub: "Every inference call goes directly to Nebius Token Factory — no router in between.",
      chipRead: "— reads pages + reasons",
      chipTavily: "— live rule lookup",
      chipSecond: "— second opinion",
      dropContractTitle: "1 · Lease contract pages",
      dropContractSub: "Photos or screenshots of every page (1–6) — click or drop files here",
      dropRegistryTitle: "2 · Registry extract (등기부등본)",
      dropRegistrySub: "등기사항전부증명서 — optional, but this is where the traps hide",
      marketLabel: "Market price (시세, optional)",
      loadSample: "Load the synthetic sample deal",
      runAudit: "Run the audit",
      hint: "Pages are sent to the Nebius Token Factory API for this audit only and are not stored by this app. Upload samples only — this is an information tool, not legal advice.",
      stepRead: "Reading every page",
      stepChecks: "Cross-checking ownership & deposit math",
      stepGround: "Grounding the rules with live web search",
      stepAnalyze: "Writing the risk report",
      stepChallenge: "Second opinion from another model",
      stepReport: "Assembling the report",
      secSnapshot: "Deal snapshot",
      secFlags: "Red flags",
      secDeposit: "Deposit safety",
      secChecklist: "Before you sign",
      secRefs: "References",
      secSecond: "Second review",
      secLimits: "Limitations",
      printBtn: "Print / Save as PDF",
      mdBtn: "Download report (.md)",
      jsonBtn: "Download raw JSON",
      footer: "Jeonse Radar · a hackathon project for the Nebius AI Builder Hackathon. Inference on Nebius Token Factory (api.tokenfactory.nebius.com/v1). Not legal advice.",
      verdictHigh: "High risk",
      verdictMedium: "Caution",
      verdictLow: "Low risk",
      verdictUnclear: "Could not fully assess",
      verdictKicker: "Verdict",
      lessor: "Lessor (임대인)",
      registryOwner: "Registered owner (등기부 갑구)",
      property: "Property",
      deposit: "Deposit (보증금)",
      monthly: "Monthly rent (차임)",
      term: "Lease term",
      senior: "Senior claims on registry",
      market: "Market price (시세)",
      notProvided: "not provided",
      mismatch: "— does NOT match the lessor",
      match: "— matches the lessor",
      whyLabel: "Why it matters",
      askLabel: "Ask before signing",
      pageLabel: "page",
      secondKeep: "second reviewer: kept",
      secondDowngrade: "second reviewer: downgraded",
      secondReject: "second reviewer: rejected",
      secondAdded: "found by second reviewer",
      rejectedTitle: (n) => `Rejected by the second reviewer (${n})`,
      refLink: "reference",
      depDeposit: "Deposit",
      depMortgages: "Mortgages (채권최고액)",
      depSeizures: "Seizures (가압류 등)",
      depSenior: "Total senior claims",
      depMarket: "Market price",
      depEquity: "Value left after senior claims",
      depGap: "Deposit gap (at risk)",
      depRatio: "Deposit + senior claims ÷ price",
      depCoverage: "Deposit ÷ price",
      depLevels: { high: "HIGH RISK", medium: "CAUTION", low: "LOW RISK", unknown: "NOT ENOUGH DATA" },
      depMathLevels: { uncovered: "UNCOVERED", shortfall: "SHORTFALL", tight: "TIGHT", buffered: "BUFFERED", unknown: "UNKNOWN" },
      secondSummaryFallback: "The second reviewer did not run for this audit.",
      metaTemplate: (m) => `${m.models.vision_and_reasoning} + ${m.models.second_opinion} · Nebius Token Factory · ${m.seconds}s · references: ${m.references_source}`,
      needFiles: "Add at least one photo of the lease contract (or load the synthetic sample deal).",
      errorPrefix: "Audit failed: ",
      loading: "Working…",
      tokens: "tokens",
      srcTavily: "live Tavily",
      srcOffline: "offline snapshot",
      emptyFlags: "No flag was raised by the models for these pages.",
      snapshotNote: "Facts read: Nemotron 3.5 Super VL",
    },
    ko: {
      tagline: "보증금을 송금하기 전에, 사기꾼의 눈으로 계약서를 읽습니다.",
      introLead:
        "Jeonse Radar는 서명하기 전에 주택 임대차 계약서를 점검합니다. 계약서와 등기부등본 사진을 올리면 오픈 비전-언어 모델이 모든 페이지를 읽고, 숫자는 코드로 직접 계산하며, 법령·제도는 실시간 웹 검색으로 근거를 붙입니다.",
      introSub: "모든 추론 호출은 라우터 없이 Nebius Token Factory로 직접 전송됩니다.",
      chipRead: "— 페이지 판독 + 추론",
      chipTavily: "— 실시간 규정 검색",
      chipSecond: "— 제2의 의견 검토",
      dropContractTitle: "1 · 임대차 계약서 페이지",
      dropContractSub: "모든 페이지 사진·스크린샷 (1~6장) — 클릭하거나 여기로 끌어다 놓으세요",
      dropRegistryTitle: "2 · 등기사항전부증명서 (등기부등본)",
      dropRegistrySub: "선택이지만, 함정은 대부분 여기에 있습니다",
      marketLabel: "시세 (선택)",
      loadSample: "합성 샘플 계약 불러오기",
      runAudit: "계약서 점검 시작",
      hint: "페이지는 이 점검을 위해서만 Nebius Token Factory API로 전송되며 앱에 저장되지 않습니다. 샘플만 올려 주세요 — 법률 자문이 아닌 정보 제공 도구입니다.",
      stepRead: "모든 페이지 판독",
      stepChecks: "소유자·보증금 안전 계산",
      stepGround: "실시간 웹 검색으로 근거 확인",
      stepAnalyze: "위험 리포트 작성",
      stepChallenge: "다른 모델의 제2의 의견",
      stepReport: "리포트 조립",
      secSnapshot: "계약 요약",
      secFlags: "위험 신호",
      secDeposit: "보증금 안전성",
      secChecklist: "서명 전에 할 일",
      secRefs: "참고 자료",
      secSecond: "제2의 의견",
      secLimits: "한계",
      printBtn: "인쇄 / PDF로 저장",
      mdBtn: "리포트 다운로드 (.md)",
      jsonBtn: "원본 JSON 다운로드",
      footer: "Jeonse Radar · Nebius AI Builder Hackathon 출품작. Nebius Token Factory(api.tokenfactory.nebius.com/v1)에서 추론. 법률 자문이 아닙니다.",
      verdictHigh: "높은 위험",
      verdictMedium: "주의",
      verdictLow: "낮은 위험",
      verdictUnclear: "충분히 판단하기 어려움",
      verdictKicker: "종합 판단",
      lessor: "임대인",
      registryOwner: "등기부 소유자(갑구)",
      property: "목적물",
      deposit: "보증금",
      monthly: "월 차임",
      term: "임대차 기간",
      senior: "등기 선순위 채권",
      market: "시세",
      notProvided: "미입력",
      mismatch: "— 임대인과 불일치",
      match: "— 임대인과 일치",
      whyLabel: "왜 위험한가",
      askLabel: "서명 전에 물어볼 것",
      pageLabel: "쪽",
      secondKeep: "제2검토: 유지",
      secondDowngrade: "제2검토: 강등",
      secondReject: "제2검토: 기각",
      secondAdded: "제2검토가 추가로 발견",
      rejectedTitle: (n) => `제2검토에서 기각된 항목 (${n})`,
      refLink: "근거",
      depDeposit: "보증금",
      depMortgages: "근저당 채권최고액",
      depSeizures: "가압류 등",
      depSenior: "선순위 채권 합계",
      depMarket: "시세",
      depEquity: "선순위 채권 공제 후 가치",
      depGap: "보증금 부족분(위험 노출)",
      depRatio: "(보증금+선순위) ÷ 시세",
      depCoverage: "보증금 ÷ 시세",
      depLevels: { high: "높은 위험", medium: "주의", low: "낮은 위험", unknown: "판단 자료 부족" },
      depMathLevels: { uncovered: "담보 부족", shortfall: "부족분 발생", tight: "빠듯함", buffered: "여유 있음", unknown: "알 수 없음" },
      secondSummaryFallback: "이번 점검에서는 제2검토가 실행되지 않았습니다.",
      metaTemplate: (m) => `${m.models.vision_and_reasoning} + ${m.models.second_opinion} · Nebius Token Factory · ${m.seconds}초 · 참고자료: ${m.references_source}`,
      needFiles: "임대차 계약서 사진을 한 장 이상 올리거나 합성 샘플을 불러와 주세요.",
      errorPrefix: "점검 실패: ",
      loading: "작업 중…",
      tokens: "토큰",
      srcTavily: "Tavily 실시간",
      srcOffline: "오프라인 스냅샷",
      emptyFlags: "이 페이지들에서는 모델이 위험 신호를 찾지 못했습니다.",
      snapshotNote: "판독: Nemotron 3.5 Super VL",
    },
  };

  const state = {
    lang: "en",
    contract: [],
    registry: [],
    report: null,
    busy: false,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const t = (key) => (I18N[state.lang] && I18N[state.lang][key]) ?? I18N.en[key] ?? key;

  // ---------------------------------------------------------------- i18n
  function applyLang(lang) {
    state.lang = lang;
    document.documentElement.lang = lang === "ko" ? "ko" : "en";
    $$("[data-i18n]").forEach((node) => {
      const key = node.getAttribute("data-i18n");
      const value = I18N[lang][key];
      if (typeof value === "string") node.textContent = value;
    });
    $$(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
    if (state.report) renderReport(state.report);
    updateRunButton();
  }

  // ---------------------------------------------------------------- helpers
  function esc(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }
  function krw(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
    return "₩" + Number(n).toLocaleString("en-US");
  }
  function pct(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
    return Number(n).toFixed(1) + "%";
  }

  // ---------------------------------------------------------------- files
  function renderThumbs() {
    const draw = (listName, container) => {
      container.innerHTML = "";
      state[listName].forEach((file, idx) => {
        const div = document.createElement("div");
        div.className = "thumb";
        const img = document.createElement("img");
        img.alt = file.name;
        img.src = URL.createObjectURL(file);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = "×";
        btn.setAttribute("aria-label", "remove " + file.name);
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          state[listName].splice(idx, 1);
          renderThumbs();
          updateRunButton();
        });
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = file.name;
        div.append(img, btn, name);
        container.appendChild(div);
      });
    };
    draw("contract", $("#thumbsContract"));
    draw("registry", $("#thumbsRegistry"));
  }

  function addFiles(listName, fileList) {
    const files = Array.from(fileList || []).filter((f) => /image\/(png|jpeg|webp)/.test(f.type));
    const room = 8 - state.contract.length - state.registry.length;
    state[listName].push(...files.slice(0, Math.max(0, room)));
    renderThumbs();
    updateRunButton();
  }

  function updateRunButton() {
    const has = state.contract.length + state.registry.length > 0;
    const btn = $("#runBtn");
    btn.disabled = state.busy || !has;
    btn.textContent = state.busy ? t("loading") : t("runAudit");
  }

  function wireDrop(dropId, inputId, listName) {
    const drop = $(dropId);
    const input = $(inputId);
    input.addEventListener("change", () => {
      addFiles(listName, input.files);
      input.value = "";
    });
    ["dragenter", "dragover"].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add("drag");
      })
    );
    ["dragleave", "drop"].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.remove("drag");
      })
    );
    drop.addEventListener("drop", (e) => addFiles(listName, e.dataTransfer.files));
  }

  // ---------------------------------------------------------------- sample
  async function loadSample() {
    const wanted = [
      { list: "contract", path: "sample/contract_p1.png" },
      { list: "contract", path: "sample/contract_p2.png" },
      { list: "registry", path: "sample/registry.png" },
    ];
    state.contract = [];
    state.registry = [];
    for (const item of wanted) {
      const res = await fetch(item.path);
      const blob = await res.blob();
      const name = item.path.split("/").pop();
      state[item.list].push(new File([blob], name, { type: "image/png" }));
    }
    $("#marketPrice").value = "380000000";
    renderThumbs();
    updateRunButton();
    $("#sampleBtn").textContent = state.lang === "ko" ? "샘플 불러옴 ✓" : "Sample loaded ✓";
    setTimeout(() => {
      $("#sampleBtn").textContent = t("loadSample");
    }, 2600);
  }

  // ---------------------------------------------------------------- audit
  function resetProgress() {
    $$("#steps li").forEach((li) => {
      li.classList.remove("active", "done", "skipped");
      li.querySelector(".detail").textContent = "";
    });
    $("#progressCard").classList.remove("hidden");
    $("#errorBox").classList.add("hidden");
    $("#resultCard").classList.add("hidden");
  }

  function setStep(id, status, detail) {
    const li = document.querySelector(`#steps li[data-step="${id}"]`);
    if (!li) return;
    li.classList.remove("active", "done", "skipped");
    if (status === "start") li.classList.add("active");
    if (status === "done") li.classList.add("done");
    if (status === "skipped") li.classList.add("skipped");
    if (detail) li.querySelector(".detail").textContent = detail;
  }

  async function runAudit() {
    if (state.busy) return;
    const total = state.contract.length + state.registry.length;
    if (!total) {
      showError(t("needFiles"));
      return;
    }
    state.busy = true;
    updateRunButton();
    resetProgress();

    const fd = new FormData();
    [...state.contract, ...state.registry].forEach((file) => fd.append("pages", file, file.name));
    const market = $("#marketPrice").value.trim();
    if (market) fd.append("market_price", market);
    fd.append("language", state.lang);

    try {
      const res = await fetch("/api/audit", { method: "POST", body: fd });
      if (!res.ok || !res.body) {
        let msg = `HTTP ${res.status}`;
        try {
          const data = await res.json();
          if (data && data.error) msg = data.error;
        } catch (_) {}
        throw new Error(msg);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n\n")) >= 0) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of chunk.split("\n")) {
            if (!line.startsWith("data:")) continue;
            let event;
            try {
              event = JSON.parse(line.slice(5).trim());
            } catch (_) {
              continue;
            }
            handleEvent(event);
          }
        }
      }
    } catch (err) {
      showError(t("errorPrefix") + (err && err.message ? err.message : String(err)));
    } finally {
      state.busy = false;
      updateRunButton();
    }
  }

  function handleEvent(event) {
    if (event.type === "step") {
      setStep(event.id, event.status, event.detail);
      if (event.id === "report" && event.status === "done") {
        $("#progressCard").classList.add("hidden");
      }
    } else if (event.type === "report") {
      state.report = event.report;
      $("#progressCard").classList.add("hidden");
      $("#resultCard").classList.remove("hidden");
      renderReport(event.report);
      $("#resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (event.type === "error") {
      $("#progressCard").classList.add("hidden");
      showError(t("errorPrefix") + event.message);
    }
  }

  function showError(message) {
    const box = $("#errorBox");
    box.textContent = message;
    box.classList.remove("hidden");
  }

  // ---------------------------------------------------------------- render
  function renderReport(report) {
    const facts = report.facts || {};
    const checks = report.checks || {};
    const analysis = report.analysis || {};
    const verdict = analysis.verdict || {};
    const level = (verdict.level || "unclear").toLowerCase();
    const verdictBox = $("#verdict");
    verdictBox.className = "verdict " + level;
    $("#verdictKicker").textContent = `${t("verdictKicker")} — ${t("verdict" + level.charAt(0).toUpperCase() + level.slice(1)) || level}`;
    $("#verdictHeadline").textContent = verdict.headline || "";
    $("#verdictSummary").textContent = verdict.summary || "";

    // ---- snapshot
    const snap = $("#snapshot");
    const terms = facts.terms || {};
    const prop = facts.property || {};
    const owner = checks.owner_check || {};
    const safety = checks.deposit_safety || {};
    const registry = facts.registry || null;
    const items = [];
    const add = (k, v, cls = "") => items.push({ k, v, cls });

    const lessorCls = owner.status === "mismatch" ? "warn" : "";
    add(t("lessor"), (facts.lessor || {}).name || "—", lessorCls);
    let ownerText = registry ? registry.owner_name || "—" : t("notProvided");
    if (owner.status === "mismatch") ownerText += " " + t("mismatch");
    if (owner.status === "match") ownerText += " " + t("match");
    add(t("registryOwner"), ownerText, owner.status === "mismatch" ? "warn" : owner.status === "match" ? "ok" : "");
    add(t("property"), [prop.address, prop.building, prop.unit].filter(Boolean).join(" ") || "—");
    add(t("deposit"), krw(terms.deposit_krw));
    add(t("monthly"), krw(terms.monthly_rent_krw || 0));
    add(t("term"), `${terms.start_date || "—"} → ${terms.end_date || "—"}`);
    add(
      t("senior"),
      safety.senior_claims_krw
        ? `${krw(safety.senior_claims_krw)} (${t("depMortgages")} ${krw(safety.mortgage_max_claim_krw)} + ${t("depSeizures")} ${krw(safety.seizure_claim_krw)})`
        : "₩0",
      safety.senior_claims_krw ? "warn" : "ok"
    );
    add(t("market"), safety.market_price_krw ? krw(safety.market_price_krw) : t("notProvided"));
    snap.innerHTML = items
      .map(
        (it) =>
          `<div class="kv ${it.cls}"><div class="k">${esc(it.k)}</div><div class="v">${esc(it.v)}</div></div>`
      )
      .join("");

    // ---- flags
    const flags = report.flags || [];
    const flagsBox = $("#flags");
    if (!flags.length) {
      flagsBox.innerHTML = `<p class="footnote">${esc(t("emptyFlags"))}</p>`;
    } else {
      flagsBox.innerHTML = flags
        .map((f) => flagHtml(f, report))
        .join("");
    }
    const rejected = report.rejected_flags || [];
    const rejectedBox = $("#rejectedBox");
    if (rejected.length) {
      rejectedBox.classList.remove("hidden");
      $("#rejectedSummary").textContent = t("rejectedTitle")(rejected.length);
      $("#rejectedList").innerHTML = rejected.map((f) => flagHtml(f, report)).join("");
    } else {
      rejectedBox.classList.add("hidden");
    }

    // ---- deposit safety
    const dep = analysis.deposit_safety || {};
    const depLevel = (dep.level || "unknown").toLowerCase();
    const mathLevel = (safety.level || "unknown").toLowerCase();
    const cell = (label, value, risk = false) =>
      `<div class="m ${risk ? "risk" : ""}"><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div></div>`;
    let mathHtml = "";
    if (safety.market_price_krw) {
      mathHtml = `<div class="math">
        ${cell(t("depDeposit"), krw(safety.deposit_krw))}
        ${cell(t("depMortgages"), krw(safety.mortgage_max_claim_krw))}
        ${cell(t("depSeizures"), krw(safety.seizure_claim_krw))}
        ${cell(t("depSenior"), krw(safety.senior_claims_krw), safety.senior_claims_krw > 0)}
        ${cell(t("depMarket"), krw(safety.market_price_krw))}
        ${cell(t("depEquity"), krw(safety.equity_after_senior_krw), safety.equity_after_senior_krw < safety.deposit_krw)}
        ${cell(t("depGap"), krw(safety.deposit_gap_krw), safety.deposit_gap_krw > 0)}
        ${cell(t("depRatio"), pct(safety.total_claims_to_price_percent), safety.over_leveraged)}
        ${cell(t("depCoverage"), pct(safety.deposit_to_price_percent))}
      </div>`;
    } else {
      mathHtml = `<div class="math">
        ${cell(t("depDeposit"), krw(safety.deposit_krw))}
        ${cell(t("depMortgages"), krw(safety.mortgage_max_claim_krw))}
        ${cell(t("depSeizures"), krw(safety.seizure_claim_krw))}
        ${cell(t("depSenior"), krw(safety.senior_claims_krw), safety.senior_claims_krw > 0)}
      </div>`;
    }
    $("#depositCard").innerHTML = `
      <span class="deposit-level ${esc(depLevel)}">${esc(t("depLevels")[depLevel] || depLevel)}</span>
      ${safety.market_price_krw ? `<span class="chip" style="margin-left:8px">${esc(t("depMathLevels")[mathLevel] || mathLevel)}</span>` : ""}
      <p style="margin:8px 0 0">${esc(dep.explanation || "")}</p>
      ${mathHtml}
    `;

    // ---- checklist
    $("#checklist").innerHTML = (analysis.checklist || [])
      .map((c) => `<li><b>${esc(c.item)}</b><span>${esc(c.detail)}</span></li>`)
      .join("");

    // ---- references
    $("#refs").innerHTML = (report.references || [])
      .map(
        (r) =>
          `<li id="ref-${esc(r.id)}"><a href="${esc(r.url)}" target="_blank" rel="noopener">[${esc(r.id)}] ${esc(r.title || r.query)}</a>` +
          ` <span class="chip">${esc(r.source === "tavily" ? t("srcTavily") : t("srcOffline"))}</span>` +
          `<span class="snip">${esc(r.content || "")}</span></li>`
      )
      .join("");

    // ---- second opinion summary
    const second = report.second_opinion;
    if (second) {
      const reviews = second.reviews || [];
      const counts = { keep: 0, downgrade: 0, reject: 0 };
      reviews.forEach((r) => {
        if (counts[r.decision] !== undefined) counts[r.decision] += 1;
      });
      const added = (second.additional_flags || []).length;
      $("#secondSummary").textContent = second.summary || "";
      $("#secondMeta").textContent =
        `${t("secondKeep")} ${counts.keep} · ${t("secondDowngrade")} ${counts.downgrade} · ${t("secondReject")} ${counts.reject} · ${t("secondAdded")} ${added}`;
    } else {
      $("#secondSummary").textContent = t("secondSummaryFallback");
      $("#secondMeta").textContent = report.meta.second_opinion_error || "";
    }

    // ---- limitations
    $("#limitations").innerHTML = (analysis.limitations || [])
      .map((l) => `<li><span>${esc(l)}</span></li>`)
      .join("");

    // ---- meta line
    const calls = report.meta.calls || [];
    const inTok = calls.reduce((a, c) => a + (c.prompt_tokens || 0), 0);
    const outTok = calls.reduce((a, c) => a + (c.completion_tokens || 0), 0);
    $("#metaLine").textContent =
      t("metaTemplate")(report.meta) + ` · ${inTok.toLocaleString()} in / ${outTok.toLocaleString()} out ${t("tokens")}`;
  }

  function flagHtml(f, report) {
    const sev = (f.severity || "info").toLowerCase();
    const sevLabel = { red: "RED", amber: "AMBER", info: "INFO" }[sev] || sev.toUpperCase();
    const page = f.evidence_page ? `<span class="page-chip">${esc(t("pageLabel"))} ${esc(f.evidence_page)}</span>` : "";
    let ref = "";
    if (f.reference_id) {
      ref = ` <a class="ref-link" href="#ref-${esc(f.reference_id)}">${esc(t("refLink"))} ${esc(f.reference_id)}</a>`;
    }
    let secondLine = "";
    if (f.source === "second_opinion") {
      secondLine = `<div class="second">＋ ${esc(t("secondAdded"))}</div>`;
    } else if (f.second_decision && f.second_opinion) {
      const label = f.second_decision === "keep" ? t("secondKeep") : f.second_decision === "downgrade" ? t("secondDowngrade") : t("secondReject");
      secondLine = `<div class="second">${esc(label)} — ${esc(f.second_opinion)}</div>`;
    }
    return `<article class="flag ${sev}">
      <div class="flag-head">
        <span class="sev ${sev}">${esc(sevLabel)}</span>
        <h3>${esc(f.title || "")}</h3>${page}
      </div>
      ${f.evidence_quote ? `<blockquote class="quote">${esc(f.evidence_quote)}</blockquote>` : ""}
      <p class="why"><b>${esc(t("whyLabel"))}</b>${esc(f.why || "")}${ref}</p>
      <p class="ask"><b>${esc(t("askLabel"))}</b>${esc(f.ask || "")}</p>
      ${secondLine}
    </article>`;
  }

  // ---------------------------------------------------------------- downloads
  function reportMarkdown() {
    const r = state.report;
    if (!r) return "";
    const a = r.analysis || {};
    const v = a.verdict || {};
    const lines = [];
    lines.push("# Jeonse Radar — lease pre-signing report", "");
    lines.push(`**${t("verdictKicker")}: ${String(v.level || "").toUpperCase()} — ${v.headline || ""}**`, "");
    lines.push(v.summary || "", "");
    lines.push("## " + t("secSnapshot"), "");
    lines.push("```json", JSON.stringify(r.checks || {}, null, 2), "```", "");
    lines.push("## " + t("secFlags"), "");
    (r.flags || []).forEach((f) => {
      lines.push(`### [${String(f.severity).toUpperCase()}] ${f.title} (page ${f.evidence_page ?? "—"})`);
      lines.push(`> ${f.evidence_quote || ""}`, "");
      lines.push(`- ${t("whyLabel")}: ${f.why || ""}`);
      lines.push(`- ${t("askLabel")}: ${f.ask || ""}`, "");
    });
    lines.push("## " + t("secDeposit"), "");
    lines.push((a.deposit_safety || {}).explanation || "", "");
    lines.push("```json", JSON.stringify(r.checks.deposit_safety || {}, null, 2), "```", "");
    lines.push("## " + t("secChecklist"), "");
    (a.checklist || []).forEach((c) => lines.push(`- **${c.item}** — ${c.detail}`));
    lines.push("", "## " + t("secRefs"), "");
    (r.references || []).forEach((ref) => lines.push(`- [${ref.id}] ${ref.title} — ${ref.url}`));
    lines.push("", "## " + t("secLimits"), "");
    (a.limitations || []).forEach((l) => lines.push(`- ${l}`));
    lines.push("", "_" + t("footer") + "_");
    return lines.join("\n");
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  // ---------------------------------------------------------------- wire up
  function init() {
    wireDrop("#dropContract", "#fileContract", "contract");
    wireDrop("#dropRegistry", "#fileRegistry", "registry");
    $$(".lang button").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
    $("#sampleBtn").addEventListener("click", loadSample);
    $("#runBtn").addEventListener("click", runAudit);
    $("#printBtn").addEventListener("click", () => window.print());
    $("#mdBtn").addEventListener("click", () => download("jeonse-radar-report.md", reportMarkdown(), "text/markdown;charset=utf-8"));
    $("#jsonBtn").addEventListener("click", () => download("jeonse-radar-report.json", JSON.stringify(state.report, null, 2), "application/json"));
    applyLang("en");
    updateRunButton();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
