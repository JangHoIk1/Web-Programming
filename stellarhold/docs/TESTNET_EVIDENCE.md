# Stellar testnet evidence (live runs)

Two complete live runs of the same `scripts/run_testnet_demo.py` on **Stellar
testnet**, each with fresh throw-away keys. No key is ever written to disk or
the repo; everything below is public (public keys, balance ids, transaction
hashes, ledger numbers, rejection codes) and can be re-read from Horizon.

| Run | When (UTC) | Manifest | Script output |
|---|---|---|---|
| **#2** (current) | 2026-12-21 12:13–12:14 | [`examples/demo_project_v2.json`](../examples/demo_project_v2.json) | [`examples/testnet_demo_evidence_v2.json`](../examples/testnet_demo_evidence_v2.json) |
| #1 | 2026-12-20 11:34–11:35 | [`examples/demo_project.json`](../examples/demo_project.json) | [`examples/testnet_demo_evidence.json`](../examples/testnet_demo_evidence.json) |

The static web app (`web/`) replays both runs in its **Live testnet demo** tab
and can re-read the live ledger state from Horizon (`Refresh live from Horizon`).

---

## Run #2 — 2026-12-21 (stranger + anchor verification included)

* Manifest hash (anchored as the `hash` memo of **both** funding transactions):
  `d74a3e3f16c0355bd9cdc1c11cef82b0283b9ed44a234fabd2096ecd3bf46b3a`
* Manifest: project `StellarHold Testnet Demo v2 — Landing Page Redesign`
  * M1 — 25 XLM — deadline `2026-12-21T12:28:43Z`
  * M2 — 10 XLM — deadline `2026-12-21T12:14:28Z` (short, to exercise the refund branch)
* Accounts (Friendbot-funded):
  * Client (funder): `GBLECLSDVMOFXYOJ47RVQLECW7LAZAXQTH2FMQDDL3S224MYB4EJT2JH`
  * Worker (contractor): `GA7ABOOLHX6S2I3KVNCKU5XOTZOVQ4H6WHKIGCYE3B6QODMTWZMO7EYQ`
  * Stranger (neither claimant): `GDMPOLSLJA5FLGAPC7DKKIGKV4R3A56Q45RK5UMFQMKMFRUBCOPMCE75`

