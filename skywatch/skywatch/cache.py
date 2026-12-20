"""Parallel, resumable extraction of series facts into a local cache.

The cache lives under ``data/cache`` which is git-ignored: it is derived from
the licensed GRID data and must stay on this machine.
"""
from __future__ import annotations

import gzip
import json
import pathlib
from concurrent.futures import ProcessPoolExecutor

from .ingest import parse_series
from .source import DataSource


def _work(args):
    root, row, out_path = args
    ds = DataSource(root)
    out = parse_series(ds, row)
    tmp = pathlib.Path(out_path).with_suffix(".part")
    with gzip.open(tmp, "wt", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"))
    tmp.replace(out_path)
    return row["series_id"], len(out["rounds"]), len(out["casts"]), len(out["kills"])


def build_cache(root, cache_dir, series_ids: list[str] | None = None, workers: int = 8, force: bool = False) -> list[dict]:
    ds = DataSource(root)
    rows = ds.available_series()
    if series_ids:
        wanted = set(series_ids)
        rows = [r for r in rows if r["series_id"] in wanted]
    cache_dir = pathlib.Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    jobs = []
    for r in rows:
        out = cache_dir / f"{r['series_id']}.json.gz"
        if out.exists() and not force:
            continue
        jobs.append((str(ds.root), r, str(out)))
    results = []
    if jobs:
        with ProcessPoolExecutor(max_workers=workers) as ex:
            for res in ex.map(_work, jobs, chunksize=1):
                results.append(res)
    return results


def load_cache(cache_dir) -> list[dict]:
    out = []
    for p in sorted(pathlib.Path(cache_dir).glob("*.json.gz")):
        with gzip.open(p, "rt", encoding="utf-8") as fh:
            out.append(json.load(fh))
    return out
