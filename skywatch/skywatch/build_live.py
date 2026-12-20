"""Build the Skywatch web dataset from the local GRID cache (stays local).

    python -m skywatch.build_live --data $STL_DATA_DIR --cache data/cache --out web/live-data.js

The output embeds statistics derived from the licensed GRID data.  It is
git-ignored and must not be committed or published; the public demo site is
built from the synthetic generator instead (scripts/build_demo.py).
"""
from __future__ import annotations

import argparse
import base64
import collections
import json
import math
import pathlib
import time

import numpy as np

from .cache import load_cache
from .catalog import ABILITIES, CATEGORIES, agent_name, clean_team_name, display_map_name
from .plate import CALL, build_plate, world_to_uv
from .source import DataSource

PHASE_IDX = {"setup": 0, "early": 1, "mid": 2, "late": 3}
QUALITY_IDX = {"ok": 0, "gap_exceeded": 1, "missing_after": 2, "missing_before": 3, "missing_both": 4}

AB_LIST = [{"id": aid, "n": nm, "a": agent, "c": cat} for aid, (nm, agent, cat) in ABILITIES.items()]
AB_INDEX = {a["id"]: i for i, a in enumerate(AB_LIST)}


def callout_display(super_name: str, region: str) -> str:
    if super_name in ("Attacker Side", "Defender Side"):
        base = super_name.split()[0]
        return f"{base} Spawn" if region == "Spawn" else f"{base} {region}"
    return f"{super_name} {region}"


