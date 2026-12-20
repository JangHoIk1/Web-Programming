"""CLI: extract every available GRID VALORANT series into data/cache.

    STL_DATA_DIR=../stl-hackathon-2026-grid-starter python -m skywatch.cache_cli --workers 8
"""
from __future__ import annotations

import argparse
import time

from .cache import build_cache


def main() -> int:
    ap = argparse.ArgumentParser(description="Extract GRID VALORANT series into the local cache")
    ap.add_argument("--data", default=None, help="GRID starter clone (default: $STL_DATA_DIR)")
    ap.add_argument("--cache", default="data/cache")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--series", nargs="*", default=None)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    t0 = time.time()
    res = build_cache(args.data, args.cache, series_ids=args.series, workers=args.workers, force=args.force)
    rounds = sum(r[1] for r in res)
    casts = sum(r[2] for r in res)
    kills = sum(r[3] for r in res)
    print(f"cached {len(res)} series · {rounds} rounds · {casts} casts · {kills} kills in {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
