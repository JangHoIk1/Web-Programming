# StellarHold

**Deadline-auto-refund milestone escrow on Stellar — built entirely on the
protocol's native Claimable Balances (CAP-23). No smart contract, no custodian,
no expiry cron.**

> 스텔라 네이티브 Claimable Balance의 시간 술어로 만든 마일스톤 에스크로입니다.
> 마감 전에는 작업자가 수령하고, 마감이 지나면 의뢰인이 자동으로 되돌려 받습니다.
> 스마트 컨트랙트·보관자·만료 크론 없이 합의 자체가 규칙을 강제합니다.

**Stellar Hacks: Full Orbit** submission · MIT License · Python 3.10+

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
`op_cannot_claim` (proven live below).

A SHA-256 hash of the normalised manifest is written into the `hash` memo of
every funding transaction, so the exact terms are committed on-chain without
putting names or deliverables on the ledger.

**Who it is for:** freelancers and small studios who take milestone work from
new clients (design, development, writing, video) and want a no-custody
"paid-if-delivered-by-the-deadline" guarantee — and clients who want their
money back automatically if a milestone is never claimed.

## Live testnet run (2026-12-20, all branches exercised)

Full record: [`docs/TESTNET_EVIDENCE.md`](docs/TESTNET_EVIDENCE.md) ·
machine-readable: [`examples/testnet_demo_evidence.json`](examples/testnet_demo_evidence.json)

| Step | Result | Transaction |
|---|---|---|
| Fund M1 — 25 XLM, deadline 11:49:32 UTC (memo = manifest hash) | success | [`7397d0f5…5476`](https://stellar.expert/explorer/testnet/tx/7397d0f5a5beff2b41537677ef6cab542290ace9a3e9bb686b7b22ac6d1a5476) |
| Fund M2 — 10 XLM, deadline 11:35:17 UTC | success | [`349c2c39…ad5c`](https://stellar.expert/explorer/testnet/tx/349c2c39d360b8810b42a7d92f10d1fb0f23a446df442ea59e0182f5044bad5c) |
| Client refunds M1 **before** its deadline | **rejected** `op_cannot_claim` | — |
| Worker claims M1 before its deadline | success | [`7fabec5d…a3ac`](https://stellar.expert/explorer/testnet/tx/7fabec5d0145b95f9ad1209a7c23b43fa4e1645c526957a5fa34607bbcf7a3ac) |
| Worker claims M2 **after** its deadline | **rejected** `op_cannot_claim` | — |
| Client refunds M2 after its deadline | success | [`71c8d570…ac95`](https://stellar.expert/explorer/testnet/tx/71c8d570e5e705567955a16cf4eb3328e2ade55830d1dc93cc46558a35feac95) |

Manifest hash anchored in both funding memos:
`ca553df112524cbdf1b3a267e099a96d553c28c8398257689178c7b3dafc1640`

## How to run

```bash
git clone https://github.com/JangHoIk1/Web-Programming && cd Web-Programming/stellarhold
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"

pytest -q                              # 20 offline unit tests
python scripts/run_testnet_demo.py     # live testnet rehearsal (~90 s, writes examples/testnet_demo_evidence.json)
```

### CLI quickstart

```bash
# 1) create a manifest (milestones as ID|TITLE|AMOUNT|DEADLINE)
stellarhold init --project "Landing page redesign" \
  --client  <CLIENT_PUBLIC_KEY> --worker <WORKER_PUBLIC_KEY> \
  --milestone "M1|Wireframes|25|2026-12-25T09:00:00Z" \
  --milestone "M2|Responsive build|50|2026-12-28T09:00:00Z" \
  --out manifest.json

# 2) client locks every milestone into a claimable balance (secret from env or --secret-file)
export STELLARHOLD_SECRET=<CLIENT_SECRET_SEED>
stellarhold fund manifest.json          # all milestones (or --milestone M1)

# 3) worker claims before the deadline (same command is the client's refund after it)
export STELLARHOLD_SECRET=<WORKER_SECRET_SEED>
stellarhold claim --balance-id <BALANCE_ID>

# 4) anyone can inspect the on-chain state, no keys needed
stellarhold status manifest.json        # or --json
stellarhold hash manifest.json          # manifest hash = funding-tx memo
```

Global flags: `--network testnet|public` (default `testnet`), `--horizon URL`.
Secret seeds are only ever read from `$STELLARHOLD_SECRET` (or stdin prompt /
`--secret-file`) and are never written to disk. The live demo writes a
`*.state.json` next to the manifest holding **public receipts only** (tx hash,
balance id, ledger).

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

## How it is built

```
src/stellarhold/manifest.py   model, validation, canonical hash
src/stellarhold/escrow.py     predicates, tx builders, submit, state classification
src/stellarhold/cli.py        init / hash / fund / claim / status
scripts/run_testnet_demo.py   live end-to-end rehearsal + evidence writer
tests/                        20 offline tests (manifest, predicates, XDR round-trip)
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the design rationale
(why native predicates instead of a Soroban contract, how the memo anchor and
state classification work).

## Judging rubric — where to look

* **Working product (30)** — every branch ran on Stellar testnet with tx hashes
  and Horizon-verified post-state (`docs/TESTNET_EVIDENCE.md`); `status`
  reproduces it from a clean clone without keys.
* **Innovation (25)** — uses CAP-23 predicates as the escrow state machine
  (`before` vs `not(before)` partition) and anchors the normalised manifest
  hash in the funding memo, so terms are provable without publishing details.
* **Market fit (25)** — targets milestone-based freelance work, where the
  failure mode is "client/deadline confusion": the worker gets until the
  deadline to collect; after that the client's refund needs no cooperation
  from the worker.
* **Code quality (20)** — typed modules, pure builders testable offline, 20
  unit tests, small dependency (only `stellar-sdk`), clear docs.

## Limitations (honest scope)

* Predicates are **time-based**. StellarHold supports "worker may claim until
  deadline, then client refunds"; it does not implement "client must approve
  first" (that would need a multisig escort account or a Soroban contract).
* v1 escrows native XLM only.
* The client needs a small XLM reserve for the claimable balance base reserve
  and fees; a claimable balance is one entry per milestone.
* A rejected claim (wrong time window) still costs a tiny network fee and is
  not recorded as a ledger transaction.

## License

MIT © 2026 Hoik Jang