class ZoneIndex:
    def __init__(self, map_id: str):
        cs = CALL[map_id]["callouts"]
        self.x = np.array([c["x"] for c in cs], dtype=np.float64)
        self.y = np.array([c["y"] for c in cs], dtype=np.float64)

    def assign(self, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
        out = np.empty(len(xs), dtype=np.int32)
        step = 20000
        for i in range(0, len(xs), step):
            dx = xs[i : i + step, None] - self.x[None, :]
            dy = ys[i : i + step, None] - self.y[None, :]
            out[i : i + step] = np.argmin(dx * dx + dy * dy, axis=1)
        return out


def build_live(cache_dir, data_dir, out_path, plates_dir=None, meta_out=None) -> dict:
    t0 = time.time()
    ds = DataSource(data_dir)
    avail = {s["series_id"]: s for s in ds.available_series()}
    cache = load_cache(cache_dir)

    games: list[dict] = []
    game_index: dict[str, int] = {}
    rounds_raw: list[tuple[int, dict]] = []
    cast_raw: list[tuple[int, dict]] = []
    opkill_raw: list[tuple[int, dict]] = []
    player_idx: dict[str, int] = {}
    players: list[str] = []
    agent_list: list[str] = []
    agent_idx: dict[str, int] = {}
    patch_list: list[str] = []
    patch_idx: dict[str, int] = {}
    team_ids_seen: dict[str, str] = {}
    team_games = collections.Counter()
    team_series: dict[str, set] = collections.defaultdict(set)

    def aidx(a: str) -> int:
        if a not in agent_idx:
            agent_idx[a] = len(agent_list)
            agent_list.append(a)
        return agent_idx[a]

    def pidx(pid: str, name: str) -> int:
        if pid not in player_idx:
            player_idx[pid] = len(players)
            players.append(name)
        return player_idx[pid]

    rosters_by_game: dict[str, list[dict]] = collections.defaultdict(list)
    for (_gid, _pid), rr in ds.rosters.items():
        rosters_by_game[_gid].append(rr)

    for d in cache:
        sid = d["series_id"]
        srow = avail[sid]
        for r in d["rounds"]:
            gid = r["game_id"]
            if gid not in game_index:
                g = ds.games_by_id[gid]
                t1, t2 = g["team1_id"], g["team2_id"]
                names = {
                    t1: clean_team_name(ds.teams.get(t1, {}).get("name") or g["team1_name"]),
                    t2: clean_team_name(ds.teams.get(t2, {}).get("name") or g["team2_name"]),
                }
                for t in (t1, t2):
                    team_ids_seen.setdefault(t, names[t])
                    team_games[t] += 1
                    team_series[t].add(sid)
                roster_rows = rosters_by_game.get(gid, [])
                by_team = {t1: [], t2: []}
                for rr in roster_rows:
                    if rr["team_id"] in by_team and rr.get("character_name"):
                        by_team[rr["team_id"]].append(rr)
                ln = [[], []]
                ag = [[], []]
                for ti, t in enumerate((t1, t2)):
                    # stable order: as listed in rosters.csv
                    seen = set()
                    for rr in by_team[t]:
                        if rr["player_id"] in seen:
                            continue
                        seen.add(rr["player_id"])
                        if len(ln[ti]) >= 5:
                            break
                        ln[ti].append(pidx(rr["player_id"], rr["player_name"] or ds.players.get(rr["player_id"], {}).get("name", rr["player_id"])))
                        ag[ti].append(aidx(rr["character_name"]))
                patch = g["patch"] or "unknown"
                if patch not in patch_idx:
                    patch_idx[patch] = len(patch_list)
                    patch_list.append(patch)
                gidx = len(games)
                game_index[gid] = gidx
                games.append(
                    {
                        "i": gidx,
                        "s": sid,
                        "e": srow["event"],
                        "d": srow["scheduled_start"][:10],
                        "m": g["map"],
                        "pa": patch_idx[patch],
                        "t0": t1,
                        "t1": t2,
                        "n0": names[t1],
                        "n1": names[t2],
                        "sc": [int(g["team1_score"] or 0), int(g["team2_score"] or 0)],
                        "w": 0 if g["winner_team_id"] == t1 else (1 if g["winner_team_id"] == t2 else -1),
                        "ln": ln,
                        "ag": ag,
                        "r1": {rr["player_id"] for rr in by_team[t1]},
                        "r2": {rr["player_id"] for rr in by_team[t2]},
                    }
                )
            rounds_raw.append((game_index[gid], r))
        for c in d["casts"]:
            if c["ability"] in ABILITIES and c["game_id"] in game_index:
                cast_raw.append((game_index[c["game_id"]], c))
        for k in d["kills"]:
            if k["weapon"] == "operator" and k["game_id"] in game_index and k.get("x") is not None:
                opkill_raw.append((game_index[k["game_id"]], k))

    map_games = collections.Counter(g["m"] for g in games)
    map_list = [m for m, _ in map_games.most_common()]
    map_idx = {m: i for i, m in enumerate(map_list)}

    # ---------------- plates (all cached positions -> map silhouette) -----
    plate_points: dict[str, list[tuple[float, float]]] = collections.defaultdict(list)
    for d in cache:
        for c in d["casts"]:
            plate_points[c["map"]].append(world_to_uv(c["map"], c["x"], c["y"]))
        for k in d["kills"]:
            if k.get("x") is not None:
                plate_points[k["map"]].append(world_to_uv(k["map"], k["x"], k["y"]))
        for r in d["rounds"]:
            if r["plant"]:
                plate_points[r["map"]].append(world_to_uv(r["map"], r["plant"]["x"], r["plant"]["y"]))

    zone_idx = {m: ZoneIndex(m) for m in map_list}
    maps_out = []
    for m in map_list:
        uri, view = build_plate(plate_points[m])
        if plates_dir:
            p = pathlib.Path(plates_dir)
            p.mkdir(parents=True, exist_ok=True)
            (p / f"{m}.png").write_bytes(base64.b64decode(uri.split(",", 1)[1]))
        cmeta = CALL[m]
        cs = []
        for c in cmeta["callouts"]:
            u, v = world_to_uv(m, c["x"], c["y"])
            cs.append(
                {
                    "n": callout_display(c["super"], c["region"]),
                    "s": c["super"],
                    "r": c["region"],
                    "u": int(round(u * 1000)),
                    "v": int(round(v * 1000)),
                    "x": c["x"],
                    "y": c["y"],
                }
            )
        maps_out.append({"id": m, "name": display_map_name(m), "view": view, "plate": uri, "callouts": cs, "games": map_games[m]})

    # ---------------- rounds ---------------------------------------------
    round_rows = []
    op_holder_rows = []
    for gidx, r in rounds_raw:
        g = games[gidx]
        t1, t2 = g["t0"], g["t1"]
        sides = r["sides"]
        sd = 1 if sides.get(t1) == "defender" else 0
        w = 0 if r["winner_team_id"] == t1 else (1 if r["winner_team_id"] == t2 else -1)
        holders = set(r.get("op_holders") or [])
        op0 = 1 if holders & g["r1"] else 0
        op1 = 1 if holders & g["r2"] else 0
        for pid in holders:
            pi = player_idx.get(pid, -1)
            if pi >= 0:
                op_holder_rows.append([int(gidx), int(r["round_no"]), pi, 0 if pid in g["r1"] else 1])
        plant = r.get("plant")
        if plant:
            u, v = world_to_uv(r["map"], plant["x"], plant["y"])
            pu, pv = int(round(u * 1000)), int(round(v * 1000))
            pz = int(zone_idx[r["map"]].assign(np.array([plant["x"]]), np.array([plant["y"]]))[0])
            pt = 0 if plant.get("team_id") == t1 else (1 if plant.get("team_id") == t2 else -1)
        else:
            pu = pv = pz = pt = -1
        round_rows.append([gidx, r["round_no"], sd, w, op0, op1, pu, pv, pz, pt, map_idx[r["map"]], int(r["t_start"])])

    # ---------------- casts ----------------------------------------------
    cast_rows = []
    by_map: dict[str, list] = collections.defaultdict(list)
    for gidx, c in cast_raw:
        by_map[c["map"]].append((gidx, c))
    for m, items in by_map.items():
        xs = np.array([c["x"] for _, c in items], dtype=np.float64)
        ys = np.array([c["y"] for _, c in items], dtype=np.float64)
        zs = zone_idx[m].assign(xs, ys)
        xm, xa, ym, ya = (CALL[m][k] for k in ("xMultiplier", "xScalarToAdd", "yMultiplier", "yScalarToAdd"))
        for (gidx, c), z in zip(items, zs):
            pi = player_idx.get(c["player_id"], -1)
            if pi < 0:
                continue
            u = c["y"] * xm + xa
            v = c["x"] * ym + ya
            ang = int(round(math.degrees(math.atan2(-c["dx"], c["dy"])))) % 360
            t = int(max(-1, min(199, round(c["t"]))))
            cast_rows.append(
                [
                    int(gidx),
                    int(c["round_no"]),
                    pi,
                    AB_INDEX[c["ability"]],
                    PHASE_IDX.get(c["phase"], 1),
                    t,
                    int(round(u * 1000)),
                    int(round(v * 1000)),
                    ang,
                    QUALITY_IDX.get(c.get("quality") or "ok", 0),
                    int(z),
                ]
            )

    # ---------------- operator kills -------------------------------------
    opk_rows = []
    for gidx, k in opkill_raw:
        m = games[gidx]["m"]
        pi = player_idx.get(k["player_id"], -1)
        if pi < 0:
            continue
        u, v = world_to_uv(m, k["x"], k["y"])
        z = int(zone_idx[m].assign(np.array([k["x"]]), np.array([k["y"]]))[0])
        va = agent_idx.get(k.get("victim_agent") or "", -1)
        t = int(max(0, min(199, round(k["t"]))))
        opk_rows.append([int(gidx), int(k["round_no"]), pi, t, int(round(u * 1000)), int(round(v * 1000)), z, 1 if k.get("first_kill") else 0, va])

    # ---------------- teams & meta ---------------------------------------
    rounds_per_team = collections.Counter()
    rounds_per_game = collections.Counter(rr[0] for rr in round_rows)
    for g in games:
        n = rounds_per_game.get(g["i"], 0)
        rounds_per_team[g["t0"]] += n
        rounds_per_team[g["t1"]] += n

    vct_teams = {"Cloud9", "NRG", "G2 Esports", "Sentinels", "MIBR", "100 Thieves", "KRÜ Esports", "Leviatán Esports", "Evil Geniuses", "LOUD", "FURIA", "2GAME eSports"}
    teams_out = []
    for tid, name in team_ids_seen.items():
        if name in vct_teams:
            group = "VCT Americas"
        elif "GC" in name or name in {"FlyQuest Red", "Shopify Rebellion Gold", "Ghost Gaming", "Teevee", "Wadada", "Wadadaa", "YFP X", ":3", "Blue Otter GC", "SEN Otters", "SwimTrek Blue"}:
            group = "Game Changers"
        else:
            group = "International"
        if team_games[tid] < 4 and group != "VCT Americas":
            continue
        teams_out.append(
            {
                "id": tid,
                "n": name,
                "g": group,
                "games": team_games[tid],
                "rounds": rounds_per_team[tid],
                "series": len(team_series[tid]),
                "c9": name.startswith("Cloud9"),
            }
        )
    group_order = {"VCT Americas": 0, "International": 1, "Game Changers": 2}
    teams_out.sort(key=lambda t: (group_order.get(t["g"], 9), -t["games"], t["n"]))

    # ---------------- featured preset ------------------------------------
    # (chosen interactively from the built dataset; keep meta lean)
    meta = {
        "key": "grid",
        "kind": "live",
        "title": "GRID pro dataset",
        "subtitle": "VCT Americas 2025 · Masters Toronto 2025 · Game Changers NA 2025–26 · Game Changers Championship 2025",
        "builtAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "counts": {"series": len({g["s"] for g in games}), "games": len(games), "rounds": len(round_rows), "casts": len(cast_rows), "opKills": len(opk_rows)},
        "teams": teams_out,
        "maps": maps_out,
        "agents": [{"id": a, "n": agent_name(a)} for a in agent_list],
        "abilities": AB_LIST,
        "patches": patch_list,
        "categories": CATEGORIES,
    }
    games_out = []
    for g in games:
        games_out.append(
            {
                "i": g["i"],
                "s": g["s"],
                "e": g["e"],
                "d": g["d"],
                "m": map_idx[g["m"]],
                "pa": g["pa"],
                "t": [g["n0"], g["n1"]],
                "sc": g["sc"],
                "w": g["w"],
                "ln": g["ln"],
                "ag": g["ag"],
            }
        )

    dataset = {
        "meta": meta,
        "players": players,
        "games": games_out,
        "rounds": {"c": ["g", "r", "sd", "w", "op0", "op1", "pu", "pv", "pz", "pt", "m", "ts"], "rows": round_rows},
        "opHolders": {"c": ["g", "r", "p", "t"], "rows": op_holder_rows},
        "casts": {"c": ["g", "r", "p", "a", "ph", "t", "u", "v", "d", "q", "z"], "rows": cast_rows},
        "opKills": {"c": ["g", "r", "p", "t", "u", "v", "z", "f", "va"], "rows": opk_rows},
    }

    out_path = pathlib.Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("window.SKYWATCH_LIVE=")
        json.dump(dataset, fh, separators=(",", ":"))
        fh.write(";\n")
    summary = {
        "counts": meta["counts"],
        "sizeMB": round(out_path.stat().st_size / 1e6, 2),
        "teams": len(teams_out),
        "maps": len(maps_out),
        "seconds": round(time.time() - t0, 1),
    }
    if meta_out:
        pathlib.Path(meta_out).write_text(json.dumps(summary, indent=1), encoding="utf-8")
    return {"summary": summary, "dataset": dataset}
