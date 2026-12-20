#!/usr/bin/env python3
"""End-to-end live demo on Stellar testnet.

Runs the full StellarHold lifecycle with fresh throw-away keys and writes a
public evidence file (public keys, balance ids, transaction hashes and result
codes only — never secret seeds):

  1. friendbot funds a fresh client and worker account
  2. two milestones are locked into claimable balances (manifest hash in memo)
  3. worker claims M1 before its deadline                      -> success
  4. client tries to refund M1 before its deadline             -> rejected
  5. deadline of M2 passes
  6. worker tries to claim M2 after its deadline               -> rejected
  7. client refunds M2 after its deadline                      -> success

Usage:  python scripts/run_testnet_demo.py
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from stellar_sdk import Keypair  # noqa: E402
from stellar_sdk.exceptions import NotFoundError  # noqa: E402

from stellarhold import escrow  # noqa: E402
from stellarhold.manifest import (  # noqa: E402
    Milestone,
    Project,
    format_deadline,
    save_manifest,
)


def friendbot(public_key: str) -> dict:
    url = f"{escrow.FRIENDBOT_URL}/?addr={public_key}"
    req = urllib.request.Request(
        url, headers={"User-Agent": "stellarhold-demo/0.1 (+https://github.com/JangHoIk1)"}
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_for_ledger_close_after(server, epoch: int, timeout: float = 120.0) -> dict:
    """Poll Horizon until the latest ledger's close time is >= epoch."""
    deadline = time.time() + timeout
    latest = None
    while time.time() < deadline:
        page = server.ledgers().order(desc=True).limit(1).call()
        records = page.get("_embedded", {}).get("records", [])
        if records:
            latest = records[0]
            closed_at = datetime.fromisoformat(latest["closed_at"].replace("Z", "+00:00"))
            if int(closed_at.timestamp()) >= epoch:
                return latest
        time.sleep(2)
    raise TimeoutError(f"ledger close time did not pass epoch {epoch} within {timeout}s")


def fetch_tx(server, tx_hash: str) -> dict:
    try:
        record = server.transactions().transaction(tx_hash).call()
        memo_hex = None
        if record.get("memo_type") == "hash" and record.get("memo"):
            import base64

            memo_hex = base64.b64decode(record["memo"]).hex()
        return {
            "hash": record.get("hash"),
            "successful": record.get("successful"),
            "ledger": record.get("ledger"),
            "memo_type": record.get("memo_type"),
            "memo": record.get("memo"),
            "memo_hex": memo_hex,
            "created_at": record.get("created_at"),
            "source_account": record.get("source_account"),
        }
    except NotFoundError:
        return {"hash": tx_hash, "found": False}


