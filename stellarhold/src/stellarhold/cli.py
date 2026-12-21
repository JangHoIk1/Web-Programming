"""Command line interface for StellarHold."""

from __future__ import annotations

import argparse
import getpass
import json
import os
import sys
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from stellar_sdk import Keypair, StrKey

from . import escrow, planner
from .manifest import (
    ManifestError,
    Milestone,
    Project,
    format_amount,
    format_deadline,
    load_manifest,
    parse_deadline,
    parse_milestone_spec,
    save_manifest,
)

DEFAULT_SECRET_ENV = "STELLARHOLD_SECRET"


def _resolve_secret(args: argparse.Namespace) -> str:
    """Read a secret seed from an environment variable or a file, at runtime only."""
    env_name = getattr(args, "secret_env", None) or DEFAULT_SECRET_ENV
    value = os.environ.get(env_name)
    secret_file = getattr(args, "secret_file", None)
    if not value and secret_file:
        with open(secret_file, "r", encoding="utf-8") as fh:
            value = fh.read().strip()
        if value.startswith("S") and len(value) != 56:
            value = value.strip('"\'')
    if not value:
        if sys.stdin.isatty():
            value = getpass.getpass("Stellar secret seed (input hidden): ").strip()
        else:
            raise SystemExit(
                f"no secret provided: set ${env_name} or pass --secret-file (never put a seed in shell history)"
            )
    if not StrKey.is_valid_ed25519_secret_seed(value):
        raise SystemExit("the provided value is not a valid Stellar secret seed (S...)")
    return value


def cmd_init(args: argparse.Namespace) -> int:
    milestones = [parse_milestone_spec(spec) for spec in args.milestone]
    project = Project(
        project=args.project,
        client=args.client,
        worker=args.worker,
        milestones=milestones,
    )
    project.validate()
    save_manifest(project, args.out)
    print(f"wrote {args.out}")
    print(f"manifest hash (stamp this in the funding tx memo): {project.manifest_hash_hex()}")
    return 0


def cmd_hash(args: argparse.Namespace) -> int:
    project = load_manifest(args.manifest)
    print(project.manifest_hash_hex())
    return 0


def cmd_fund(args: argparse.Namespace) -> int:
    project = load_manifest(args.manifest)
    secret = _resolve_secret(args)
    keypair = Keypair.from_secret(secret)
    if keypair.public_key != project.client:
        raise SystemExit("the provided secret does not belong to manifest client")
    server = escrow.make_server(args.network, args.horizon)
    results = escrow.fund_project(
        server=server,
        manifest_path=args.manifest,
        project=project,
        client_keypair=keypair,
        network=args.network,
        only_milestone=args.milestone,
    )
    print(json.dumps(results, ensure_ascii=False, indent=2))
    return 0


