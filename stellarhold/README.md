# StellarHold

**Deadline-auto-refund milestone escrow on Stellar — built entirely on the
protocol's native Claimable Balances (CAP-23). No smart contract, no custodian,
no expiry cron.**

> 스텔라 네이티브 Claimable Balance의 시간 술어로 만든 마일스톤 에스크로입니다.
> 마감 전에는 작업자가 수령하고, 마감이 지나면 의뢰인이 자동으로 되돌려 받습니다.
> 스마트 컨트랙트·보관자·만료 크론 없이 합의 자체가 규칙을 강제합니다.

[**Live web demo**](https://janghoik1.github.io/JangHoIk1/stellarhold/) · [**Demo video (2:44)**](docs/demo.mp4) · [Judges' guide](docs/JUDGES_GUIDE.md) · [Architecture](docs/ARCHITECTURE.md) · [Testnet evidence](docs/TESTNET_EVIDENCE.md)

**Stellar Hacks: Full Orbit** submission · MIT License · Python 3.10+

![StellarHold web app — live Stellar testnet evidence](docs/screenshots/01-overview.png)

---

## What it does

A client and a worker agree on a project split into milestones. Each milestone
has an **amount** and a **deadline**. `stellarhold fund` locks each milestone
into its own Stellar claimable balance with two claimants:

| Claimant | Predicate | Meaning |
|---|---|---|
| Worker | `before_absolute_time(deadline)` | Can collect any time **before** the deadline |
| Client (funder) | `not(before_absolute_time(deadline))` | Can reclaim **from** the deadline onwards — the automatic refund |

The two predicates use the same timestamp, so they partition time exactly:
no gap, no overlap, and Stellar consensus rejects the wrong claimant with
`op_cannot_claim` (proven live below). A SHA-256 hash of the normalised
manifest is written into the `hash` memo of every funding transaction, so the
exact terms are committed on-chain without putting names or deliverables on
the ledger.

**Who it is for:** freelancers and small studios who take milestone work from
new clients (design, development, writing, video) and want a no-custody
"paid-if-delivered-by-the-deadline" guarantee — and clients who want their
money back automatically if a milestone is never claimed.

---

## Try it (live web demo — no install, no keys)

**[janghoik1.github.io/JangHoIk1/stellarhold](https://janghoik1.github.io/JangHoIk1/stellarhold/)** — a static app (vanilla JS, no build step, no CDN) with four tabs:

| Tab | What it does | Screenshot |
|---|---|---|
| **Live testnet demo** | Replays both real Stellar testnet runs (tx links, rejections, totals) and **Refresh live from Horizon** re-reads the current ledger state from Horizon | [01](docs/screenshots/01-overview.png) · [02](docs/screenshots/02-milestones-timeline.png) |
| **Manifest builder** | Type the terms → canonical JSON + SHA-256 (same bytes Python hashes) → download `manifest.json` / copy CLI commands | [03](docs/screenshots/03-manifest-builder.png) |
| **Claim window** | Move the ledger clock: who can claim each milestone at that instant (worker before `t`, client from `t` on) | [04](docs/screenshots/04-claim-window.png) |
| **Verify on-chain** | Fetch a funding tx from Horizon, decode its memo, compare with the manifest hash; inspect any balance id to see who claimed/refunded it | [05](docs/screenshots/05-verify-anchor.png) · [06](docs/screenshots/06-verify-balance.png) |

The same page runs from disk (`web/index.html`) with no server.

---

## Live testnet evidence (two runs)

Full record: [`docs/TESTNET_EVIDENCE.md`](docs/TESTNET_EVIDENCE.md) ·
machine-readable: [`examples/testnet_demo_evidence_v2.json`](examples/testnet_demo_evidence_v2.json) (Run #2, 2026-12-21)
and [`examples/testnet_demo_evidence.json`](examples/testnet_demo_evidence.json) (Run #1, 2026-12-20).

### Run #2 — 2026-12-21 (current)

Manifest hash (memo of both funding txs): `d74a3e3f16c0355bd9cdc1c11cef82b0283b9ed44a234fabd2096ecd3bf46b3a`

| Step | Result | Transaction |
|---|---|---|
| Fund M1 — 25 XLM, deadline 12:28:43 UTC | success | [`4129d1a4…c5ce45`](https://stellar.expert/explorer/testnet/tx/4129d1a405f844b66064fcf61f89bb48d65f18ffb2c56b4bbd77bbc282c5ce45) (ledger 6366314) |
| Fund M2 — 10 XLM, deadline 12:14:28 UTC | success | [`f162e4ae…7d50c48`](https://stellar.expert/explorer/testnet/tx/f162e4aec5c9b797fa3b4bdb3a2082779f23863f9c383aec84b1a64ef7d50c48) (ledger 6366315) |
| `stellarhold verify` — memo vs manifest hash | **verified** | both identical to `d74a3e3f…3bf46b3a` |
| Stranger tries to claim M1 | **rejected** `tx_failed / op_cannot_claim` | — |
| Client refunds M1 **before** its deadline | **rejected** `tx_failed / op_cannot_claim` | — |
| Worker claims M1 before its deadline | success | [`4f74174f…18fbb2`](https://stellar.expert/explorer/testnet/tx/4f74174f810b725fe4ba0a0be28e8c2c51d06646a33dc111692932169218fbb2) (ledger 6366318) |
| Ledger close time passes the M2 deadline | ledger 6366323 closed 12:14:31 UTC ≥ 12:14:28 UTC | — |
| Worker claims M2 **after** its deadline | **rejected** `tx_failed / op_cannot_claim` | — |
| Client refunds M2 after its deadline | success | [`c9a79ca5…de9de9`](https://stellar.expert/explorer/testnet/tx/c9a79ca5e23232717847896ac8192f26f72edce700243e96117c49fa49de9de9) (ledger 6366325) |
| Post-state (`stellarhold status`) | M1 `claimed_by_worker`, M2 `refunded_to_client` · total 35 XLM | `examples/demo_project_v2.json.state.json` |

### Run #1 — 2026-12-20 (original)

Manifest hash `ca553df1…fc1640`: fund M1 [`7397d0f5…5476`](https://stellar.expert/explorer/testnet/tx/7397d0f5a5beff2b41537677ef6cab542290ace9a3e9bb686b7b22ac6d1a5476) · fund M2 [`349c2c39…ad5c`](https://stellar.expert/explorer/testnet/tx/349c2c39d360b8810b42a7d92f10d1fb0f23a446df442ea59e0182f5044bad5c) · early refund rejected · claim M1 [`7fabec5d…a3ac`](https://stellar.expert/explorer/testnet/tx/7fabec5d0145b95f9ad1209a7c23b43fa4e1645c526957a5fa34607bbcf7a3ac) · late claim rejected · refund M2 [`71c8d570…ac95`](https://stellar.expert/explorer/testnet/tx/71c8d570e5e705567955a16cf4eb3328e2ade55830d1dc93cc46558a35feac95).

---

## What is new in v2 (2026-12-21)

* **Static web app** (`web/`) — live evidence + live Horizon refresh, manifest
  builder with in-browser canonical hashing, claim-window simulator, on-chain
  verifier & balance inspector. Hosted on GitHub Pages.
* **`stellarhold plan`** + `stellarhold/planner.py` — offline schedule: who can
  claim each milestone right now, time until the refund window opens/closed,
  totals; `plan --now` is deterministic for demos/tests.
* **`stellarhold verify`** + `escrow.verify_manifest_anchor` — prove each
  funding tx memo equals SHA-256(manifest); `status --verbose` prints the
  human-readable claimant predicates and portfolio totals.
* **Robust submission** — `escrow._submit` retries transient Horizon failures
  (3 attempts, linear backoff) and never retries a deterministic rejection.
* **Tests 20 → 41** — planner windows/totals, memo anchor failure modes, retry
  policy, CLI `plan`/`verify`; all offline.
* **Second live testnet run** (Run #2) adding the stranger-claim branch and
  anchor verification; evidence + state committed.
* **Docs & media** — rewritten README, `docs/JUDGES_GUIDE.md`,
  `docs/ARCHITECTURE.md` + `docs/architecture.svg`, 6 screenshots, and a
  2:44 narrated 1080p demo video (`docs/demo.mp4`).

---

## How to run

```bash
git clone https://github.com/JangHoIk1/Web-Programming && cd Web-Programming/stellarhold
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"

pytest -q                              # 41 offline unit tests (no network)
python scripts/run_testnet_demo.py     # live testnet rehearsal (~90 s, writes examples/testnet_demo_evidence_v2.json)
stellarhold verify examples/demo_project_v2.json   # ALL VERIFIED (reads Horizon, no keys)
stellarhold status examples/demo_project_v2.json --verbose
stellarhold plan   examples/demo_project_v2.json   # offline
```

Environment variables: only `STELLARHOLD_SECRET` (client or worker secret
seed, `S…`) when you actually fund or claim; nothing else. Never pass a seed
on the command line. The web app needs no environment.

### CLI quickstart

```bash
# 1) create a manifest (milestones as ID|TITLE|AMOUNT|DEADLINE)
stellarhold init --project "Landing page redesign" \
  --client  <CLIENT_PUBLIC_KEY> --worker <WORKER_PUBLIC_KEY> \
  --milestone "M1|Wireframes|25|2026-12-25T09:00:00Z" \
  --milestone "M2|Responsive build|50|2026-12-28T09:00:00Z" \
  --out manifest.json

# 2) see the schedule offline: who can claim now, when the refund opens
stellarhold plan manifest.json

# 3) client locks every milestone into a claimable balance (secret from env or --secret-file)
export STELLARHOLD_SECRET=<CLIENT_SECRET_SEED>
stellarhold fund manifest.json          # all milestones (or --milestone M1)

# 4) worker claims before the deadline (same command is the client's refund after it)
export STELLARHOLD_SECRET=<WORKER_SECRET_SEED>
stellarhold claim --balance-id <BALANCE_ID>

# 5) anyone can verify and inspect the on-chain state, no keys needed
stellarhold verify manifest.json        # funding-tx memo == manifest hash
stellarhold status manifest.json        # or --json / --verbose
stellarhold hash manifest.json          # manifest hash = funding-tx memo
```

| Command | Network? | What it does |
|---|---|---|
| `init` | no | validate terms, write normalised `manifest.json`, print hash |
| `hash` | no | print the deterministic manifest hash |
| `plan` | no | per milestone: window, who can claim now, time left, totals (`--now`, `--json`, `--verbose`) |
| `fund` | Horizon (signs with client key) | one `CreateClaimableBalance` per milestone, memo = manifest hash |
| `claim` | Horizon (signs with worker/client key) | worker claim before deadline, client refund after it |
| `verify` | Horizon (read-only) | check every funding tx memo equals the manifest hash |
| `status` | Horizon (read-only) | classify each milestone: `claimable`, `claimed_by_worker`, `refunded_to_client`, `not_funded` + totals |

Global flags: `--network testnet|public` (default `testnet`), `--horizon URL`.
Secret seeds are only ever read from `$STELLARHOLD_SECRET` (or stdin prompt /
`--secret-file`) and are never written to disk. The live demo writes a
`*.state.json` next to the manifest holding **public receipts only** (tx hash,
balance id, ledger).

---

## Manifest format

```json
{
  "version": 1,
  "project": "Landing page redesign",
  "client": "G…",
  "worker": "G…",
  "asset": "native",
  "milestones": [
    {"id": "M1", "title": "Wireframes", "amount": "25.0000000", "deadline": "2026-12-25T09:00:00Z"},
    {"id": "M2", "title": "Responsive build", "amount": "50.0000000", "deadline": "2026-12-28T09:00:00Z"}
  ]
}
```

Validation: valid Ed25519 public keys, client ≠ worker, unique milestone ids,
amount > 0 with at most 7 decimals (stroops), timezone-aware ISO-8601
deadlines, native XLM only in v1. The manifest hash is taken over a normalised
form (sorted keys, no whitespace, `25.0000000`, UTC `…Z`), so
`25` / `25.0` / `18:00+09:00` spellings all hash identically while any change
to terms changes the hash.

---

## How it is built

```
src/stellarhold/manifest.py   model, validation, canonical hash
src/stellarhold/planner.py    offline: claim windows, who-can-claim, predicate text, totals
src/stellarhold/escrow.py     predicates, tx builders, submit (+retry), anchor verify, state classification
src/stellarhold/cli.py        init / hash / plan / fund / claim / verify / status
scripts/run_testnet_demo.py   live end-to-end rehearsal + evidence writer
scripts/build_web_data.py     evidence JSON → web/demo-data.js
scripts/capture_web.py        screenshot capture (Playwright)
web/                          static app (index.html, app.js, styles.css, demo-data.js)
tests/                        41 offline tests
docs/                         ARCHITECTURE.md (+ architecture.svg), TESTNET_EVIDENCE.md,
                              JUDGES_GUIDE.md, screenshots/, demo.mp4
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and
[`docs/architecture.svg`](docs/architecture.svg) for the full design (why
native predicates instead of a Soroban contract, how the memo anchor and state
classification work, web app data flow, failure handling).

---

## Judging rubric — where to look

Full one-page guide: [`docs/JUDGES_GUIDE.md`](docs/JUDGES_GUIDE.md).

* **Working product (30)** — every branch ran on Stellar testnet in two runs,
  with tx hashes and Horizon-verified post-state (`docs/TESTNET_EVIDENCE.md`);
  `status`/`verify` reproduce it from a clean clone without keys; the web app
  refreshes live from Horizon.
* **Innovation (25)** — CAP-23 predicates as the escrow state machine
  (`before` vs `not(before)` partition) and the normalised manifest hash
  anchored in the funding memo, so terms are provable without publishing
  details; automatic refund needs no liveness.
* **Market fit (25)** — targets milestone-based freelance work, where the
  failure mode is "will I be paid if I deliver / will I get it back if not":
  the worker gets until the deadline to collect; after that the client's
  refund needs no cooperation from the worker; fee is just the Stellar base
  fee + claimable-balance reserve.
* **Code quality (20)** — typed modules, pure builders testable offline, 39
  unit tests, one runtime dependency (`stellar-sdk`), clear docs, zero
  dependency static front end, secrets never stored.

## Limitations (honest scope)

* Predicates are **time-based**. StellarHold supports "worker may claim until
  deadline, then client refunds"; it does not implement "client must approve
  first" (that would need a multisig escort account or a Soroban contract).
* v1 escrows native XLM only.
* The client needs a small XLM reserve for the claimable balance base reserve
  and fees; a claimable balance is one entry per milestone.
* A rejected claim (wrong claimant / wrong time) still costs a tiny network
  fee and is not recorded as a ledger transaction (Horizon returns the result
  codes; the evidence JSON keeps them).
* The web app targets Stellar testnet Horizon; mainnet is a CLI flag
  (`--network public`), not exercised in the recorded runs.

## License

MIT © 2026 Hoik Jang
