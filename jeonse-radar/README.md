# Jeonse Radar

**Read a Korean housing lease like a scammer would — before you wire the deposit.**

Jeonse Radar is a pre-signing audit for Korean housing leases (전세·월세). You upload photos of the
contract (주택 임대차 계약서) and the registry extract (등기부등본). An open vision-language model reads
every page, the numbers are checked deterministically in Python, the applicable rules are grounded with a
live web search, and a second model challenges every flag before the report is shown.

Built for the **Nebius AI Builder Hackathon** (2026-12-18 → 2027-03-11).

| | |
|---|---|
| Vision + reasoning | **NVIDIA Nemotron 3.5 Super VL** (`nvidia/Nemotron-3.5-Super-VL`) on **Nebius Token Factory** (runtime inference, direct API) |
| Second reviewer | **DeepSeek V4.1 Flash** (`deepseek-ai/DeepSeek-V4.1-Flash-1017`) on Nebius Token Factory |
| Live grounding | **Tavily Search API** at runtime (falls back to a labelled offline snapshot without a key) |
| App | Python 3.10+ · Flask · vanilla JS (no build step) |

---

## Demo — a real run (2:41)

▶ **Demo video (YouTube):** https://youtu.be/01WdX0nPGs0

A real end-to-end run on the bundled **SYNTHETIC** sample deal (3 page images → 12 live Tavily
references → report): **20.5 s** of inference, **21,733 tokens** (17,369 in / 4,364 out).

- verdict **HIGH** — *Do not sign: the lessor is not the registered owner, and the deposit is exposed to senior claims that exceed the property value.*
- **8 flags** — 5 red, 1 amber (added by the second reviewer), 2 info (downgraded by the second reviewer)
- deposit ₩250,000,000 · mortgage ₩240,000,000 + seizure ₩35,000,000 = senior claims ₩275,000,000
  (138.2% of the ₩380,000,000 price) → equity ₩105,000,000 → **deposit gap ₩145,000,000**

| Verdict | Flags |
|---|---|
| ![verdict](docs/screenshots/02-verdict.png) | ![flags](docs/screenshots/03-flags.png) |

More: [landing](docs/screenshots/01-landing.png) · [deposit maths](docs/screenshots/04-deposit.png) · [checklist](docs/screenshots/05-checklist.png)

The same report is checked in as `fixtures/sample_report.json` and replayed with
`JEONSE_MOCK=1 python app.py` (no API calls).

---

## The problem

In Korea a *jeonse* tenant hands the landlord 50–70% of the home's value as a lump-sum deposit. The deposit is
only as safe as the property behind it. When a landlord has stacked mortgages and seizures on the home, or is
not even the registered owner, the deposit can be unrecoverable — the "jeonse fraud" (전세사기) crisis that has
hit young renters across the country. Traps are rarely in the headline numbers; they hide in the registry's
을구 (mortgages, seizures) and in the 특약사항 (special clauses) that quietly delay the deposit's return or
waive the tenant's protections.

A first-time renter reads a 2-page contract and a registry extract full of legal jargon, alone, in a
café, with a broker waiting for a signature. Jeonse Radar is the second pair of eyes for that moment.

## What it does

1. **Reads every page** — upload 1–6 photos/screenshots of the contract and the registry extract.
   `nvidia/Nemotron-3.5-Super-VL` on Nebius Token Factory extracts the parties, the property, deposit,
   rent, term, payment schedule, every 특약사항 clause (verbatim, with page numbers) and the registry's
   owner (갑구) and encumbrances (을구) as structured JSON.
2. **Does the math in code** — a deterministic Python check compares the lessor's name with the registered
   owner and computes senior claims (채권최고액 + 가압류), the equity left after senior claims, and the
   **deposit gap** against the market price you enter.
3. **Grounds the rules live** — Tavily searches for the current rules that apply to what was found
   (대항력·확정일자, HUG deposit-return guarantee, senior claims, owner mismatch) so every legal statement in
   the report carries a reference link.
4. **Writes the risk report** — Nemotron 3.5 Super VL turns the facts + the deterministic numbers + the
   reference excerpts into a bilingual (EN/KO) report: a verdict, red/amber flags with the exact clause
   quoted, "why it matters", "what to ask before signing", a deposit-safety breakdown and a pre-signing
   checklist.
5. **Challenges itself** — DeepSeek V4.1 Flash (also on Token Factory) reviews every flag: keep, downgrade
   or reject (with a reason), and is invited to add anything the first pass missed. Rejected flags move to
   an appendix; downgrades lower the severity; new findings are marked "found by second reviewer".
6. **Exports** — print/PDF, Markdown and the full raw JSON (including model, latency and token usage).

## Quick start

```bash
git clone <this-repo>
cd jeonse-radar
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env      # then edit .env and add NEBIUS_API_KEY (and optionally TAVILY_API_KEY)
python app.py             # → http://localhost:5000
```

