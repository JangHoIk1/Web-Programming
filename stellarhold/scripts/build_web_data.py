#!/usr/bin/env python3
"""Build ``web/demo-data.js`` from the committed testnet evidence files.

The static web app has no build step and no runtime network dependency for its
demo mode: it reads ``window.STELLARHOLD_DEMO`` which this script generates
from ``examples/testnet_demo_evidence*.json`` and the matching ``*.state.json``
receipts. Re-run after a new live testnet run:

    python scripts/build_web_data.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples"
WEB = ROOT / "web"


def _short_result_codes(result: dict | None) -> str:
    codes = (result or {}).get("result_codes") or {}
    tx = codes.get("transaction")
    ops = codes.get("operations") or []
    parts = [p for p in [tx, *ops] if p]
    return " / ".join(parts) if parts else "rejected"


def _steps_from_evidence(ev: dict, manifest: dict) -> list[dict]:
    s = ev.get("steps", {})
    steps: list[dict] = []
    amounts = {m["id"]: m["amount"] for m in manifest["milestones"]}

    def add(label: str, outcome: str, **extra) -> None:
        steps.append({"order": len(steps) + 1, "label": label, "outcome": outcome, **extra})

    fund = s.get("fund", {})
    for mid in sorted(fund):
        r = fund[mid]
        add(
            f"Fund {mid} — {float(amounts.get(mid, 0)):g} XLM locked in a claimable balance (memo = manifest hash)",
            "success",
            tx=r.get("tx_hash"),
            ledger=r.get("ledger"),
            explorer=r.get("explorer"),
            balance_id=r.get("balance_id"),
        )
    anchor = s.get("anchor_verification")
    if anchor:
        memo = next(iter(anchor.values())).get("on_chain_memo_hex")
        add(
            "Verify memo anchor — funding tx memo equals SHA-256(manifest)",
            "verified",
            detail=f"memo {memo}",
            verified=all(v.get("verified") for v in anchor.values()),
        )
    stranger = s.get("stranger_claim_m1_must_fail")
    if stranger:
        add(
            "Stranger (neither claimant) tries to claim M1",
            "rejected",
            detail=_short_result_codes(stranger),
        )
    early = s.get("refund_m1_before_deadline_must_fail")
    if early:
        add(
            "Client tries to refund M1 BEFORE its deadline",
            "rejected",
            detail=_short_result_codes(early),
        )
    claim = s.get("claim_m1_by_worker")
    if claim:
        add("Worker claims M1 before its deadline", "success", tx=claim.get("tx_hash"), ledger=claim.get("ledger"), explorer=claim.get("explorer"))
    passed = s.get("m2_deadline_passed_ledger")
    if passed:
        add(
            "Ledger close time passes the M2 deadline",
            "info",
            ledger=passed.get("ledger"),
            detail=f"closed {passed.get('closed_at')} ≥ deadline {passed.get('deadline')}",
        )
    late = s.get("claim_m2_after_deadline_must_fail")
    if late:
        add("Worker tries to claim M2 AFTER its deadline", "rejected", detail=_short_result_codes(late))
    refund = s.get("refund_m2_by_client")
    if refund:
        add("Client refunds M2 after its deadline", "success", tx=refund.get("tx_hash"), ledger=refund.get("ledger"), explorer=refund.get("explorer"))
    return steps


def _milestones_from_evidence(ev: dict) -> list[dict]:
    s = ev.get("steps", {})
    manifest = ev["manifest"]
    fund = s.get("fund", {})
    post = ev.get("post_state") or {}
    claim_tx = (s.get("claim_m1_by_worker") or {}).get("tx_hash")
    refund_tx = (s.get("refund_m2_by_client") or {}).get("tx_hash")
    out = []
    for m in manifest["milestones"]:
        mid = m["id"]
        r = fund.get(mid, {})
        st = post.get(mid, {})
        out.append(
            {
                "id": mid,
                "title": m["title"],
                "amount": m["amount"],
                "deadline": m["deadline"],
                "balance_id": r.get("balance_id"),
                "fund_tx": r.get("tx_hash"),
                "fund_ledger": r.get("ledger"),
                "fund_explorer": r.get("explorer"),
                "state": st.get("state") or "unknown",
                "settled_tx": st.get("spent_tx"),
                "settled_by": st.get("spent_by"),
                "settled_at": st.get("spent_at"),
                "claim_tx": claim_tx if mid == "M1" else None,
                "refund_tx": refund_tx if mid == "M2" else None,
            }
        )
    return out


def _totals_from_evidence(ev: dict) -> dict:
    if ev.get("totals"):
        t = ev["totals"]
        return {
            "total_xlm": t.get("total_xlm"),
            "open_xlm": t.get("claimable_xlm"),
            "claimed_by_worker_xlm": t.get("claimed_by_worker_xlm"),
            "refunded_to_client_xlm": t.get("refunded_to_client_xlm"),
            "not_funded_xlm": t.get("not_funded_xlm"),
        }
    manifest = ev["manifest"]
    by_state = {"claimed_by_worker": 0.0, "refunded_to_client": 0.0, "claimable": 0.0, "not_funded": 0.0}
    post = ev.get("post_state") or {}
    for m in manifest["milestones"]:
        st = (post.get(m["id"]) or {}).get("state", "unknown")
        by_state[st] = by_state.get(st, 0.0) + float(m["amount"])
    total = sum(float(m["amount"]) for m in manifest["milestones"])
    return {
        "total_xlm": f"{total:.7f}",
        "open_xlm": f"{by_state.get('claimable', 0.0):.7f}",
        "claimed_by_worker_xlm": f"{by_state.get('claimed_by_worker', 0.0):.7f}",
        "refunded_to_client_xlm": f"{by_state.get('refunded_to_client', 0.0):.7f}",
        "not_funded_xlm": f"{by_state.get('not_funded', 0.0):.7f}",
    }


def view_model(ev: dict, run_id: str, label: str) -> dict:
    accounts = ev.get("accounts", {})
    return {
        "id": run_id,
        "label": label,
        "generated_at": ev.get("generated_at"),
        "network": ev.get("network", "testnet"),
        "horizon": ev.get("horizon", "https://horizon-testnet.stellar.org"),
        "manifest": ev["manifest"],
        "manifest_hash_hex": ev["manifest_hash_hex"],
        "accounts": {
            "client": accounts.get("client"),
            "worker": accounts.get("worker"),
            "stranger": accounts.get("stranger"),
        },
        "milestones": _milestones_from_evidence(ev),
        "steps": _steps_from_evidence(ev, ev["manifest"]),
        "totals": _totals_from_evidence(ev),
        "explorer_links": ev.get("explorer_links") or {},
    }


def main() -> int:
    runs = []
    v2_path = EXAMPLES / "testnet_demo_evidence_v2.json"
    v1_path = EXAMPLES / "testnet_demo_evidence.json"
    if v1_path.exists():
        runs.append(view_model(json.loads(v1_path.read_text(encoding="utf-8")), "run1", "Run #1 · 2026-12-20"))
    if v2_path.exists():
        runs.append(view_model(json.loads(v2_path.read_text(encoding="utf-8")), "run2", "Run #2 · 2026-12-21"))
    if not runs:
        raise SystemExit("no evidence files found under examples/")
    runs.reverse()  # newest first
    payload = {"runs": runs}
    WEB.mkdir(parents=True, exist_ok=True)
    out = WEB / "demo-data.js"
    out.write_text(
        "// Generated by scripts/build_web_data.py from examples/testnet_demo_evidence*.json — do not edit by hand.\n"
        "window.STELLARHOLD_DEMO = "
        + json.dumps(payload, ensure_ascii=False, indent=1)
        + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {out} ({out.stat().st_size} bytes, {len(runs)} run(s))")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
