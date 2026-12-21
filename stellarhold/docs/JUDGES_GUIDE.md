# Judges' guide — Stellar Hacks: Full Orbit

StellarHold is scored on four questions (Working product 30 · Innovation 25 ·
Market fit 25 · Code quality 20). Everything a judge can check in a few minutes
is linked below. Nothing here is mocked: the testnet runs are real, the web app
calls Horizon directly, and the README states what is not built.

## Links

| What | Where |
|---|---|
| Source, README, docs | https://github.com/JangHoIk1/Web-Programming/tree/main/stellarhold |
| Live web demo (GitHub Pages) | https://janghoik1.github.io/JangHoIk1/stellarhold/ |
| Demo video (2 min 44 s, 1080p, narrated) | [`docs/demo.mp4`](demo.mp4) · also in the repo |
| Testnet evidence (2 runs, 13 txs/rejections) | [`docs/TESTNET_EVIDENCE.md`](TESTNET_EVIDENCE.md) · [`examples/testnet_demo_evidence_v2.json`](../examples/testnet_demo_evidence_v2.json) |

## 1 · Working product — 30 points

*Does it build, run and do what the README says?*

- **One command reproduces the proof live** (≈ 90 s, testnet):
  ```bash
  cd stellarhold && pip install -e ".[dev]" && pytest -q
  python scripts/run_testnet_demo.py     # funds 2 milestones, exercises every branch
  ```
- **Committed, verifiable evidence** — Run #2 (2026-12-21) and Run #1
  (2026-12-20), each with transaction hashes on stellar.expert:
  * fund M1 `4129d1a4…c5ce45` (ledger 6366314) · fund M2 `f162e4ae…7d50c48` (6366315)
  * stranger claim **rejected** `op_cannot_claim` · early client refund **rejected** · late worker claim **rejected**
  * worker claim `4f74174f…18fbb2` (6366318) · client refund `c9a79ca5…de9de9` (6366325)
  * M2 deadline `12:14:28Z` → ledger 6366323 closed `12:14:31Z`
- **No keys needed to check the result**:
  ```bash
  stellarhold verify examples/demo_project_v2.json   # ALL VERIFIED
  stellarhold status examples/demo_project_v2.json   # claimed_by_worker / refunded_to_client + totals
  stellarhold plan   examples/demo_project_v2.json   # who can claim right now (offline)
  ```
- **Web demo**: `Live testnet demo` tab → `Refresh live from Horizon` re-reads
  the spent balances' history from Horizon; `Verify on-chain` fetches the
  funding transaction and compares its memo with the manifest hash.
- **Tests**: `pytest -q` → **41 passed** (offline; manifest, predicates, XDR
  round-trip, planner, anchor check, retry policy, CLI).

## 2 · Innovation — 25 points

*Is this new for Stellar, or a real twist on a known idea?*

- Uses CAP-23 claimable balance **time predicates as an escrow state machine**
  — `before_absolute_time(t)` (worker) and its exact complement
  `not(before_absolute_time(t))` (client) share one timestamp, so Stellar
  consensus — not a contract, custodian or cron — enforces both branches.
- **Manifest hash anchor**: SHA-256 over a normalised manifest (sorted keys,
  7-decimal strokes, UTC deadlines) goes into the funding transaction's `hash`
  memo, committing the terms on-chain without publishing names or
  deliverables. Spelling variations (`25` / `25.0` / `18:00+09:00`) hash
  identically; any term change changes the hash (tested).
- **Automatic refund needs no liveness**: from `t` on the client alone can
  satisfy the refund predicate; nobody has to call anything.
- Full post-state classification from public Horizon only (`stellarhold status`)
  and a static, zero-dependency web app (diagram: [`docs/architecture.svg`](architecture.svg)).

## 3 · Market fit — 25 points

*Who is it for, and would they actually use it?*

- **Who**: freelancers and small studios taking milestone work from new
  clients (design, development, writing, video) and clients who do not want to
  prepay a stranger.
- **Failure mode it removes**: "will I get paid if I deliver, and will I get
  my money back if the milestone is never claimed?" The worker gets until the
  deadline to collect; after that the client's refund requires no cooperation
  from the worker.
- **Ceremony is tiny**: one JSON manifest per project, one claimable balance
  per milestone, one `claim` operation for either side; a buyer/seller pays
  only the Stellar base fee and the claimable-balance reserve.
- **Cost comparison**: a trusted escrow adds fees and a counterparty; a
  Soroban contract adds WASM deployment, storage rent and an audit surface for
  the same guarantee. StellarHold stays on the native path on purpose.
- **Honest scope**: time-based release only (no "client must approve first"
  branch — that needs a multisig/Soroban design), native XLM only in v1.

## 4 · Code quality — 20 points

*Would another developer trust it and build on it?*

- **Structure**: `manifest.py` (model, validation, canonical hash) ·
  `planner.py` (pure offline schedule logic) · `escrow.py` (pure tx builders,
  submission, anchor verification, state classification) · `cli.py`.
- **Typed, small dependencies**: Python 3.10+, only `stellar-sdk` at runtime;
  `pytest` for tests. Secrets are read from `$STELLARHOLD_SECRET` / stdin and
  never written to disk; evidence files contain public data only.
- **Tests**: 41 offline tests (unit + CLI smoke), including boundary conditions
  (`t−1` worker / `t` client), memo verification failure modes, retry policy
  (retry transient errors, never retry `op_cannot_claim`).
- **Web app**: vanilla JS, no build step, no CDN; the JS SHA-256 and canonical
  JSON reproduce Python's manifest hash byte-for-byte.
- **Docs**: README, [`ARCHITECTURE.md`](ARCHITECTURE.md),
  [`TESTNET_EVIDENCE.md`](TESTNET_EVIDENCE.md), screenshots, narrated video.

## Honest limitations (stated up front)

- Predicates are time-based: release is "worker can claim before the
  deadline", not "client must approve first".
- v1 escrows native XLM only.
- The client needs a small XLM reserve for the claimable-balance base reserve
  and fees (one entry per milestone).
- A rejected claim (wrong claimant / wrong time) still costs the tiny network
  fee and is not recorded as a ledger transaction (Horizon returns the result
  codes; the evidence JSON keeps them).
- The web app talks to Stellar testnet Horizon only; mainnet support in the CLI
  is a `--network public` flag, not exercised in the recorded runs.
