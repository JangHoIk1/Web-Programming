# Architecture

StellarHold is a small library + CLI + static web app that turns a plain JSON
project manifest into Stellar **Claimable Balances** with time predicates, and
later claims or refunds them. It has no server, no smart contract and no
custodian key: the only thing that holds value is the Stellar ledger itself.

![StellarHold architecture](architecture.svg)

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
| `src/stellarhold/manifest.py` | Manifest model (`Project`, `Milestone`), validation (Ed25519 public keys, client ≠ worker, unique ids, positive amounts with ≤7 decimals, timezone-aware ISO-8601 deadlines), normalisation, deterministic `sha256` manifest hash. |
| `src/stellarhold/planner.py` | **new in v2** — pure, offline schedule logic: `claim_window_state` / `who_can_claim` (worker while `now < deadline`, then client), predicate text (`before_absolute_time(t)` / `not(...)`), per-milestone `plan_project` (next action, time left), Horizon predicate rendering (`render_predicate`), claimant roles and `summarise_status` totals. |
| `src/stellarhold/escrow.py` | Pure transaction builders (`build_create_balance_tx`, `build_claim_tx`), predicate construction (`deadline_predicates`), submission with transient-error retry (`_submit`), result-XDR balance-id extraction, on-chain state classification (`describe_balance`), and `anchor_check` / `verify_manifest_anchor` (funding-tx memo == SHA-256(manifest)). |
| `src/stellarhold/cli.py` | `init` / `hash` / `plan` / `fund` / `claim` / `verify` / `status` commands. Secrets are read from an environment variable or file at runtime and never written to disk. |
| `scripts/run_testnet_demo.py` | One-command live testnet rehearsal of every branch (fund → anchor verify → stranger rejected → early refund rejected → claim → deadline passes → late claim rejected → refund → post-state + totals). Writes public evidence only. |
| `scripts/build_web_data.py` | Compiles the evidence JSONs into `web/demo-data.js` (view model for the static app). |
| `scripts/capture_web.py` | Re-captures `docs/screenshots/*.png` from the static app with headless Chromium. |
| `web/` | **new in v2** — static app (no build step, no runtime deps, no CDN): live testnet demo + live Horizon refresh, manifest builder with in-browser canonical JSON & SHA-256, claim-window simulator, on-chain verifier / balance inspector. |
| `tests/` | 41 offline unit tests (manifest validation/hash determinism, predicate XDR, transaction XDR round-trip, planner windows/totals, anchor check, retry policy, CLI `plan` / `verify` / `hash`). |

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

`stellarhold verify manifest.json` (and the web app's **Verify on-chain**
tab) do exactly that: fetch `/transactions/{hash}`, base64-decode the memo,
compare with `manifest_hash_hex()`. The web app's canonicalisation is the same
bytes as Python's (`asset, client, milestones[amount, deadline, id, title],
project, version, worker`) — checked against the committed evidence hash
`d74a3e3f…6bf46b3a` / `ca553df1…fc1640`.

## On-chain state classification

`describe_balance()` calls Horizon:

* `GET /claimable_balances/{id}` → open balance, with claimants and predicates
  (plus `claimants_pretty`: role + `before_absolute_time(...)` text from
  `planner.describe_claimants`).
* `GET /claimable_balances/{id}/transactions` (when 404) → the funding tx is
  the first successful one; a second successful tx is the claim, and its
  `source_account` tells whether the worker claimed or the client refunded.

`stellarhold status` aggregates these per milestone and, via
`planner.summarise_status`, prints totals (open / claimed / refunded /
not funded). `stellarhold plan` does not touch the network at all — it only
compares deadlines with a clock (`--now` for reproducible demos).

## Web app data flow

```
examples/testnet_demo_evidence*.json ──scripts/build_web_data.py──▶ web/demo-data.js
web/index.html + app.js + styles.css   (vanilla JS, opened from disk or GitHub Pages)
        │
        ├─ Live testnet demo   : replays demo-data.js; "Refresh live from Horizon"
        │                        re-reads /claimable_balances/{id}[/transactions]
        ├─ Manifest builder    : mirrors manifest.py validation/normalisation,
        │                        SHA-256 in JS (pure, works on file://), CLI commands
        ├─ Claim window        : slider over ledger time → worker vs client per milestone
        └─ Verify on-chain     : /transactions/{hash} memo anchor + balance inspector
```

Horizon is called directly from the browser (`horizon-testnet.stellar.org`,
CORS `*`); no key, cookie or server is involved.

## Failure handling

* `escrow._submit` retries only transient transport failures
  (`ConnectionError`, timeouts — up to 3 attempts with linear backoff) and
  never retries a deterministic rejection such as `op_cannot_claim`.
* The CLI exits non-zero with a plain message when a secret does not match the
  manifest client, when there is nothing to verify, or when verification fails.

## Tests

`pytest -q` → **41 passed** (no network):

* `tests/test_manifest.py` — validation, normalisation, hash determinism.
* `tests/test_escrow.py` — predicate XDR complementarity, tx round-trip via XDR.
* `tests/test_planner.py` — window boundary (`t-1` worker / `t` client),
  plan totals, predicate rendering, claimant roles, status buckets.
* `tests/test_verify.py` — memo anchor checks (match / mismatch / no memo /
  failed tx), Horizon missing tx, retry classification, retry-then-succeed,
  no-retry-on-rejection, CLI `plan --json --now`, CLI `verify` against a
  fake Horizon server, CLI smoke on committed examples.
* `tests/test_web.py` — `web/demo-data.js` is current with the evidence JSONs,
  the committed manifest hash matches Python's, assets exist without CDN scripts.
