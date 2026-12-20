"""Render data-derived map plates into data/plates_pack.json + web/plates/."""
from __future__ import annotations

import argparse
import base64
import json
import pathlib
import time

from .cache import load_cache
from .plate import points_to_hist, render_plate, world_to_uv
from .presence import collect_presence


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=None)
    ap.add_argument("--cache", default="data/cache")
    ap.add_argument("--pack", default="data/plates_pack.json")
    ap.add_argument("--plates-dir", default="web/plates")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    t0 = time.time()
    root = args.data
    pres = collect_presence(root, workers=args.workers)
    print("presence maps:", len(pres), "sec", round(time.time() - t0, 1))

    pts_by_map: dict[str, list[tuple[float, float]]] = {}
    for d in load_cache(args.cache):
        for c in d["casts"]:
            pts_by_map.setdefault(c["map"], []).append(world_to_uv(c["map"], c["x"], c["y"]))
        for k in d["kills"]:
            if k.get("x") is not None:
                pts_by_map.setdefault(k["map"], []).append(world_to_uv(k["map"], k["x"], k["y"]))
        for r in d["rounds"]:
            if r["plant"]:
                pts_by_map.setdefault(r["map"], []).append(world_to_uv(r["map"], r["plant"]["x"], r["plant"]["y"]))

    pack = {}
    out_dir = pathlib.Path(args.plates_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for mp, hist in pres.items():
        extra = points_to_hist(pts_by_map.get(mp, []))
        # presence samples dominate; casts/kills sharpen the silhouette
        uri, view = render_plate(hist * 1.0 + extra * 0.35)
        (out_dir / f"{mp}.png").write_bytes(base64.b64decode(uri.split(",", 1)[1]))
        pack[mp] = {"plate": uri, "view": view}
    pathlib.Path(args.pack).write_text(json.dumps(pack), encoding="utf-8")
    print("plates:", len(pack), "total sec", round(time.time() - t0, 1))


if __name__ == "__main__":
    main()
