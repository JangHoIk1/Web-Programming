#!/usr/bin/env python3
"""Run the full Jeonse Radar pipeline from the CLI on the bundled synthetic sample.

    python3 scripts/smoke_live.py --out report.json

Reads .env from the repo root (NEBIUS_API_KEY, optional TAVILY_API_KEY). Never prints secrets.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def _load_dotenv() -> None:
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()

from radar.nebius_client import NebiusClient  # noqa: E402
from radar.pipeline import AuditPipeline, report_to_markdown  # noqa: E402

SAMPLE = [
    ROOT / "static" / "sample" / "contract_p1.png",
    ROOT / "static" / "sample" / "contract_p2.png",
    ROOT / "static" / "sample" / "registry.png",
]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pages", nargs="*", default=None, help="page image paths (default: bundled sample)")
    parser.add_argument("--market-price", type=int, default=380_000_000)
    parser.add_argument("--language", choices=["en", "ko"], default="en")
    parser.add_argument("--out", default="report.json")
    args = parser.parse_args()

    pages = [Path(p) for p in args.pages] if args.pages else SAMPLE
    for page in pages:
        if not page.exists():
            print(f"missing page: {page}", file=sys.stderr)
            return 2

    client = NebiusClient.from_env()
    if not client.configured:
        print("NEBIUS_API_KEY is not set (put it in .env).", file=sys.stderr)
        return 2

    def emit(event: dict) -> None:
        print(f"[{event.get('status'):7}] {event.get('id')}: {event.get('detail', '')}", flush=True)

    pipeline = AuditPipeline(client=client, emit=emit)
    report = pipeline.run(
        page_paths=[str(p) for p in pages],
        market_price_krw=args.market_price,
        language=args.language,
    ).copy()

    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    md = out.with_suffix(".md")
    md.write_text(report_to_markdown(report, args.language), encoding="utf-8")

    verdict = (report.get("analysis") or {}).get("verdict") or {}
    print("verdict:", verdict.get("level"), "—", verdict.get("headline"))
    print("flags:", len(report.get("flags") or []), "rejected:", len(report.get("rejected_flags") or []))
    print("tavily:", report["meta"]["references_source"], "seconds:", report["meta"]["seconds"])
    print("wrote", out)
    print("wrote", md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
