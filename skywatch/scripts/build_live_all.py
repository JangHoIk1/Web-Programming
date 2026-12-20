#!/usr/bin/env python3
"""One-shot local pipeline: GRID cache → live dataset → plates.

    STL_DATA_DIR=../stl-hackathon-2026-grid-starter python scripts/build_live_all.py
"""
from __future__ import annotations

import argparse
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from skywatch.build_live import build_live  # noqa: E402
from skywatch.cache import build_cache  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=None, help="GRID starter clone (default: $STL_DATA_DIR)")
    ap.add_argument("--cache", default=str(ROOT / "data" / "cache"))
    ap.add_argument("--out", default=str(ROOT / "web" / "live-data.js"))
    ap.add_argument("--plates-dir", default=str(ROOT / "web" / "plates"))
    ap.add_argument("--meta-out", default=str(ROOT / "data" / "live_meta.json"))
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--skip-cache", action="store_true")
    args = ap.parse_args()

    t0 = time.time()
    if not args.skip_cache:
        res = build_cache(args.data, args.cache, workers=args.workers)
        print(f"cache: +{len(res)} series in {time.time() - t0:.1f}s")
    out = build_live(args.cache, args.data, args.out, plates_dir=args.plates_dir, meta_out=args.meta_out)
    print("dataset:", out["summary"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
