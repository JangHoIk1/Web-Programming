/* StellarHold static demo app — no build step, no runtime dependencies. */
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const DEMO = (typeof window !== "undefined" && window.STELLARHOLD_DEMO) || { runs: [] };
const NETWORK = "testnet";
const EXPLORER = "https://stellar.expert/explorer/testnet";

function shortHash(h, head = 10, tail = 6) {
  if (!h) return "";
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}
function txLink(hash, label) {
  if (!hash) return "";
  return `<a href="${EXPLORER}/tx/${esc(hash)}" target="_blank" rel="noopener" title="${esc(hash)}">${esc(label || shortHash(hash))}</a>`;
}
function copyText(text, msg) {
  const done = () => toast(msg || "Copied");
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch (e) { /* ignore */ }
  document.body.removeChild(ta);
  done();
}
let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1600);
}

/* ------------------------------------------------------------------ */
/* SHA-256 (pure JS, works on file:// and GitHub Pages alike)          */
/* ------------------------------------------------------------------ */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const ror32 = (x, n) => (x >>> n) | (x << (32 - n));

function sha256Hex(bytes) {
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = bytes.length;
  const padded = new Uint8Array((((len + 9) + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  const bitLen = len * 8;
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ror32(w[i - 15], 7) ^ ror32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror32(w[i - 2], 17) ^ ror32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ror32(e, 6) ^ ror32(e, 11) ^ ror32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ror32(a, 2) ^ ror32(a, 13) ^ ror32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((x) => x.toString(16).padStart(8, "0")).join("");
}
const utf8Encoder = new TextEncoder();
function sha256Text(text) { return sha256Hex(utf8Encoder.encode(text)); }

/* ------------------------------------------------------------------ */
/* Manifest normalisation & canonical form (mirror of manifest.py)     */
/* ------------------------------------------------------------------ */
const PUBKEY_RE = /^G[A-Z2-7]{55}$/;
const AMOUNT_RE = /^\d+(\.\d{1,7})?$/;
const DEADLINE_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function normalizeAmount(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!AMOUNT_RE.test(s)) return { error: "amount must be a decimal with at most 7 decimals" };
  const [ip, fp = ""] = s.split(".");
  const intPart = BigInt(ip).toString();
  const frac = fp.padEnd(7, "0").slice(0, 7);
  if (BigInt(intPart) === 0n && /^0*$/.test(frac)) return { error: "amount must be greater than zero" };
  return { value: `${intPart}.${frac}` };
}

function normalizeDeadline(raw) {
  const s = String(raw == null ? "" : raw).trim().replace(/Z$/, "").replace(/\+00:00$/, "");
  const m = DEADLINE_RE.exec(s);
  if (!m) return { error: "deadline must be YYYY-MM-DDTHH:MM (UTC)" };
  const [, date, hh, mm, ss = "00"] = m;
  const norm = `${date}T${hh}:${mm}:${ss}Z`;
  if (!isFinite(Date.parse(norm))) return { error: "deadline is not a valid date" };
  return { value: norm, epoch: Math.floor(Date.parse(norm) / 1000) };
}

function canonicalJson(project) {
  return JSON.stringify({
    asset: project.asset,
    client: project.client,
    milestones: project.milestones.map((m) => ({ amount: m.amount, deadline: m.deadline, id: m.id, title: m.title })),
    project: project.project,
    version: project.version,
    worker: project.worker,
  });
}

/** Validate raw builder state → { ok, errors, warnings, project, canonical, hashHex } */
function validateProject(state) {
  const errors = [];
  const warnings = [];
  const project = { version: 1, project: String(state.project || "").trim(), client: String(state.client || "").trim(), worker: String(state.worker || "").trim(), asset: "native", milestones: [] };
  if (!project.project) errors.push("Project name must not be empty.");
  if (!PUBKEY_RE.test(project.client)) errors.push("Client is not a valid Stellar public key (G…, 56 chars).");
  if (!PUBKEY_RE.test(project.worker)) errors.push("Worker is not a valid Stellar public key (G…, 56 chars).");
  if (project.client && project.client === project.worker) errors.push("Client and worker must be different accounts.");
  if (!state.milestones.length) errors.push("At least one milestone is required.");
  const seen = new Set();
  const nowEpoch = Math.floor(Date.now() / 1000);
  state.milestones.forEach((raw, i) => {
    const label = raw.id ? raw.id : `#${i + 1}`;
    const id = String(raw.id || "").trim();
    const title = String(raw.title || "").trim();
    if (!id) errors.push(`Milestone ${label}: id must not be empty.`);
    else if (id.includes("|")) errors.push(`Milestone ${label}: id must not contain '|'.`);
    else if (seen.has(id)) errors.push(`Milestone ${label}: duplicate id.`);
    seen.add(id);
    if (!title) errors.push(`Milestone ${label}: needs a title.`);
    const amt = normalizeAmount(raw.amount);
    if (amt.error) errors.push(`Milestone ${label}: ${amt.error}.`);
    const dl = normalizeDeadline(raw.deadline);
    if (dl.error) errors.push(`Milestone ${label}: ${dl.error}.`);
    else if (dl.epoch <= nowEpoch) warnings.push(`Milestone ${label}: deadline is in the past — the refund window would already be open.`);
    if (id && title && amt.value && dl.value) {
      project.milestones.push({ id, title, amount: amt.value, deadline: dl.value });
    }
  });
  const ok = errors.length === 0;
  const canonical = ok ? canonicalJson(project) : null;
  const hashHex = ok ? sha256Text(canonical) : null;
  return { ok, errors, warnings, project, canonical, hashHex };
}

function manifestFromProject(project) { return project; }

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */
function showTab(name) {
  $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tabpane").forEach((p) => p.classList.toggle("hidden", p.id !== `pane-${name}`));
  if (name === "window") initSimulator();
  if (name === "verify") initVerify();
  if (name === "builder") renderBuilderOutputs();
  history.replaceState(null, "", `#${name}`);
}
$$(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
$$("[data-tab-link]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); showTab(a.dataset.tabLink); }));

/* ------------------------------------------------------------------ */
/* Overview: live testnet evidence                                     */
/* ------------------------------------------------------------------ */
let currentRun = null;

function stateBadge(state) {
  const map = {
    claimed_by_worker: ["green", "CLAIMED BY WORKER"],
    refunded_to_client: ["amber", "REFUNDED TO CLIENT"],
    claimable: ["cyan", "OPEN · CLAIMABLE"],
    not_funded: ["", "NOT FUNDED"],
    unknown: ["", "UNKNOWN"],
  };
  const [cls, label] = map[state] || ["", String(state || "").toUpperCase()];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function renderRunSelect() {
  const sel = $("#run-select");
  sel.innerHTML = DEMO.runs.map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`).join("");
  sel.onchange = () => selectRun(sel.value);
}

function selectRun(runId) {
  currentRun = DEMO.runs.find((r) => r.id === runId) || DEMO.runs[0];
  if (!currentRun) return;
  $("#live-result").textContent = "";
  renderOverview(currentRun);
}

function renderOverview(run) {
  $("#run-meta").textContent = `generated ${run.generated_at.replace("T", " ").replace("Z", " UTC")} · horizon ${run.horizon.replace("https://", "")}`;
  const t = run.totals;
  $("#summary-cards").innerHTML = `
    <div class="stat"><div class="k">Total locked</div><div class="v cyan">${esc(t.total_xlm)} XLM</div><div class="s">across ${run.milestones.length} milestone${run.milestones.length > 1 ? "s" : ""}</div></div>
    <div class="stat"><div class="k">Claimed by worker</div><div class="v green">${esc(t.claimed_by_worker_xlm)} XLM</div><div class="s">before the deadline</div></div>
    <div class="stat"><div class="k">Refunded to client</div><div class="v amber">${esc(t.refunded_to_client_xlm)} XLM</div><div class="s">after the deadline — no action by worker</div></div>
    <div class="stat"><div class="k">Still open</div><div class="v">${esc(t.open_xlm)} XLM</div><div class="s">claimable on ledger</div></div>
  `;

  const anchor = `
    <div class="row" style="margin-top:10px;gap:8px">
      <span class="small dim">Manifest hash anchored in every funding-tx memo</span>
      <code class="hashline" style="font-size:12px">${esc(run.manifest_hash_hex)}</code>
      <button class="btn small copy-btn" data-copy="${esc(run.manifest_hash_hex)}">Copy</button>
    </div>`;
  const cards = run.milestones.map((m) => {
    const workerPred = `before_absolute_time(${m.deadline})`;
    const clientPred = `not(before_absolute_time(${m.deadline}))`;
    const settled = m.state === "claimed_by_worker" || m.state === "refunded_to_client";
    const settleTx = m.settled_tx || (m.state === "claimed_by_worker" ? m.claim_tx : m.refund_tx);
    const settleLabel = m.state === "claimed_by_worker" ? "Worker claimed" : m.state === "refunded_to_client" ? "Client refunded" : "Settlement";
    return `
    <div class="milestone">
      <div class="m-head">
        <div><span class="m-id">${esc(m.id)}</span> &nbsp;<span class="m-title">${esc(m.title)}</span></div>
        <div class="row" style="gap:8px"><span class="m-amount">${esc(m.amount)} XLM</span>${stateBadge(m.state)}</div>
      </div>
      <div class="kv">
        <div class="k">Deadline (UTC)</div><div class="v mono">${esc(m.deadline)}</div>
        <div class="k">Worker can claim</div><div class="v"><span class="pred worker">${esc(workerPred)}</span> <span class="dim small">— ledger close time &lt; deadline</span></div>
        <div class="k">Client refunds</div><div class="v"><span class="pred client">${esc(clientPred)}</span> <span class="dim small">— ledger close time ≥ deadline</span></div>
        <div class="k">Balance id</div><div class="v mono">${esc(m.balance_id || "—")} <button class="btn small copy-btn" data-copy="${esc(m.balance_id || "")}">Copy</button></div>
        <div class="k">Funding tx</div><div class="v mono">${txLink(m.fund_tx)} <span class="dim">ledger ${esc(m.fund_ledger || "—")}</span></div>
        <div class="k">${esc(settleLabel)}</div><div class="v mono">${settled ? `${txLink(settleTx)} <span class="dim">${esc(m.settled_at || "")}</span>` : "not settled yet"}</div>
      </div>
    </div>`;
  }).join("");
  $("#milestone-list").innerHTML = anchor + cards;

  const icon = { success: "✓", rejected: "✗", verified: "✓", info: "i" };
  $("#step-timeline").innerHTML = run.steps.map((s) => {
    const meta = [];
    if (s.tx) meta.push(`tx ${txLink(s.tx)}`);
    if (s.ledger) meta.push(`ledger ${esc(s.ledger)}`);
    if (s.detail) meta.push(esc(s.detail));
    if (s.outcome === "rejected") meta.push('<span class="badge red" style="margin-left:4px">rejected by consensus</span>');
    if (s.outcome === "verified" && s.verified === false) meta.push('<span class="badge red">not verified</span>');
    return `<li class="step ${esc(s.outcome)}">
      <div class="dot">${icon[s.outcome] || "·"}</div>
      <div><div class="st-title">${esc(s.label)}</div><div class="st-meta">${meta.join(" · ")}</div></div>
    </li>`;
  }).join("");

  $$("[data-copy]").forEach((b) => b.addEventListener("click", () => copyText(b.dataset.copy)));
}

async function b64ToHex(b64) {
  const bin = atob(b64);
  let out = "";
  for (let i = 0; i < bin.length; i++) out += bin.charCodeAt(i).toString(16).padStart(2, "0");
  return out;
}

async function getJSON(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 404) return { status: 404, data: null };
  if (!res.ok) throw new Error(`Horizon HTTP ${res.status}`);
  return { status: res.status, data: await res.json() };
}

async function liveRefresh() {
  const run = currentRun;
  if (!run) return;
  const btn = $("#refresh-live");
  const out = $("#live-result");
  btn.disabled = true;
  out.innerHTML = '<span class="spin"></span> Checking Horizon for the live state of each balance…';
  try {
    const results = [];
    for (const m of run.milestones) {
      if (!m.balance_id) continue;
      const bal = await getJSON(`${run.horizon}/claimable_balances/${m.balance_id}`);
      if (bal.status === 200) {
        results.push({ id: m.id, state: "claimable", note: `amount ${bal.data.amount || m.amount}` });
        continue;
      }
      const txs = await getJSON(`${run.horizon}/claimable_balances/${m.balance_id}/transactions?order=asc&limit=50`);
      const records = ((txs.data && txs.data._embedded && txs.data._embedded.records) || []).filter((r) => r.successful);
      if (records.length >= 2) {
        const last = records[records.length - 1];
        let state = "claimed";
        if (run.accounts.worker && last.source_account === run.accounts.worker) state = "claimed_by_worker";
        else if (run.accounts.client && last.source_account === run.accounts.client) state = "refunded_to_client";
        results.push({ id: m.id, state, note: `tx ${shortHash(last.hash)} · ${String(last.created_at || "").replace("T", " ")}`, source: last.source_account });
      } else {
        results.push({ id: m.id, state: "unknown", note: "no successful claim transaction found" });
      }
    }
    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    const allMatch = results.every((r) => {
      const m = run.milestones.find((x) => x.id === r.id);
      return m && m.state === r.state;
    });
    out.innerHTML = `<span class="badge ${allMatch ? "green" : "amber"}">${allMatch ? "✓ live check matches the recorded post-state" : "live check differs"}</span> ` +
      `<span class="small muted">checked ${stamp} · </span>` +
      results.map((r) => `<span class="small mono">${esc(r.id)}: <strong>${esc(r.state)}</strong>${r.note ? ` <span class="dim">(${esc(r.note)})</span>` : ""}</span>`).join(" · ");
  } catch (err) {
    out.innerHTML = `<span class="badge red">live check failed</span> <span class="small muted">${esc(err.message)} — the recorded evidence above still stands; try again from a normal browser tab.</span>`;
  } finally {
    btn.disabled = false;
  }
}
$("#refresh-live").addEventListener("click", liveRefresh);

/* ------------------------------------------------------------------ */
/* Builder                                                             */
/* ------------------------------------------------------------------ */
const builder = {
  project: "Landing page redesign",
  client: "",
  worker: "",
  milestones: [
    { id: "M1", title: "Wireframes and design tokens", amount: "25", deadline: "2027-01-15T09:00" },
    { id: "M2", title: "Responsive build", amount: "50", deadline: "2027-01-22T09:00" },
  ],
};

function builderRowsHtml() {
  return builder.milestones.map((m, i) => `
    <div class="mrow" data-index="${i}">
      <label class="f">ID<input data-field="id" class="mono" value="${esc(m.id)}" placeholder="M1"></label>
      <label class="f">Title<input data-field="title" value="${esc(m.title)}" placeholder="Wireframes"></label>
      <label class="f">XLM<input data-field="amount" class="mono" value="${esc(m.amount)}" placeholder="25"></label>
      <label class="f">Deadline (UTC)<input data-field="deadline" class="mono" value="${esc(m.deadline)}" placeholder="2027-01-15T09:00"></label>
      <button class="btn small del" data-del="${i}" title="Remove milestone">✕</button>
    </div>`).join("");
}

function renderBuilderRows() {
  $("#b-project").value = builder.project;
  $("#b-client").value = builder.client;
  $("#b-worker").value = builder.worker;
  $("#b-rows").innerHTML = builderRowsHtml();
  renderBuilderOutputs();
}

function renderBuilderOutputs() {
  const res = validateProject(builder);
  const issues = [];
  res.errors.forEach((e) => issues.push(`<div class="issue err">✗ ${esc(e)}</div>`));
  res.warnings.forEach((w) => issues.push(`<div class="issue warn">! ${esc(w)}</div>`));
  if (res.ok && !res.warnings.length) issues.push(`<div class="issue ok">✓ Valid manifest — canonical form and hash are ready.</div>`);
  $("#b-issues").innerHTML = issues.join("");
  $("#b-hash").textContent = res.hashHex || "— (fix the issues on the left)";
  $("#b-canonical").textContent = res.canonical || "—";
  if (!res.ok) {
    $("#b-cli").textContent = "# fix the manifest errors to see CLI commands";
    return;
  }
  const ms = res.project.milestones.map((m) => `  --milestone "${m.id}|${m.title.replace(/"/g, '\\"')}|${m.amount}|${m.deadline}"`).join(" \\\n");
  $("#b-cli").textContent = [
    `stellarhold init --project "${res.project.project.replace(/"/g, '\\"')}" \\`,
    `  --client ${res.project.client} --worker ${res.project.worker} \\`,
    ms + " \\",
    "  --out manifest.json",
    "",
    "# 1) client locks every milestone into a claimable balance (memo = manifest hash)",
    "export STELLARHOLD_SECRET=<CLIENT_SECRET_SEED>",
    "stellarhold fund manifest.json",
    "",
    "# 2) worker claims before the deadline; the same op is the client refund after it",
    "export STELLARHOLD_SECRET=<WORKER_SECRET_SEED>",
    "stellarhold claim --balance-id <BALANCE_ID>",
    "",
    "# 3) anyone can inspect — no keys",
    "stellarhold plan manifest.json",
    "stellarhold verify manifest.json",
    "stellarhold status manifest.json",
  ].join("\n");
}

function bindBuilder() {
  $("#b-project").addEventListener("input", (e) => { builder.project = e.target.value; renderBuilderOutputs(); });
  $("#b-client").addEventListener("input", (e) => { builder.client = e.target.value; renderBuilderOutputs(); });
  $("#b-worker").addEventListener("input", (e) => { builder.worker = e.target.value; renderBuilderOutputs(); });
  $("#b-rows").addEventListener("input", (e) => {
    const row = e.target.closest(".mrow");
    const field = e.target.dataset.field;
    if (!row || !field) return;
    builder.milestones[Number(row.dataset.index)][field] = e.target.value;
    renderBuilderOutputs();
  });
  $("#b-rows").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (!del) return;
    if (builder.milestones.length <= 1) { toast("At least one milestone is required"); return; }
    builder.milestones.splice(Number(del.dataset.del), 1);
    renderBuilderRows();
  });
  $("#b-add").addEventListener("click", () => {
    const n = builder.milestones.length + 1;
    const last = builder.milestones[builder.milestones.length - 1];
    let deadline = "2027-01-22T09:00";
    if (last && !normalizeDeadline(last.deadline).error) {
      const epoch = normalizeDeadline(last.deadline).epoch + 7 * 86400;
      deadline = new Date(epoch * 1000).toISOString().slice(0, 16);
    }
    builder.milestones.push({ id: `M${n}`, title: "New milestone", amount: "10", deadline });
    renderBuilderRows();
  });
  $("#b-copy-hash").addEventListener("click", () => { const h = validateProject(builder).hashHex; if (h) copyText(h, "Manifest hash copied"); });
  $("#b-copy-json").addEventListener("click", () => { const c = validateProject(builder).canonical; if (c) copyText(c, "Canonical JSON copied"); });
  $("#b-copy-cli").addEventListener("click", () => copyText($("#b-cli").textContent, "CLI commands copied"));
  $("#b-download").addEventListener("click", () => {
    const res = validateProject(builder);
    if (!res.ok) { toast("Fix the manifest issues first"); return; }
    const pretty = {
      version: 1,
      project: res.project.project,
      client: res.project.client,
      worker: res.project.worker,
      asset: "native",
      milestones: res.project.milestones.map((m) => ({ id: m.id, title: m.title, amount: m.amount, deadline: m.deadline })),
    };
    const blob = new Blob([JSON.stringify(pretty, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "manifest.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("manifest.json downloaded");
  });
  $("#b-to-window").addEventListener("click", () => { $("#sim-source").value = "builder"; showTab("window"); });
  $("#b-to-verify").addEventListener("click", () => { $("#v-manifest").value = "builder"; updateVerifyManifest(); showTab("verify"); });
}

/* ------------------------------------------------------------------ */
/* Claim window simulator                                              */
/* ------------------------------------------------------------------ */
const sim = { source: "builder", min: 0, max: 0, t: 0, playing: false, raf: null };

function simManifest() {
  if (sim.source === "builder") {
    const res = validateProject(builder);
    if (!res.ok) return null;
    return { ...res.project, hashHex: res.hashHex };
  }
  const run = DEMO.runs.find((r) => r.id === sim.source);
  if (!run) return null;
  return { ...run.manifest, hashHex: run.manifest_hash_hex };
}

function initSimulator() {
  const sel = $("#sim-source");
  const opts = [`<option value="builder">Builder manifest (live)</option>`].concat(
    DEMO.runs.map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`)
  );
  const prev = sel.value || sim.source;
  sel.innerHTML = opts.join("");
  sel.value = prev;
  sim.source = sel.value;
  setupSimRange(true);
}

function setupSimRange(useNow) {
  const mf = simManifest();
  const out = $("#sim-output");
  if (!mf) {
    out.innerHTML = `<div class="issue err">The builder manifest is not valid yet — fix it in the Manifest builder tab or pick a demo run.</div>`;
    $("#sim-summary").textContent = "";
    return;
  }
  const epochs = mf.milestones.map((m) => Math.floor(Date.parse(m.deadline) / 1000));
  sim.min = Math.min(...epochs) - 7200;
  sim.max = Math.max(...epochs) + 7200;
  if (sim.max - sim.min < 3600) sim.max = sim.min + 3600;
  const now = Math.floor(Date.now() / 1000);
  if (useNow || sim.t < sim.min || sim.t > sim.max) {
    sim.t = now >= sim.min && now <= sim.max ? now : Math.floor((sim.min + Math.min(sim.max, Math.max(sim.min, now))) / 2);
    if (now > sim.max) sim.t = sim.min + Math.floor((sim.max - sim.min) * 0.35);
  }
  renderSim();
}

function fmtDuration(sec) {
  const s = Math.abs(Math.round(sec));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${ss}s`;
  return `${ss}s`;
}

function renderSim() {
  const mf = simManifest();
  if (!mf) return;
  const span = sim.max - sim.min;
  const pct = (x) => Math.max(0, Math.min(100, ((x - sim.min) / span) * 100));
  const iso = new Date(sim.t * 1000).toISOString().replace(".000Z", "Z");
  $("#sim-time").value = iso;
  $("#sim-range").value = String(Math.round(((sim.t - sim.min) / span) * 1000));

  const cards = mf.milestones.map((m) => {
    const dl = Math.floor(Date.parse(m.deadline) / 1000);
    const worker = sim.t < dl;
    const left = dl - sim.t;
    const wPct = pct(dl);
    const statusText = worker
      ? `<span class="badge cyan">worker can claim now</span> <span class="small muted">— automatic client refund opens in ${fmtDuration(left)}</span>`
      : `<span class="badge amber">client can refund now</span> <span class="small muted">— worker's window closed ${fmtDuration(left)} ago</span>`;
    return `
    <div class="milestone">
      <div class="m-head">
        <div><span class="m-id">${esc(m.id)}</span> &nbsp;<span class="m-title">${esc(m.title)}</span></div>
        <div class="row" style="gap:8px"><span class="m-amount">${esc(m.amount)} XLM</span><span class="small dim mono">deadline ${esc(m.deadline)}</span></div>
      </div>
      <div class="sim-bar" role="img" aria-label="claim window bar">
        <div class="sim-zone worker" style="left:0;width:${wPct}%">WORKER · before_absolute_time(t)</div>
        <div class="sim-zone client" style="left:${wPct}%;width:${100 - wPct}%">CLIENT · not(before_absolute_time(t))</div>
        <div class="sim-marker" style="left:${pct(sim.t)}%"></div>
      </div>
      <div style="margin-top:8px">${statusText}</div>
    </div>`;
  }).join("");
  $("#sim-output").innerHTML = cards;

  const lines = [`${mf.project}  manifest ${mf.hashHex}`, `as of ${iso}`];
  mf.milestones.forEach((m) => {
    const dl = Math.floor(Date.parse(m.deadline) / 1000);
    const worker = sim.t < dl;
    const left = dl - sim.t;
    const timeText = worker ? `${fmtDuration(left)} left` : `${fmtDuration(left)} ago`;
    lines.push(`  ${m.id.padEnd(4)} ${m.amount.padStart(12)} XLM  due ${m.deadline}  [${timeText}]  claimable by: ${worker ? "worker" : "client"}`);
  });
  $("#sim-summary").textContent = lines.join("\n");
}

function bindSimulator() {
  $("#sim-source").addEventListener("change", (e) => { sim.source = e.target.value; setupSimRange(true); });
  $("#sim-range").addEventListener("input", (e) => {
    sim.t = sim.min + Math.round(((sim.max - sim.min) * Number(e.target.value)) / 1000);
    renderSim();
  });
  $("#sim-minus").addEventListener("click", () => { sim.t = Math.max(sim.min, sim.t - 3600); renderSim(); });
  $("#sim-plus").addEventListener("click", () => { sim.t = Math.min(sim.max, sim.t + 3600); renderSim(); });
  $("#sim-now").addEventListener("click", () => {
    const now = Math.floor(Date.now() / 1000);
    sim.t = Math.max(sim.min, Math.min(sim.max, now));
    renderSim();
  });
  $("#sim-play").addEventListener("click", () => {
    if (sim.playing) { cancelAnimationFrame(sim.raf); sim.playing = false; return; }
    sim.playing = true;
    sim.t = sim.min;
    const start = performance.now();
    const duration = 5200;
    const step = (nowMs) => {
      if (!sim.playing) return;
      const p = Math.min(1, (nowMs - start) / duration);
      sim.t = sim.min + Math.round((sim.max - sim.min) * p);
      renderSim();
      if (p < 1) sim.raf = requestAnimationFrame(step);
      else sim.playing = false;
    };
    sim.raf = requestAnimationFrame(step);
  });
}

/* ------------------------------------------------------------------ */
/* Verify on-chain                                                     */
/* ------------------------------------------------------------------ */
function verifyManifestSource() {
  const sel = $("#v-manifest");
  const val = sel.value;
  if (val === "builder") {
    const res = validateProject(builder);
    return res.ok ? { project: res.project, hashHex: res.hashHex, horizon: "https://horizon-testnet.stellar.org", label: "Builder manifest" } : null;
  }
  const run = DEMO.runs.find((r) => r.id === val);
  if (!run) return null;
  return { project: run.manifest, hashHex: run.manifest_hash_hex, horizon: run.horizon, label: run.label, accounts: run.accounts, run };
}

function initVerify() {
  const sel = $("#v-manifest");
  if (!sel.options.length) {
    sel.innerHTML = DEMO.runs.map((r) => `<option value="${esc(r.id)}">${esc(r.label)} — manifest</option>`).join("") + `<option value="builder">Builder manifest (live)</option>`;
  }
  if (!sel.dataset.bound) {
    sel.addEventListener("change", updateVerifyManifest);
    sel.dataset.bound = "1";
  }
  updateVerifyManifest(true);
}

function updateVerifyManifest(prefill) {
  const src = verifyManifestSource();
  const hashEl = $("#v-hash");
  if (!src) {
    hashEl.textContent = "— (builder manifest is not valid)";
    return;
  }
  hashEl.textContent = src.hashHex;
  if (prefill || !$("#v-tx").value) {
    const ms = src.run ? src.run.milestones[0] : null;
    if (ms) {
      $("#v-tx").value = ms.fund_tx || "";
      $("#v-balance").value = ms.balance_id || "";
    }
  }
  const run = src.run;
  if (run) {
    $("#v-tx").placeholder = run.milestones[0].fund_tx;
  }
  $("#v-anchor-result").innerHTML = "";
  $("#v-balance-result").innerHTML = "";
}

function claimableCount(pred) {
  if (!pred || typeof pred !== "object") return "—";
  if (pred.unconditional) return "unconditional";
  if (pred.abs_before) return `before_absolute_time(${pred.abs_before})`;
  if (pred.rel_before) return `before_relative_time(${pred.rel_before})`;
  if (pred.not) return `not(${claimableCount(pred.not)})`;
  if (pred.and) return `and(${pred.and.map(claimableCount).join(", ")})`;
  if (pred.or) return `or(${pred.or.map(claimableCount).join(", ")})`;
  return JSON.stringify(pred);
}

async function verifyAnchor(tampered) {
  const src = verifyManifestSource();
  const box = $("#v-anchor-result");
  if (!src) { box.innerHTML = `<div class="issue err">Select a valid manifest first.</div>`; return; }
  const tx = $("#v-tx").value.trim();
  if (!/^[0-9a-f]{64}$/i.test(tx)) { box.innerHTML = `<div class="issue err">Enter a 64-hex transaction hash.</div>`; return; }
  box.innerHTML = '<p class="small muted" style="margin-top:12px"><span class="spin"></span> Fetching transaction from Horizon…</p>';
  try {
    const res = await getJSON(`${src.horizon}/transactions/${tx}`);
    if (res.status === 404) {
      box.innerHTML = `<div class="verdict bad"><div class="big">✗ Transaction not found on testnet</div><p class="small muted" style="margin:6px 0 0">${esc(tx)}</p></div>`;
      return;
    }
    const txr = res.data;
    const memoHex = txr.memo_type === "hash" && txr.memo ? await b64ToHex(txr.memo) : null;
    let expected = src.hashHex;
    if (tampered) {
      const altered = JSON.parse(JSON.stringify(src.project));
      altered.milestones[0].amount = (Number(altered.milestones[0].amount.split(".")[0]) + 1).toFixed(7);
      // recompute canonical hash of altered terms
      const norm = validateProject({ project: altered.project, client: altered.client, worker: altered.worker, milestones: altered.milestones.map((m) => ({ ...m })) });
      expected = norm.hashHex || "";
    }
    const ok = Boolean(txr.successful) && memoHex !== null && memoHex === expected;
    const rows = [
      ["on-chain memo type", esc(txr.memo_type)],
      ["on-chain memo (hex)", `<span class="mono">${esc(memoHex || "— (no 32-byte hash memo)")}</span>`],
      [tampered ? "hash of ALTERED terms" : "expected manifest hash", `<span class="mono">${esc(expected)}</span>`],
      ["match", ok ? '<span class="badge green">identical</span>' : '<span class="badge red">different</span>'],
      ["transaction", `${txLink(txr.hash)} · ledger ${esc(txr.ledger)} · successful ${esc(String(txr.successful))}`],
      ["created", esc(txr.created_at)],
    ];
    box.innerHTML = `
      <div class="verdict ${ok ? "ok" : "bad"}">
        <div class="big">${ok ? "✓ VERIFIED — the memo commits to these terms" : tampered ? "✗ NOT VERIFIED — the altered terms do not match the memo" : "✗ NOT VERIFIED — the memo does not match this manifest"}</div>
        <div class="kv" style="grid-template-columns:170px 1fr;margin-top:10px">
          ${rows.map(([k, v]) => `<div class="k">${esc(k)}</div><div class="v">${v}</div>`).join("")}
        </div>
      </div>`;
  } catch (err) {
    box.innerHTML = `<div class="verdict bad"><div class="big">✗ Request failed</div><p class="small muted" style="margin:6px 0 0">${esc(err.message)}</p></div>`;
  }
}

async function inspectBalance() {
  const src = verifyManifestSource() || { horizon: "https://horizon-testnet.stellar.org", accounts: null };
  const id = $("#v-balance").value.trim();
  const box = $("#v-balance-result");
  if (!/^[0-9a-f]{72}$/i.test(id)) { box.innerHTML = `<div class="issue err">Enter a 72-hex claimable balance id.</div>`; return; }
  box.innerHTML = '<p class="small muted" style="margin-top:12px"><span class="spin"></span> Asking Horizon…</p>';
  try {
    const bal = await getJSON(`${src.horizon}/claimable_balances/${id}`);
    const stamp = new Date().toISOString().slice(11, 19) + " UTC";
    if (bal.status === 200) {
      const b = bal.data;
      const claimants = (b.claimants || []).map((c) => `<div class="small mono">${esc(c.destination)} → ${esc(claimableCount(c.predicate))}</div>`).join("");
      box.innerHTML = `<div class="verdict ok"><div class="big">OPEN · claimable on ledger</div>
        <div class="kv" style="grid-template-columns:120px 1fr;margin-top:10px">
          <div class="k">amount</div><div class="v mono">${esc(b.amount)} ${esc(b.asset)}</div>
          <div class="k">claimants</div><div class="v">${claimants}</div>
          <div class="k">ledger</div><div class="v mono">${esc(b.last_modified_ledger)}</div>
          <div class="k">checked</div><div class="v small muted">${stamp}</div>
        </div></div>`;
      return;
    }
    const txs = await getJSON(`${src.horizon}/claimable_balances/${id}/transactions?order=asc&limit=50`);
    const records = ((txs.data && txs.data._embedded && txs.data._embedded.records) || []).filter((r) => r.successful);
    if (!records.length) {
      box.innerHTML = `<div class="verdict bad"><div class="big">✗ Not found</div><p class="small muted" style="margin:6px 0 0">No claimable balance or transaction history for this id on testnet.</p></div>`;
      return;
    }
    const last = records[records.length - 1];
    const accounts = src.accounts || {};
    let state = "claimed";
    if (accounts.worker && last.source_account === accounts.worker) state = "claimed_by_worker";
    else if (accounts.client && last.source_account === accounts.client) state = "refunded_to_client";
    const list = records.map((r, i) => {
      const role = accounts.client && r.source_account === accounts.client ? "client" : accounts.worker && r.source_account === accounts.worker ? "worker" : "other";
      return `<div class="small mono">${i === 0 ? "fund" : "settle"} · ${txLink(r.hash)} · source ${esc(shortHash(r.source_account, 8, 6))} (${role}) · ${esc(String(r.created_at || "").replace("T", " "))}</div>`;
    }).join("");
    box.innerHTML = `<div class="verdict ${state === "claimed" ? "" : "ok"}" style="${state === "claimed" ? "border-color:var(--line)" : ""}">
      <div class="big" style="color:${state === "claimed_by_worker" ? "var(--green)" : state === "refunded_to_client" ? "var(--amber)" : "var(--ink)"}">SETTLED · ${esc(state)}</div>
      <div class="kv" style="grid-template-columns:120px 1fr;margin-top:10px">
        <div class="k">history</div><div class="v">${list}</div>
        <div class="k">checked</div><div class="v small muted">${stamp} — a spent balance is no longer in /claimable_balances; its history is read from /claimable_balances/{id}/transactions</div>
      </div></div>`;
  } catch (err) {
    box.innerHTML = `<div class="verdict bad"><div class="big">✗ Request failed</div><p class="small muted" style="margin:6px 0 0">${esc(err.message)}</p></div>`;
  }
}

function bindVerify() {
  $("#v-verify").addEventListener("click", () => verifyAnchor(false));
  $("#v-tamper").addEventListener("click", () => verifyAnchor(true));
  $("#v-inspect").addEventListener("click", inspectBalance);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */
function boot() {
  if (DEMO.runs.length) {
    renderRunSelect();
    const first = DEMO.runs[0];
    builder.client = first.accounts.client || "";
    builder.worker = first.accounts.worker || "";
    selectRun(first.id);
  }
  renderBuilderRows();
  bindBuilder();
  bindSimulator();
  bindVerify();
  const hash = (location.hash || "").replace("#", "");
  showTab(["overview", "builder", "window", "verify"].includes(hash) ? hash : "overview");
}
document.addEventListener("DOMContentLoaded", boot);
