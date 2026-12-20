"""Collect where players stood from every full state in the feeds (map plates).

Only an occupancy grid is kept (no event data); results feed the data-derived
map silhouettes in ``web/plates``.
"""
from __future__ import annotations

import argparse
import json
import pathlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from .plate import world_to_uv
from .source import DataSource, read_jsonl_zst
from .ingest import parse_ts

SIZE = 512


def _one_series(args):
    root, row, games_meta = args
    ds = DataSource(root)
    game_starts = sorted((parse_ts(g["started_at"]), g["game_id"], g["map"]) for g in games_meta if g.get("started_at"))
    hists: dict[str, np.ndarray] = {}
    feeds = [ds.feed_path(row)]
    for env in read_jsonl_zst(feeds[0]):
        t = parse_ts(env["occurredAt"])
        cur = None
        for gs, gid, mp in game_starts:
            if gs <= t:
                cur = (gid, mp)
        if not cur:
            continue
        gid, mp = cur
        # one full state per envelope is enough (events in an envelope share state)
        for e in env["events"]:
            if not (e.get("includesFullState") and e.get("seriesState")):
                continue
            games = e["seriesState"].get("games") or []
            if not games:
                continue
            game = next((g for g in games if g.get("id") == gid), None) or games[-1]
            if game.get("id") != gid:
                continue
            pts = []
            for team in game.get("teams") or []:
                for pl in team.get("players") or []:
                    pos = pl.get("position")
                    if not pos:
                        continue
                    u, v = world_to_uv(mp, float(pos["x"]), float(pos["y"]))
                    if 0 <= u <= 1 and 0 <= v <= 1:
                        pts.append((int(u * (SIZE - 1)), int(v * (SIZE - 1))))
            if pts:
                h = hists.setdefault(mp, np.zeros((SIZE, SIZE), dtype=np.int32))
                for c, r in pts:
                    h[r, c] += 1
            break
    return {k: v for k, v in hists.items()}


def collect_presence(root, series_ids=None, workers=8) -> dict[str, np.ndarray]:
    ds = DataSource(root)
    rows = ds.available_series()
    if series_ids:
        want = set(series_ids)
        rows = [r for r in rows if r["series_id"] in want]
    jobs = [(str(ds.root), r, ds.games_by_series.get(r["series_id"], [])) for r in rows]
    total: dict[str, np.ndarray] = {}
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for res in ex.map(_one_series, jobs):
            for mp, h in res.items():
                if mp not in total:
                    total[mp] = h
                else:
                    total[mp] += h
    return total