Open http://localhost:5000, press **Load the synthetic sample deal**, then **Run the audit**.
The bundled sample is a fictional 2-page lease + registry extract with a SYNTHETIC SPECIMEN watermark; it
contains a lessor/owner mismatch, a ₩240,000,000 mortgage, a ₩35,000,000 seizure and several one-sided
special clauses. A market price of ₩380,000,000 is prefilled.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `NEBIUS_API_KEY` | yes | Nebius Token Factory API key. Every model call goes directly to `https://api.tokenfactory.nebius.com/v1`. Put it in `.env` (git-ignored) — never in code or a repo. |
| `TAVILY_API_KEY` | optional | Enables live Tavily web search for rule grounding. Without it the app uses a small offline reference snapshot, clearly labelled in the report. |
| `NEBIUS_BASE_URL` | optional | Override the Token Factory base URL (default `https://api.tokenfactory.nebius.com/v1`). |
| `JEONSE_MOCK` | optional | `1` replays `fixtures/sample_report.json` without calling any API (for UI development). |

## How the pipeline works

```
          ┌─────────────── photos of contract + registry (local Flask app) ───────────────┐
          ▼                                                                                │
  [1] READ        nvidia/Nemotron-3.5-Super-VL  (Token Factory, image input, JSON schema)
                   → parties · property · deposit/rent/term · payments · 특약사항 quotes
                   → registry: owner, mortgages(채권최고액), seizures
          ▼
  [2] CHECKS      Python, deterministic — no model does arithmetic:
                   owner match · senior claims · equity after senior claims · deposit gap
          ▼
  [3] GROUND      Tavily Search API (runtime) → top references per query, cited as R1..Rn
          ▼
  [4] ANALYZE     nvidia/Nemotron-3.5-Super-VL (text reasoning, JSON schema)
                   → verdict · flags[severity, quote, page, why, ask, reference_id] · checklist
          ▼
  [5] CHALLENGE   deepseek-ai/DeepSeek-V4.1-Flash-1017 (Token Factory)
                   → keep / downgrade / reject each flag + additional_flags
          ▼
        report (JSON → UI, Print/PDF, Markdown)  +  per-call latency & token usage in meta.calls
```

Design decisions that matter:

- **Numbers never come from the LLM.** `radar/checks.py` computes the arithmetic and the report quotes those
  figures verbatim. The model is told not to recompute them.
- **Every flag is anchored** to a verbatim Korean quote plus a page number from the extraction; legal claims
  can only cite excerpts that were actually returned by the search (`reference_id`).
- **Two models, two vendors, one platform.** Nemotron 3.5 Super VL (NVIDIA) is the core reader/reasoner;
  DeepSeek V4.1 Flash is a cheap adversarial reviewer. Both are called directly on Token Factory.
- **Structured output everywhere.** All model steps request a JSON schema (with a `json_object` retry if a
  server rejects a schema) so the UI and exports are deterministic.

## Project layout

```
app.py                     Flask app: static UI + POST /api/audit (Server-Sent Events progress stream)
radar/
  nebius_client.py         OpenAI-compatible Token Factory client (retries, usage/latency records)
  prompts.py               models, JSON schemas, system prompts
  pipeline.py              read → checks → ground → analyze → challenge → report
  checks.py                deterministic owner / senior-claims / deposit-gap maths + second-opinion merge
  sources.py               Tavily search at runtime + offline reference snapshot fallback
static/
  index.html, style.css, app.js   single-page UI (EN/KO, streaming steps, print/export)
  sample/                  synthetic SPECIMEN contract ×2 + registry extract (made by scripts/make_samples.py)
scripts/
  make_samples.py          regenerates the synthetic specimen pages (Pillow + Noto CJK KR)
  smoke_live.py            one-call pipeline run from the CLI (writes a report JSON; prints no secrets)
tests/
  test_checks.py           unit tests for the deterministic parts (no network)
docs/
  ARCHITECTURE.md          longer notes on the pipeline, prompts, failure handling
fixtures/
  sample_report.json       the report from the 2026-12-22 live run (20.5 s, 21,733 tokens), replayed by JEONSE_MOCK=1
```

## Tests

```bash
python3 -m unittest discover -s tests -v     # 9 offline tests, no API key needed
python3 scripts/smoke_live.py --out report.json
```

`scripts/smoke_live.py` runs the full pipeline against the bundled synthetic sample with your `.env` keys
and writes the JSON report (plus a Markdown version) to disk. It never prints the API key.

## Privacy & safety

- The app runs on your machine; uploaded pages are sent to the Nebius Token Factory API for inference and
  are not stored by Jeonse Radar. No analytics, no database.
- API keys live only in `.env` (git-ignored) and are read from the environment by the server; the browser
  never sees them.
- The bundled sample documents are synthetic (fictional names, amounts, property) and watermarked
  **SYNTHETIC SPECIMEN**.
- Jeonse Radar is an information tool, **not legal advice**. Always verify the registry extract on the day
  you pay the balance and consult a professional or HUG for guarantee eligibility.

## License

MIT — see [LICENSE](LICENSE).