| Step | What happened | Result | Proof |
|---|---|---|---|
| 1 | Friendbot funds client, worker, stranger | success | tx `1bff6d2f…141e` · `90e3bd4b…8ce8` · `4c23d842…8822` |
| 2 | Fund **M1** — 25 XLM, deadline 12:28:43 UTC | success | tx [`4129d1a4…c5ce45`](https://stellar.expert/explorer/testnet/tx/4129d1a405f844b66064fcf61f89bb48d65f18ffb2c56b4bbd77bbc282c5ce45), ledger 6366314, balance `00000000851cbf98…4f1a5d73` |
| 3 | Fund **M2** — 10 XLM, deadline 12:14:28 UTC | success | tx [`f162e4ae…7d50c48`](https://stellar.expert/explorer/testnet/tx/f162e4aec5c9b797fa3b4bdb3a2082779f23863f9c383aec84b1a64ef7d50c48), ledger 6366315, balance `000000008a01fbae…7e2e6ab7` |
| 4 | **`stellarhold verify`** — memo of both funding txs vs manifest hash | **verified** (identical) | `examples/testnet_demo_evidence_v2.json → steps.anchor_verification` |
| 5 | **Stranger tries to claim M1** (not a claimant) | **rejected** `tx_failed / op_cannot_claim` | Horizon result codes recorded |
| 6 | **Client tries to refund M1 before the deadline** | **rejected** `tx_failed / op_cannot_claim` | predicate `not(before(12:28:43Z))` not satisfied |
| 7 | **Worker claims M1 before the deadline** | success | tx [`4f74174f…18fbb2`](https://stellar.expert/explorer/testnet/tx/4f74174f810b725fe4ba0a0be28e8c2c51d06646a33dc111692932169218fbb2), ledger 6366318 |
| 8 | Ledger close time passes M2 deadline | ledger 6366323 closed 12:14:31 UTC ≥ 12:14:28 UTC | — |
| 9 | **Worker tries to claim M2 after the deadline** | **rejected** `tx_failed / op_cannot_claim` | predicate `before(12:14:28Z)` expired |
| 10 | **Client refunds M2 after the deadline** | success | tx [`c9a79ca5…de9de9`](https://stellar.expert/explorer/testnet/tx/c9a79ca5e23232717847896ac8192f26f72edce700243e96117c49fa49de9de9), ledger 6366325 |
| 11 | Post-state (`stellarhold status`) | M1 `claimed_by_worker`, M2 `refunded_to_client`, totals 35 XLM (open 0 · claimed 25 · refunded 10) | `status_rows` / `totals` in the evidence file |

Claimants recorded by Horizon while M1 was open (step 2):

```
worker  GA7ABOOLHX6S2I3KVNCKU5XOTZOVQ4H6WHKIGCYE3B6QODMTWZMO7EYQ  →  before_absolute_time(2026-12-21T12:28:43Z)
client  GBLECLSDVMOFXYOJ47RVQLECW7LAZAXQTH2FMQDDL3S224MYB4EJT2JH  →  not(before_absolute_time(2026-12-21T12:28:43Z))
```

Verify it yourself (no keys, all public):

```bash
# funding memo is the manifest hash (base64 → hex)
curl -s https://horizon-testnet.stellar.org/transactions/4129d1a405f844b66064fcf61f89bb48d65f18ffb2c56b4bbd77bbc282c5ce45 \
  | jq '{memo_type, memo, ledger, successful}'

# CLI (offline hashing, online verification / status)
pip install -e ".[dev]"
stellarhold hash   examples/demo_project_v2.json     # → d74a3e3f…3bf46b3a
stellarhold verify examples/demo_project_v2.json     # → ALL VERIFIED
stellarhold status examples/demo_project_v2.json --verbose
```

---

## Run #1 — 2026-12-20 (original run, all time branches)

* Manifest hash: `ca553df112524cbdf1b3a267e099a96d553c28c8398257689178c7b3dafc1640`
* Client: `GD5Z3A65Z6AVY46CFKPNETEZZOYLRPR7X3GPVNALAUVVPBZS7HAFMRWK`
* Worker: `GB4N4AN54WIAYKMEDMN7XCNNRGF2DEZUUBUWQYK6CHG6PZU6LWEUNQDP`

| Step | What happened | Result | Proof |
|---|---|---|---|
| 1 | Friendbot funds client & worker | success | tx `913c0c73…a71c7` · `f77c3df6…6a7b5` |
| 2 | Fund **M1** — 25 XLM, deadline 2026-12-20 11:49:32 UTC | success | tx [`7397d0f5…5476`](https://stellar.expert/explorer/testnet/tx/7397d0f5a5beff2b41537677ef6cab542290ace9a3e9bb686b7b22ac6d1a5476), ledger 6348564, balance `00000000b5933d43…c3d687c3` |
| 3 | Fund **M2** — 10 XLM, deadline 2026-12-20 11:35:17 UTC | success | tx [`349c2c39…ad5c`](https://stellar.expert/explorer/testnet/tx/349c2c39d360b8810b42a7d92f10d1fb0f23a446df442ea59e0182f5044bad5c), ledger 6348565, balance `00000000397d1186…5e6693c5` |
| 4 | **Client tries to refund M1 before the deadline** | **rejected** `tx_failed / op_cannot_claim` | predicate `not(before(11:49:32Z))` not satisfied |
| 5 | **Worker claims M1 before the deadline** | success | tx [`7fabec5d…a3ac`](https://stellar.expert/explorer/testnet/tx/7fabec5d0145b95f9ad1209a7c23b43fa4e1645c526957a5fa34607bbcf7a3ac), ledger 6348567 |
| 6 | Ledger close time passes M2 deadline | ledger 6348573 closed 11:35:21 UTC ≥ 11:35:17 UTC | — |
| 7 | **Worker tries to claim M2 after the deadline** | **rejected** `tx_failed / op_cannot_claim` | predicate `before(11:35:17Z)` expired |
| 8 | **Client refunds M2 after the deadline** | success | tx [`71c8d570…ac95`](https://stellar.expert/explorer/testnet/tx/71c8d570e5e705567955a16cf4eb3328e2ade55830d1dc93cc46558a35feac95), ledger 6348575 |
| 9 | Post-state (`stellarhold status`) | M1 `claimed_by_worker`, M2 `refunded_to_client` | — |

---

## Why the rejections are real evidence

Stellar applies the claimant predicates at ledger close time inside consensus.
A transaction that tries to claim with a predicate that is false at that ledger
is included and **fails** (`tx_failed`, operation result `op_cannot_claim`): it
costs only the tiny base fee and changes no balance. The three rejection
classes shown above — not a claimant, wrong time before `t`, wrong time after
`t` — are the complete set of ways the escrow rule can be violated, and each
was executed against the real testnet.

## Notes

* Both runs fund from Friendbot and use throw-away keys generated in memory by
  `scripts/run_testnet_demo.py`; the script only writes public receipts
  (`*.state.json`) and the evidence JSON.
* `docs/screenshots/` shows the web app replaying Run #2 and the live Horizon
  verification (`Refresh live from Horizon`, `Fetch & verify memo`,
  `Inspect on Horizon`).