def main() -> int:
    network = "testnet"
    server = escrow.make_server(network)
    evidence: dict = {
        "generated_at": format_deadline(datetime.now(timezone.utc)),
        "network": network,
        "horizon": escrow.HORIZON_URLS[network],
        "steps": {},
    }

    client = Keypair.random()
    worker = Keypair.random()
    evidence["accounts"] = {
        "client": client.public_key,
        "worker": worker.public_key,
        "explorer": {
            "client": escrow.explorer_account(network, client.public_key),
            "worker": escrow.explorer_account(network, worker.public_key),
        },
    }
    print("client", client.public_key)
    print("worker", worker.public_key)

    # 1. friendbot
    fb_client = friendbot(client.public_key)
    fb_worker = friendbot(worker.public_key)
    evidence["steps"]["friendbot"] = {
        "client_tx": fb_client.get("hash"),
        "worker_tx": fb_worker.get("hash"),
        "explorer": [
            escrow.explorer_tx(network, fb_client.get("hash", "")),
            escrow.explorer_tx(network, fb_worker.get("hash", "")),
        ],
    }
    print("friendbot ok")

    # 2. manifest
    now = datetime.now(timezone.utc).replace(microsecond=0)
    m1_deadline = now + timedelta(seconds=900)
    m2_deadline = now + timedelta(seconds=45)
    project = Project(
        project="StellarHold Testnet Demo — Landing Page Redesign",
        client=client.public_key,
        worker=worker.public_key,
        milestones=[
            Milestone(
                id="M1",
                title="Wireframes and design tokens",
                amount="25",
                deadline=format_deadline(m1_deadline),
            ),
            Milestone(
                id="M2",
                title="Responsive build (short deadline to demo refund)",
                amount="10",
                deadline=format_deadline(m2_deadline),
            ),
        ],
    )
    manifest_path = str(ROOT / "examples" / "demo_project.json")
    save_manifest(project, manifest_path)
    evidence["manifest"] = project.to_dict()
    evidence["manifest_hash_hex"] = project.manifest_hash_hex()
    print("manifest hash", project.manifest_hash_hex())

    # 3. fund both milestones (fresh state file)
    state_file = Path(escrow.state_path_for(manifest_path))
    if state_file.exists():
        state_file.unlink()
    funded = escrow.fund_project(
        server=server,
        manifest_path=manifest_path,
        project=project,
        client_keypair=client,
        network=network,
    )
    evidence["steps"]["fund"] = funded
    print("funded", {k: v.get("balance_id") for k, v in funded.items()})
    for mid, receipt in funded.items():
        tx_info = fetch_tx(server, receipt["tx_hash"])
        assert tx_info.get("memo_type") == "hash", tx_info
        assert tx_info.get("memo_hex") == project.manifest_hash_hex(), tx_info

    m1_balance = funded["M1"]["balance_id"]
    m2_balance = funded["M2"]["balance_id"]

    # live Horizon snapshot while both balances are still open
    evidence["steps"]["live_balance_M1_after_funding"] = escrow.describe_balance(server, m1_balance)
    evidence["steps"]["live_balance_M2_after_funding"] = escrow.describe_balance(server, m2_balance)

    # 4. client tries to refund M1 BEFORE the deadline -> must be rejected by the predicate
    early_refund = escrow.submit_claim_expecting_failure(server, client, m1_balance, network=network)
    evidence["steps"]["refund_m1_before_deadline_must_fail"] = early_refund
    print("early refund attempt:", early_refund.get("rejected"), early_refund.get("result_codes"))

    # 5. worker claims M1 before its deadline -> succeeds
    claim_m1 = escrow.claim_balance(server, worker, m1_balance, network=network)
    evidence["steps"]["claim_m1_by_worker"] = claim_m1
    print("claim M1 ok", claim_m1["tx_hash"])

    # 6. wait until M2's deadline has passed (checked against ledger close time)
    latest = wait_for_ledger_close_after(server, int(m2_deadline.timestamp()))
    evidence["steps"]["m2_deadline_passed_ledger"] = {
        "ledger": latest.get("sequence"),
        "closed_at": latest.get("closed_at"),
        "deadline": format_deadline(m2_deadline),
    }
    print("M2 deadline passed at ledger", latest.get("sequence"), latest.get("closed_at"))

    # 7. worker tries to claim M2 after its deadline -> must be rejected
    late_claim = escrow.submit_claim_expecting_failure(server, worker, m2_balance, network=network)
    evidence["steps"]["claim_m2_after_deadline_must_fail"] = late_claim
    print("late worker claim attempt:", late_claim.get("rejected"), late_claim.get("result_codes"))

    # 8. client refunds M2 after its deadline
    refund_m2 = escrow.claim_balance(server, client, m2_balance, network=network)
    evidence["steps"]["refund_m2_by_client"] = refund_m2
    print("refund M2 ok", refund_m2["tx_hash"])

    # 9. post-state: both balances should be gone from the live claimable balance set
    evidence["post_state"] = {
        "M1": escrow.describe_balance(server, m1_balance, client.public_key, worker.public_key),
        "M2": escrow.describe_balance(server, m2_balance, client.public_key, worker.public_key),
    }
    # historical transactions fetched back from Horizon (public verification data)
    evidence["transactions"] = {
        "fund_M1": fetch_tx(server, funded["M1"]["tx_hash"]),
        "fund_M2": fetch_tx(server, funded["M2"]["tx_hash"]),
        "claim_M1": fetch_tx(server, claim_m1["tx_hash"]),
        "refund_M2": fetch_tx(server, refund_m2["tx_hash"]),
    }
    evidence["explorer_links"] = {
        "fund_M1": funded["M1"]["explorer"],
        "fund_M2": funded["M2"]["explorer"],
        "claim_M1": claim_m1["explorer"],
        "refund_M2": refund_m2["explorer"],
    }

    out = ROOT / "examples" / "testnet_demo_evidence.json"
    out.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("evidence written to", out)

    # basic assertions so a broken run fails loudly
    assert early_refund.get("rejected") is True, early_refund
    assert late_claim.get("rejected") is True, late_claim
    assert evidence["post_state"]["M1"]["claimable"] is False
    assert evidence["post_state"]["M2"]["claimable"] is False
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
