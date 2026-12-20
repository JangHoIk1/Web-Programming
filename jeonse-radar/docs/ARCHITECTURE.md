# Architecture notes

## Flow

`POST /api/audit` (multipart: `pages[]`, `market_price`, `language`) returns a
`text/event-stream` of progress events, then one `report` event:

```json
{"type":"step","id":"read","status":"start","detail":"3 page(s) → nvidia/Nemotron-3.5-Super-VL"}
{"type":"step","id":"read","status":"done","detail":"deposit ₩250,000,000 · 7 special clause(s) · registry extract read"}
...
{"type":"report","report": { ... }}
```

The Flask handler starts the pipeline in a worker thread that pushes events into a `queue.Queue`;
the response generator drains the queue and writes SSE frames. The browser reads the stream with
`fetch` + `ReadableStream` and paints each step as it completes.

## Models and calls

All model calls go through `radar/nebius_client.py` → `POST {NEBIUS_BASE_URL}/chat/completions`
default `https://api.tokenfactory.nebius.com/v1/chat/completions` with `Authorization: Bearer $NEBIUS_API_KEY`.

| step | model | input | output |
|---|---|---|---|
| `read` | `nvidia/Nemotron-3.5-Super-VL` | system prompt + `PAGE n` labels + page images as data URLs | JSON: pages, lessor, lessee, property, terms, payments, special_clauses, other_clauses, registry, notes |
| `analyze` | `nvidia/Nemotron-3.5-Super-VL` | JSON payload: extracted facts + deterministic checks + Tavily reference excerpts + language | JSON: verdict, flags[], deposit_safety, checklist[], limitations[] |
| `challenge` | `deepseek-ai/DeepSeek-V4.1-Flash-1017` | extracted facts + first-pass flags + deterministic checks | JSON: reviews[] (keep/downgrade/reject + reason), additional_flags[], summary |

Each step requests `response_format` = `json_schema` (named schema). If the server answers 4xx to a
schema, the client retries once with `{"type":"json_object"}`. Transient 429/5xx and network errors
are retried once. The client records model, seconds, prompt/completion tokens and ok/error for every
call; the report exposes them under `meta.calls`.

## Deterministic checks (`radar/checks.py`)

- `owner_check` — normalised comparison between the lessor's name on the contract and the registered
  owner (갑구) on the registry extract: `match` / `mismatch` / `unknown`.
- `deposit_safety` — `senior = Σ 채권최고액 (근저당) + Σ 가압류 등`;
  `equity_after_senior = market − senior`; `deposit_gap = max(0, deposit − equity_after_senior)`;
  `total_claims_to_price = (senior + deposit) / market`; `over_leveraged = senior + deposit > market`.
  Levels: `uncovered` (senior ≥ market), `shortfall` (equity < deposit), `tight` (equity < 1.2 ×
  deposit), `buffered`, `unknown` (no market price).
- `payment_sum_check` — the schedule adds up to the deposit.

The report prompt includes these numbers and instructs the model not to recompute them; the UI
shows the same numbers straight from `checks.deposit_safety`.

## Grounding (`radar/sources.py`)

`build_queries(facts)` always asks about 대항력·확정일자, HUG deposit return guarantee, and jeonse-fraud
prevention; it adds a query about senior claims when the registry has mortgages/seizures, and about
owner mismatch when both names exist. `tavily_search` calls `https://api.tavily.com/search`
(`search_depth: basic`, `max_results: 3`) for up to 4 queries and numbers the results `R1..Rn`
(title, url, 600-char excerpt, `source: "tavily"`).

Without `TAVILY_API_KEY` the pipeline uses `OFFLINE_REFERENCES` (4 conservative, source-linked
snippets labelled `source: "offline"`); the report and UI show which source was used.

## Second opinion merge (`checks.apply_second_opinion`)

- `reject` → flag removed from the main list and shown under "Rejected by the second reviewer"
- `downgrade` → red → amber, amber → info
- `keep` → unchanged (reason shown on the card)
- `additional_flags` → appended with the next `F<n>` id and marked "found by second reviewer"

If the second-opinion call fails, the audit still completes: the first-pass flags are kept and
`meta.second_opinion_error` records why.

## UI

Single page, no framework. English and Korean toggle (`data-i18n` labels; report prose comes back in
the language selected when the audit ran). Buttons: print/save PDF (`window.print` + print stylesheet),
download Markdown, download raw JSON. The synthetic sample loader fetches `static/sample/*.png` into
`File` objects and sets the market price field to ₩380,000,000.

## Threat model / privacy

- Pages are written to a temp dir for the request and sent to Token Factory as base64 data URLs.
- No persistence, no analytics, no database.
- `NEBIUS_API_KEY` / `TAVILY_API_KEY` are read from environment (`.env`, git-ignored) server-side only.
- `.env`, `.env.*`, `__pycache__`, `.venv` are git-ignored; `.env.example` documents the variables.
