# Architecture

StellarHold is a small library + CLI that turns a plain JSON project manifest
into Stellar **Claimable Balances** with time predicates, and later claims or
refunds them. It has no server, no smart contract and no custodian key: the
only thing that holds value is the Stellar ledger itself.

```
manifest.json ──sha256──▶ 32-byte memo (anchored on every funding tx)
      │
      ├─ milestone M1 ──▶ CreateClaimableBalance (25 XLM)
      │                     ├─ claimant: worker  predicate: before_absolute_time(deadline)
      │                     └─ claimant: client  predicate: not(before_absolute_time(deadline))
      ├─ milestone M2 ──▶ CreateClaimableBalance (10 XLM)  … same rule, own deadline
      └─ …
```

## Modules

| file | role |
|---|---|
| `src/stellarhold/manifest.py` | Manifest model (`Project`, `Milestone`), validation (Ed25519 public keys, unique ids, positive amounts with ≤7 decimals, timezone-aware ISO-8601 deadlines), normalisation, deterministic `sha256` manifest hash. |
| `src/stellarhold/escrow.py` | Pure transaction builders (`build_create_balance_tx`, `build_claim_tx`), predicate construction (`deadline_predicates`), submission helpers, result-XDR balance-id extraction, on-chain state classification (`describe_balance`). |
| `src/stellarhold/cli.py` | `init` / `hash` / `fund` / `claim` / `status` commands. Secrets are read from an environment variable or file at runtime and never written to disk. |
| `scripts/run_testnet_demo.py` | One-command live testnet rehearsal of every branch (fund → early-refund rejected → claim → deadline passes → late-claim rejected → refund). Writes public evidence only. |
| `tests/` | 20 offline unit tests (manifest validation/hash determinism, predicate XDR, transaction round-trip through XDR). |

## Why time predicates and not a smart contract?

CAP-23 claimable balances already implement exactly the state machine an
escrow needs, inside the Stellar protocol:

* `BEFORE_ABSOLUTE_TIME(t)` is evaluated by validators against the ledger
  close time. It is true while `close_time < t`.
* `NOT(BEFORE_ABSOLUTE_TIME(t))` is its exact complement
  (`close_time >= t`).

Both predicates use the same `t`, so the two claimants partition time with no
gap and no overlap. A claimable balance can only be claimed once, by a
claimant whose predicate holds at that ledger. That gives us:

1. **Deadline release** — the worker can take the money any time before `t`.
2. **Automatic refund** — from `t` onwards the client can take it back.
3. **No liveness assumption** — nobody has to call an expiry function; if the
   client never claims, the money still sits under a predicate the client
   alone can satisfy.

A Soroban contract would cost more (WASM upload, contract storage rent,
auth entries) for the same guarantee, and would add a contract invocation
surface to audit. StellarHold deliberately stays on the native path.
The trade-off is documented under *Limitations*: predicates are time-based
only, so release is "worker can claim before the deadline", not "client must
approve first".

## Manifest hash anchoring

`Project.canonical_bytes()` is JSON with sorted keys and no whitespace over
the normalised manifest (amounts as `25.0000000`, deadlines as UTC `...Z`).
Its SHA-256 is written into the `memo` (type `hash`) of every funding
transaction. Anyone with the manifest can recompute the hash and compare it
with the on-chain memo of the funding transaction — proving the terms were
known when the money was locked, without putting names or details on-chain.

## On-chain state classification

`describe_balance()` calls Horizon:

* `GET /claimable_balances/{id}` → open balance, with claimants and predicates.
* `GET /claimable_balances/{id}/transactions` (when 404) → the funding tx is
  the first successful one; a second successful tx is the claim, and its
  `source_account` tells whether the worker claimed or the client refunded.