def cmd_claim(args: argparse.Namespace) -> int:
    secret = _resolve_secret(args)
    keypair = Keypair.from_secret(secret)
    server = escrow.make_server(args.network, args.horizon)
    result = escrow.claim_balance(
        server=server, claimant_keypair=keypair, balance_id=args.balance_id, network=args.network
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


def cmd_plan(args: argparse.Namespace) -> int:
    """Offline: who can claim each milestone right now, and when the refund opens."""
    project = load_manifest(args.manifest)
    now_epoch = None
    if args.now:
        now_epoch = int(parse_deadline(args.now).timestamp())
    plan = planner.plan_project(project, now_epoch)
    if args.json:
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0
    print(f"{plan['project']}  manifest {plan['manifest_hash_hex']}")
    print(f"as of {plan['checked_at']}")
    for row in plan["milestones"]:
        print(
            f"  {row['id']:<4} {row['amount_xlm']:>12} XLM  due {row['deadline']}  "
            f"[{row['time_until_deadline']}]  claimable by: {row['who_can_claim']}"
        )
        if args.verbose:
            print(f"       worker: {row['worker_predicate']}")
            print(f"       client: {row['client_predicate']}")
        print(f"       next:   {row['next_action']}")
    t = plan["totals"]
    print(
        f"  total {t['total_xlm']} XLM — worker window {t['worker_window_xlm']} XLM, "
        f"refund window {t['refund_window_xlm']} XLM"
    )
    return 0


def cmd_verify(args: argparse.Namespace) -> int:
    """Verify that funding transactions carry the manifest hash as their memo."""
    project = load_manifest(args.manifest)
    state = escrow.load_state(args.manifest)
    server = escrow.make_server(args.network, args.horizon)
    targets: list[tuple[str, str]] = []
    if args.tx:
        targets = [("--tx", args.tx)]
    else:
        for ms in project.milestones:
            receipt = state.get("milestones", {}).get(ms.id, {})
            if receipt.get("tx_hash"):
                targets.append((ms.id, receipt["tx_hash"]))
    if not targets:
        raise SystemExit(
            "no funding transactions to verify: pass --tx <hash> or run `fund` first "
            "(receipts live in <manifest>.state.json)"
        )
    rows: list[dict[str, Any]] = []
    for mid, tx_hash in targets:
        res = escrow.verify_manifest_anchor(server, project, tx_hash, network=args.network)
        res["milestone"] = mid
        rows.append(res)
    all_ok = all(r.get("verified") for r in rows)
    if args.json:
        print(json.dumps({"manifest_hash_hex": project.manifest_hash_hex(), "all_verified": all_ok, "rows": rows}, ensure_ascii=False, indent=2))
    else:
        print(f"manifest hash {project.manifest_hash_hex()}")
        for r in rows:
            mark = "OK  " if r.get("verified") else "FAIL"
            print(
                f"  [{mark}] {r['milestone']:<4} tx {r.get('tx_hash')}  ledger {r.get('ledger')}  "
                f"memo {r.get('on_chain_memo_hex') or r.get('error', 'no hash memo')}"
            )
        print("ALL VERIFIED" if all_ok else "VERIFICATION FAILED")
    return 0 if all_ok else 1


def cmd_status(args: argparse.Namespace) -> int:
    project = load_manifest(args.manifest)
    state = escrow.load_state(args.manifest)
    server = escrow.make_server(args.network, args.horizon)
    rows: list[dict[str, Any]] = []
    for ms in project.milestones:
        receipt = state.get("milestones", {}).get(ms.id, {})
        balance_id = receipt.get("balance_id")
        entry: dict[str, Any] = {
            "id": ms.id,
            "title": ms.title,
            "amount_xlm": str(ms.amount_decimal()),
            "deadline": ms.deadline,
            "balance_id": balance_id,
        }
        if balance_id:
            live = escrow.describe_balance(server, balance_id, project.client, project.worker)
            entry["on_chain"] = live.get("state")
            entry["claimable"] = live.get("claimable", False)
            if args.verbose and live.get("claimants_pretty"):
                entry["claimants"] = live["claimants_pretty"]
            if live.get("spent_by"):
                entry["spent_by"] = live["spent_by"]
        else:
            entry["on_chain"] = "not_funded"
        entry["fund_tx"] = receipt.get("tx_hash")
        rows.append(entry)
    now = datetime.now(timezone.utc)
    totals = planner.summarise_status(rows)
    summary = {
        "project": project.project,
        "network": args.network,
        "checked_at": format_deadline(now),
        "manifest_hash_hex": project.manifest_hash_hex(),
        "client": project.client,
        "worker": project.worker,
        "milestones": rows,
        "totals": totals,
    }
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(f"{project.project}  ({args.network})  manifest {project.manifest_hash_hex()}")
        print(f"checked at {summary['checked_at']}")
        for row in rows:
            when = "before deadline" if now < parse_deadline(row["deadline"]) else "deadline passed"
            print(
                f"  {row['id']:<4} {row['amount_xlm']:>10} XLM  due {row['deadline']} ({when})  "
                f"on-chain: {row['on_chain']}"
            )
            if row.get("balance_id"):
                print(f"       balance: {row['balance_id']}")
            for claimant in row.get("claimants", []):
                print(f"       {claimant['role']:<7} {claimant['predicate']}")
        print(
            f"  totals: {totals['total_xlm']} XLM — open {totals['claimable_xlm']} · "
            f"claimed_by_worker {totals['claimed_by_worker_xlm']} · "
            f"refunded_to_client {totals['refunded_to_client_xlm']} · not_funded {totals['not_funded_xlm']}"
        )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="stellarhold",
        description="Deadline-auto-refund milestone escrow on Stellar (native Claimable Balances)",
    )
    parser.add_argument("--network", choices=["testnet", "public"], default="testnet")
    parser.add_argument("--horizon", default=None, help="override Horizon URL")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="create a project manifest JSON")
    p_init.add_argument("--project", required=True)
    p_init.add_argument("--client", required=True, help="client (funder) public key G...")
    p_init.add_argument("--worker", required=True, help="worker public key G...")
    p_init.add_argument(
        "--milestone",
        action="append",
        required=True,
        metavar="ID|TITLE|AMOUNT|DEADLINE",
        help="repeatable, e.g. 'M1|Wireframes|25|2026-12-25T09:00:00Z'",
    )
    p_init.add_argument("--out", default="manifest.json")
    p_init.set_defaults(func=cmd_init)

    p_hash = sub.add_parser("hash", help="print the deterministic manifest hash")
    p_hash.add_argument("manifest")
    p_hash.set_defaults(func=cmd_hash)

    p_fund = sub.add_parser("fund", help="lock milestone funds into claimable balances")
    p_fund.add_argument("manifest")
    p_fund.add_argument("--milestone", default=None, help="fund only this milestone id")
    p_fund.add_argument("--secret-env", default=DEFAULT_SECRET_ENV)
    p_fund.add_argument("--secret-file", default=None)
    p_fund.set_defaults(func=cmd_fund)

    p_claim = sub.add_parser("claim", help="worker claims; client uses the same op to refund after deadline")
    p_claim.add_argument("--balance-id", required=True)
    p_claim.add_argument("--secret-env", default=DEFAULT_SECRET_ENV)
    p_claim.add_argument("--secret-file", default=None)
    p_claim.set_defaults(func=cmd_claim)

    p_status = sub.add_parser("status", help="show on-chain state of every milestone")
    p_status.add_argument("manifest")
    p_status.add_argument("--json", action="store_true")
    p_status.add_argument("--verbose", action="store_true", help="also print each claimant predicate")
    p_status.set_defaults(func=cmd_status)

    p_plan = sub.add_parser("plan", help="offline: who can claim each milestone right now")
    p_plan.add_argument("manifest")
    p_plan.add_argument("--json", action="store_true")
    p_plan.add_argument("--verbose", action="store_true")
    p_plan.add_argument("--now", default=None, help="evaluate at this ISO-8601 time (default: now)")
    p_plan.set_defaults(func=cmd_plan)

    p_verify = sub.add_parser("verify", help="verify funding-tx memos against the manifest hash")
    p_verify.add_argument("manifest")
    p_verify.add_argument("--tx", default=None, help="verify one funding transaction instead of every receipt")
    p_verify.add_argument("--json", action="store_true")
    p_verify.set_defaults(func=cmd_verify)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except ManifestError as exc:
        print(f"manifest error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
