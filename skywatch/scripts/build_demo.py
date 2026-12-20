#!/usr/bin/env python3
"""Build the synthetic demo dataset for the public Skywatch site.

    python scripts/build_demo.py --out web/demo-data.js

The public site must not redistribute licensed GRID data, so this generator
simulates a small fictional season (6 made-up teams, 5 real maps) with
deliberate tendencies so every screen of the product can be demonstrated.
Output schema is identical to the live build (skywatch/build_live.py).
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from skywatch.plate import CALL, world_to_uv  # noqa: E402

MAPS = ["ascent", "haven", "icebox", "lotus", "split"]

TEAMS = [
    {"n": "Cirrus Nine", "g": "VCT Americas", "c9": True, "p": ["Aster", "Brisk", "Cobalt", "Dune", "Echo"]},
    {"n": "Meridian", "g": "VCT Americas", "c9": False, "p": ["Hazel", "Ion", "Jinx", "Koda", "Lumen"]},
    {"n": "Kestrel Esports", "g": "VCT Americas", "c9": False, "p": ["Nero", "Onyx", "Pike", "Quill", "Rook"]},
    {"n": "Vanta Core", "g": "VCT Americas", "c9": False, "p": ["Taro", "Umbra", "Vex", "Wren", "Yuki"]},
    {"n": "Aurora Vale", "g": "Game Changers", "c9": False, "p": ["Alba", "Brie", "Cyra", "Delph", "Elin"]},
    {"n": "Helio Five", "g": "Game Changers", "c9": False, "p": ["Gale", "Hana", "Iris", "Juno", "Kira"]},
]

AGENT_ABILITIES = {
    "cypher": ["trapwire", "cyber-cage", "spycam"],
    "killjoy": ["alarmbot", "turret", "nanoswarm"],
    "vyse": ["razorvine", "arc-rose", "shear"],
    "chamber": ["trademark"],
    "deadlock": ["sonic-sensor", "barrier-mesh"],
    "sage": ["barrier-orb", "slow-orb"],
    "tejo": ["special-delivery", "guided-salvo"],
    "harbor": ["cove", "cascade"],
    "sova": ["recon-bolt", "owl-drone", "shock-bolt"],
    "fade": ["haunt", "prowler"],
    "omen": ["dark-cover", "paranoia"],
    "brimstone": ["sky-smoke", "incendiary"],
    "viper": ["toxic-screen", "snake-bite"],
    "jett": ["cloudburst"],
    "clove": ["ruse"],
    "astra": ["nebula-dissipate", "gravity-well"],
    "neon": ["fast-lane"],
    "breach": ["fault-line", "flashpoint"],
    "raze": ["paint-shells", "boom-bot"],
    "kay/o": ["flash-drive", "frag-ment"],
    "skye": ["guiding-light"],
    "gekko": ["dizzy", "mosh-pit"],
    "phoenix": ["curveball", "blaze"],
    "yoru": ["blindside"],
    "reyna": ["leer"],
}

ABILITIES = {
    "trapwire": ("Trapwire", "cypher", "setup"), "cyber-cage": ("Cyber Cage", "cypher", "setup"),
    "alarmbot": ("Alarmbot", "killjoy", "setup"), "turret": ("Turret", "killjoy", "setup"),
    "arc-rose": ("Arc Rose", "vyse", "setup"), "shear": ("Shear", "vyse", "setup"),
    "razorvine": ("Razorvine", "vyse", "setup"), "trademark": ("Trademark", "chamber", "setup"),
    "sonic-sensor": ("Sonic Sensor", "deadlock", "setup"), "barrier-mesh": ("Barrier Mesh", "deadlock", "setup"),
    "gravnet": ("GravNet", "deadlock", "setup"), "barrier-orb": ("Barrier Orb", "sage", "setup"),
    "slow-orb": ("Slow Orb", "sage", "setup"), "rendezvous": ("Rendezvous", "chamber", "setup"),
    "special-delivery": ("Special Delivery", "tejo", "setup"), "cove": ("Cove", "harbor", "setup"),
    "cascade": ("Cascade", "harbor", "setup"), "high-tide": ("High Tide", "harbor", "setup"),
    "recon-bolt": ("Recon Bolt", "sova", "recon"), "owl-drone": ("Owl Drone", "sova", "recon"),
    "haunt": ("Haunt", "fade", "recon"), "prowler": ("Prowler", "fade", "recon"),
    "stealth-drone": ("Stealth Drone", "tejo", "recon"),
    "dark-cover": ("Dark Cover", "omen", "smoke"), "sky-smoke": ("Sky Smoke", "brimstone", "smoke"),
    "toxic-screen": ("Toxic Screen", "viper", "smoke"), "poison-cloud": ("Poison Cloud", "viper", "smoke"),
    "cloudburst": ("Cloudburst", "jett", "smoke"), "ruse": ("Ruse", "clove", "smoke"),
    "nebula-dissipate": ("Nebula", "astra", "smoke"), "fast-lane": ("Fast Lane", "neon", "smoke"),
    "viper's-pit": ("Viper's Pit", "viper", "smoke"),
    "nanoswarm": ("Nanoswarm", "killjoy", "damage"), "snake-bite": ("Snake Bite", "viper", "damage"),
    "incendiary": ("Incendiary", "brimstone", "damage"), "shock-bolt": ("Shock Bolt", "sova", "damage"),
    "aftershock": ("Aftershock", "breach", "damage"), "paint-shells": ("Paint Shells", "raze", "damage"),
    "boom-bot": ("Boom Bot", "raze", "damage"), "frag-ment": ("Frag/Ment", "kay/o", "damage"),
    "mosh-pit": ("Mosh Pit", "gekko", "damage"), "gravity-well": ("Gravity Well", "astra", "damage"),
    "fault-line": ("Fault Line", "breach", "damage"),
    "paranoia": ("Paranoia", "omen", "flash"), "flashpoint": ("Flashpoint", "breach", "flash"),
    "flash-drive": ("Flash Drive", "kay/o", "flash"), "guiding-light": ("Guiding Light", "skye", "flash"),
    "curveball": ("Curveball", "phoenix", "flash"), "blindside": ("Blindside", "yoru", "flash"),
    "blaze": ("Blaze", "phoenix", "flash"), "dizzy": ("Dizzy", "gekko", "flash"), "leer": ("Leer", "reyna", "flash"),
}

AGENT_NAMES = {
    "kay/o": "KAY/O", "killjoy": "Killjoy", "vyse": "Vyse", "chamber": "Chamber", "deadlock": "Deadlock",
    "sage": "Sage", "tejo": "Tejo", "harbor": "Harbor", "sova": "Sova", "fade": "Fade", "omen": "Omen",
    "brimstone": "Brimstone", "viper": "Viper", "jett": "Jett", "clove": "Clove", "astra": "Astra",
    "neon": "Neon", "breach": "Breach", "raze": "Raze", "skye": "Skye", "gekko": "Gekko", "phoenix": "Phoenix",
    "yoru": "Yoru", "reyna": "Reyna", "cypher": "Cypher",
}

COMPS = {
    ("Cirrus Nine", "icebox"): ["killjoy", "sova", "omen", "jett", "viper"],
    ("Cirrus Nine", "ascent"): ["killjoy", "sova", "omen", "jett", "raze"],
    ("Cirrus Nine", "haven"): ["killjoy", "sova", "omen", "jett", "raze"],
    ("Cirrus Nine", "lotus"): ["killjoy", "sova", "omen", "jett", "viper"],
    ("Cirrus Nine", "split"): ["killjoy", "sova", "omen", "jett", "raze"],
    ("Meridian", "haven"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Meridian", "ascent"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Meridian", "icebox"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Meridian", "lotus"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Meridian", "split"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Kestrel Esports", "ascent"): ["vyse", "sova", "omen", "jett", "raze"],
    ("Kestrel Esports", "haven"): ["vyse", "sova", "omen", "jett", "raze"],
    ("Kestrel Esports", "icebox"): ["vyse", "sova", "omen", "jett", "raze"],
    ("Kestrel Esports", "lotus"): ["vyse", "sova", "omen", "jett", "raze"],
    ("Kestrel Esports", "split"): ["vyse", "sova", "omen", "jett", "raze"],
    ("Vanta Core", "lotus"): ["killjoy", "viper", "fade", "omen", "jett"],
    ("Vanta Core", "ascent"): ["killjoy", "viper", "fade", "omen", "jett"],
    ("Vanta Core", "haven"): ["killjoy", "viper", "fade", "omen", "jett"],
    ("Vanta Core", "icebox"): ["killjoy", "viper", "fade", "omen", "jett"],
    ("Vanta Core", "split"): ["killjoy", "viper", "fade", "omen", "jett"],
    ("Aurora Vale", "haven"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Aurora Vale", "ascent"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Aurora Vale", "icebox"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Aurora Vale", "lotus"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Aurora Vale", "split"): ["cypher", "killjoy", "omen", "sova", "raze"],
    ("Helio Five", "split"): ["vyse", "killjoy", "omen", "sova", "raze"],
    ("Helio Five", "ascent"): ["vyse", "killjoy", "omen", "sova", "raze"],
    ("Helio Five", "haven"): ["vyse", "killjoy", "omen", "sova", "raze"],
    ("Helio Five", "icebox"): ["vyse", "killjoy", "omen", "sova", "raze"],
    ("Helio Five", "lotus"): ["vyse", "killjoy", "omen", "sova", "raze"],
}

# Designed tendencies: (team, map, side 1=def/0=atk) -> ability -> (use prob, [(callout, weight)])
PLANS = {
    ("Meridian", "haven", 1): {
        "trapwire": (0.96, [("C Site", 0.74), ("C Garage", 0.13), ("B Site", 0.08), ("C Link", 0.05)]),
        "cyber-cage": (0.80, [("C Site", 0.50), ("C Long", 0.30), ("A Site", 0.20)]),
        "alarmbot": (0.70, [("B Site", 0.50), ("C Garage", 0.30), ("A Site", 0.20)]),
        "recon-bolt": (0.60, [("C Long", 0.50), ("A Long", 0.30), ("Mid Courtyard", 0.20)]),
        "dark-cover": (0.65, [("Mid Window", 0.50), ("C Site", 0.30), ("B Site", 0.20)]),
    },
    ("Meridian", "haven", 0): {
        "dark-cover": (0.85, [("A Long", 0.45), ("C Long", 0.30), ("Mid Courtyard", 0.25)]),
        "recon-bolt": (0.78, [("A Long", 0.50), ("C Long", 0.30), ("A Site", 0.20)]),
        "paint-shells": (0.55, [("A Site", 0.60), ("C Site", 0.40)]),
    },
    ("Kestrel Esports", "ascent", 1): {
        "razorvine": (0.92, [("B Site", 0.62), ("A Site", 0.22), ("Mid Market", 0.16)]),
        "arc-rose": (0.85, [("B Main", 0.50), ("A Main", 0.30), ("Mid Market", 0.20)]),
        "recon-bolt": (0.65, [("B Site", 0.40), ("A Site", 0.35), ("Mid Catwalk", 0.25)]),
        "dark-cover": (0.70, [("Mid Market", 0.50), ("B Site", 0.30), ("A Site", 0.20)]),
    },
    ("Kestrel Esports", "ascent", 0): {
        "dark-cover": (0.85, [("B Main", 0.40), ("A Main", 0.35), ("Mid Catwalk", 0.25)]),
        "recon-bolt": (0.80, [("A Site", 0.50), ("B Site", 0.30), ("Mid Market", 0.20)]),
    },
    ("Vanta Core", "lotus", 1): {
        "turret": (0.95, [("C Link", 0.62), ("B Main", 0.16), ("A Site", 0.13), ("C Main", 0.09)]),
        "alarmbot": (0.80, [("C Link", 0.45), ("B Site", 0.30), ("A Site", 0.25)]),
        "toxic-screen": (0.70, [("C Main", 0.45), ("A Main", 0.35), ("B Main", 0.20)]),
        "haunt": (0.72, [("A Main", 0.40), ("B Main", 0.30), ("C Main", 0.30)]),
        "dark-cover": (0.68, [("C Link", 0.40), ("A Site", 0.35), ("B Site", 0.25)]),
    },
    ("Vanta Core", "lotus", 0): {
        "dark-cover": (0.82, [("C Main", 0.50), ("A Main", 0.30), ("B Main", 0.20)]),
        "haunt": (0.78, [("A Site", 0.40), ("C Site", 0.35), ("B Site", 0.25)]),
        "snake-bite": (0.50, [("C Site", 0.50), ("A Site", 0.50)]),
    },
    ("Cirrus Nine", "icebox", 1): {
        "turret": (0.96, [("Mid Boiler", 0.82), ("B Kitchen", 0.10), ("A Site", 0.08)]),
        "alarmbot": (0.84, [("Mid Boiler", 0.50), ("A Site", 0.30), ("B Site", 0.20)]),
        "recon-bolt": (0.66, [("A Belt", 0.40), ("Mid Boiler", 0.30), ("B Green", 0.30)]),
        "dark-cover": (0.74, [("B Green", 0.40), ("Mid Boiler", 0.30), ("A Site", 0.30)]),
        "toxic-screen": (0.60, [("Mid Boiler", 0.50), ("B Hall", 0.30), ("A Belt", 0.20)]),
    },
    ("Cirrus Nine", "icebox", 0): {
        "dark-cover": (0.85, [("A Belt", 0.45), ("Mid Blue", 0.30), ("B Green", 0.25)]),
        "recon-bolt": (0.80, [("A Site", 0.45), ("B Site", 0.35), ("Mid Boiler", 0.20)]),
    },
    ("Aurora Vale", "haven", 1): {
        "trapwire": (0.94, [("B Site", 0.62), ("C Garage", 0.16), ("A Site", 0.14), ("C Site", 0.08)]),
        "cyber-cage": (0.78, [("B Site", 0.50), ("C Site", 0.30), ("A Site", 0.20)]),
        "alarmbot": (0.70, [("A Site", 0.45), ("C Site", 0.30), ("B Site", 0.25)]),
        "recon-bolt": (0.60, [("B Site", 0.40), ("A Long", 0.30), ("C Long", 0.30)]),
    },
    ("Aurora Vale", "haven", 0): {
        "dark-cover": (0.80, [("C Long", 0.45), ("A Long", 0.35), ("Mid Courtyard", 0.20)]),
        "recon-bolt": (0.75, [("C Site", 0.50), ("A Site", 0.30), ("C Long", 0.20)]),
    },
    ("Helio Five", "split", 1): {
        "arc-rose": (0.88, [("A Ramps", 0.60), ("B Tower", 0.22), ("Mid Vent", 0.18)]),
        "razorvine": (0.80, [("A Ramps", 0.50), ("B Garage", 0.30), ("A Site", 0.20)]),
        "turret": (0.82, [("B Site", 0.50), ("A Site", 0.30), ("Mid Mail", 0.20)]),
        "alarmbot": (0.70, [("B Site", 0.50), ("A Site", 0.50)]),
        "recon-bolt": (0.65, [("A Main", 0.45), ("B Main", 0.30), ("Mid Vent", 0.25)]),
    },
    ("Helio Five", "split", 0): {
        "dark-cover": (0.80, [("A Main", 0.50), ("B Main", 0.30), ("Mid Vent", 0.20)]),
        "recon-bolt": (0.70, [("A Site", 0.50), ("B Site", 0.30), ("A Main", 0.20)]),
    },
}

OP_PLANS = {
    ("Kestrel Esports", "ascent", 1): {"share": 0.36, "carriers": [("Nero", 0.62), ("Rook", 0.38)], "early": 0.68, "zones": ["Mid Catwalk", "B Main", "A Main"]},
    ("Cirrus Nine", "icebox", 1): {"share": 0.32, "carriers": [("Aster", 0.70), ("Brisk", 0.30)], "early": 0.55, "zones": ["A Site", "A Belt", "Mid Boiler"]},
    ("Vanta Core", "lotus", 1): {"share": 0.09, "carriers": [("Taro", 0.60), ("Wren", 0.40)], "early": 0.30, "zones": ["C Link", "A Main"]},
    ("Meridian", "haven", 1): {"share": 0.22, "carriers": [("Hazel", 0.55), ("Koda", 0.45)], "early": 0.40, "zones": ["C Long", "A Long", "B Site"]},
    ("Aurora Vale", "haven", 1): {"share": 0.18, "carriers": [("Alba", 0.60), ("Cyra", 0.40)], "early": 0.35, "zones": ["B Site", "C Long"]},
    ("Helio Five", "split", 1): {"share": 0.28, "carriers": [("Gale", 0.65), ("Juno", 0.35)], "early": 0.50, "zones": ["A Ramps", "B Site"]},
}


def callout_display(super_name: str, region: str) -> str:
    if super_name in ("Attacker Side", "Defender Side"):
        base = super_name.split()[0]
        return f"{base} Spawn" if region == "Spawn" else f"{base} {region}"
    return f"{super_name} {region}"


def weighted_choice(rng, pairs):
    r = rng.random()
    acc = 0.0
    for item, w in pairs:
        acc += w
        if r <= acc:
            return item
    return pairs[-1][0]


def build_demo(live_meta_path: pathlib.Path):
    rng = random.Random(20261220)
    live_meta = json.loads(live_meta_path.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))["meta"] if live_meta_path.exists() else {}
    live_maps = {m["id"]: m for m in live_meta.get("maps", [])}

    agent_ids = sorted(set(a for comp in COMPS.values() for a in comp))
    agents_out = [{"id": a, "n": AGENT_NAMES.get(a, a.title())} for a in agent_ids]
    agent_idx = {a["id"]: i for i, a in enumerate(agents_out)}

    ab_out = [{"id": k, "n": v[0], "a": v[1], "c": v[2]} for k, v in ABILITIES.items()]
    ab_idx = {a["id"]: i for i, a in enumerate(ab_out)}

    # maps + callouts
    maps_out = []
    map_idx = {}
    for mi, mid in enumerate(MAPS):
        map_idx[mid] = mi
        cs = []
        for c in CALL[mid]["callouts"]:
            u, v = world_to_uv(mid, c["x"], c["y"])
            cs.append({"n": callout_display(c["super"], c["region"]), "s": c["super"], "r": c["region"],
                       "u": int(round(u * 1000)), "v": int(round(v * 1000)), "x": c["x"], "y": c["y"]})
        lm = live_maps.get(mid)
        if lm:
            plate, view = lm["plate"], lm["view"]
        else:
            plate = "data:image/png;base64," + base64.b64encode((ROOT / "web" / "plates" / f"{mid}.png").read_bytes()).decode()
            view = [40, 40, 960, 960]
        maps_out.append({"id": mid, "name": mid.title(), "view": view, "plate": plate, "callouts": cs, "games": 0})
    callout_lookup = {m["id"]: {c["n"]: c for c in m["callouts"]} for m in maps_out}

    def cs_index(m, name):
        for i, c in enumerate(m["callouts"]):
            if c["n"] == name:
                return i
        return 0

    # players
    players = []
    player_idx = {}
    team_player_idx = []
    for ti, t in enumerate(TEAMS):
        idxs = []
        for nm in t["p"]:
            player_idx[nm] = len(players)
            players.append(nm)
            idxs.append(player_idx[nm])
        team_player_idx.append(idxs)

    # games: pairings per map
    pairs = [(0, 1), (2, 3), (4, 5), (1, 2), (3, 4), (5, 0), (0, 3), (1, 4), (1, 0), (3, 2), (5, 4), (2, 1)]
    date_base = "2026-01-"
    games = []
    rounds_rows = []
    cast_rows = []
    opk_rows = []
    op_holder_rows = []
    day = 4

    def comp_agents(team, mid):
        return COMPS[(team, mid)]

    def generic_plan(comp):
        # mild spread across site callouts for flavour
        cs = maps_out[map_idx[mid]]["callouts"]
        sites = [c["n"] for c in cs if c["r"] == "Site"] or [cs[0]["n"]]
        mids = [c["n"] for c in cs if c["s"] == "Mid"] or sites
        plan = {}
        for k, ag in enumerate(comp):
            abs_ = AGENT_ABILITIES.get(ag, [])[:1]
            for ab in abs_:
                if k == 0:
                    plan[ab] = (0.72, [(sites[0], 0.5), (sites[-1], 0.3), (mids[0], 0.2)])
                elif k == 1:
                    plan[ab] = (0.6, [(mids[0], 0.45), (sites[0], 0.35), (sites[-1], 0.2)])
        return plan

    for mid in MAPS:
        for pi, (a_i, b_i) in enumerate(pairs):
            t0, t1 = TEAMS[a_i], TEAMS[b_i]
            comp0, comp1 = comp_agents(t0["n"], mid), comp_agents(t1["n"], mid)
            ln = [team_player_idx[a_i], team_player_idx[b_i]]
            ag = [[agent_idx[a] for a in comp0], [agent_idx[a] for a in comp1]]
            n_rounds = rng.randint(20, 25)
            gi = len(games)
            start_def0 = rng.random() < 0.5
            g = {"i": gi, "s": f"9{100 + gi}", "e": "Demo Circuit — Split 1 2026", "d": f"{date_base}{day:02d}",
                 "m": map_idx[mid], "pa": 0, "t": [t0["n"], t1["n"]], "sc": [0, 0], "w": 0, "ln": ln, "ag": ag}
            games.append(g)
            maps_out[map_idx[mid]]["games"] += 1
            ts = 1770000000 + gi * 7000
            score = [0, 0]
            for rno in range(1, n_rounds + 1):
                half = rno <= 12
                def0 = start_def0 if half else (not start_def0)
                sd = 1 if def0 else 0
                # winner
                w = 0 if rng.random() < 0.5 else 1
                score[w] += 1
                # plant (70% chance, attacker plant)
                atk_i = 1 if def0 else 0
                plant_cols = [-1, -1, -1, -1]
                if rng.random() < 0.7:
                    cs = maps_out[map_idx[mid]]["callouts"]
                    sites = [i for i, c in enumerate(cs) if c["r"] == "Site"]
                    z = rng.choice(sites)
                    plant_cols = [int(cs[z]["u"] + rng.gauss(0, 12)), int(cs[z]["v"] + rng.gauss(0, 12)), z, atk_i]
                row = [gi, rno, sd, w, 0, 0, plant_cols[0], plant_cols[1], plant_cols[2], plant_cols[3], map_idx[mid], ts + rno * 110]
                rounds_rows.append(row)
                # casts per team
                for ti in (0, 1):
                    team = TEAMS[a_i] if ti == 0 else TEAMS[b_i]
                    comp = comp0 if ti == 0 else comp1
                    side = 1 if (def0 == (ti == 0)) else 0
                    plan = PLANS.get((team["n"], mid, side)) or generic_plan(comp)
                    for ab_id, (prob, zones) in plan.items():
                        if rng.random() > prob:
                            continue
                        ab_meta = ABILITIES.get(ab_id)
                        if not ab_meta:
                            continue
                        ag_id = ab_meta[1]
                        if ag_id not in comp:
                            continue
                        k = comp.index(ag_id)
                        player = ln[ti][k]
                        zname = weighted_choice(rng, zones)
                        c = callout_lookup[mid].get(zname)
                        if not c:
                            continue
                        u = max(5, min(995, int(c["u"] + rng.gauss(0, 14))))
                        v = max(5, min(995, int(c["v"] + rng.gauss(0, 14))))
                        cat = ab_meta[2]
                        if cat == "setup":
                            ph = 0 if rng.random() < 0.93 else 1
                            tsec = int(rng.uniform(1, 24)) if ph == 0 else int(rng.uniform(2, 18))
                        else:
                            ph = rng.choice([1, 1, 2, 3])
                            tsec = int(rng.uniform(2, 18)) if ph == 1 else int(rng.uniform(21, 39)) if ph == 2 else int(rng.uniform(41, 60))
                        cast_rows.append([gi, rno, player, ab_idx[ab_id], ph, tsec, u, v, rng.randint(0, 359), 0, cs_index(maps_out[map_idx[mid]], zname)])
                # operator
                for ti in (0, 1):
                    tname = t0["n"] if ti == 0 else t1["n"]
                    side = 1 if (def0 == (ti == 0)) else 0
                    op_plan = OP_PLANS.get((tname, mid, side))
                    if not op_plan:
                        if rng.random() < 0.11:
                            op_plan = {"share": 1.0, "carriers": [(TEAMS[a_i if ti == 0 else b_i]["p"][rng.randrange(5)], 1.0)], "early": 0.4,
                                       "zones": [c["n"] for c in maps_out[map_idx[mid]]["callouts"] if c["r"] == "Site"]}
                        else:
                            continue
                    if op_plan.get("share", 1.0) < 1.0 and rng.random() > op_plan["share"]:
                        continue
                    carrier = weighted_choice(rng, op_plan["carriers"])
                    pi_idx = player_idx.get(carrier)
                    if pi_idx is None:
                        continue
                    row[4 + ti] = 1
                    op_holder_rows.append([gi, rno, pi_idx, ti])
                    if rng.random() < 0.6:
                        zname = rng.choice(op_plan["zones"])
                        c = callout_lookup[mid][zname]
                        u = max(5, min(995, int(c["u"] + rng.gauss(0, 25))))
                        v = max(5, min(995, int(c["v"] + rng.gauss(0, 25))))
                        if rng.random() < op_plan["early"]:
                            tsec = int(rng.uniform(6, 19))
                        else:
                            tsec = int(rng.uniform(22, 44))
                        va = agent_idx[comp1[rng.randrange(5)]] if ti == 0 else agent_idx[comp0[rng.randrange(5)]]
                        opk_rows.append([gi, rno, pi_idx, tsec, u, v, cs_index(maps_out[map_idx[mid]], zname), 1 if rng.random() < 0.25 else 0, va])
            g["sc"] = score
            g["w"] = 0 if score[0] > score[1] else 1
            day = 4 + (day - 4 + 1) % 25

    # ---- team stats
    team_games = {t["n"]: 0 for t in TEAMS}
    team_rounds = {t["n"]: 0 for t in TEAMS}
    team_series = {t["n"]: set() for t in TEAMS}
    for g in games:
        for nm in g["t"]:
            team_games[nm] += 1
            team_series[nm].add(g["s"])
        for rr in rounds_rows:
            if rr[0] == g["i"]:
                team_rounds[g["t"][0]] += 1
                team_rounds[g["t"][1]] += 1
    teams_out = [{"id": str(900 + i), "n": t["n"], "g": t["g"], "games": team_games[t["n"]], "rounds": team_rounds[t["n"]],
                  "series": len(team_series[t["n"]]), "c9": t["c9"]} for i, t in enumerate(TEAMS)]
    teams_out.sort(key=lambda t: [x["n"] for x in TEAMS].index(t["n"]))

    meta = {
        "key": "demo", "kind": "demo", "title": "Synthetic demo dataset",
        "subtitle": "Simulated 2026 demo circuit — 6 fictional teams · 5 maps",
        "builtAt": "2026-12-21T00:00:00+0900",
        "counts": {"series": len({g["s"] for g in games}), "games": len(games), "rounds": len(rounds_rows), "casts": len(cast_rows), "opKills": len(opk_rows)},
        "teams": teams_out, "maps": maps_out, "agents": agents_out, "abilities": ab_out, "patches": ["12.04"],
        "categories": ["setup", "recon", "smoke", "damage", "flash"],
        "defaults": {
            "utility": {"team": "Meridian", "map": "haven", "side": 1, "ability": "trapwire"},
            "self": {"team": "Cirrus Nine", "map": "icebox", "side": 1, "ability": "turret"},
        },
    }
    return {
        "meta": meta, "players": players, "games": games,
        "rounds": {"c": ["g", "r", "sd", "w", "op0", "op1", "pu", "pv", "pz", "pt", "m", "ts"], "rows": rounds_rows},
        "opHolders": {"c": ["g", "r", "p", "t"], "rows": op_holder_rows},
        "casts": {"c": ["g", "r", "p", "a", "ph", "t", "u", "v", "d", "q", "z"], "rows": cast_rows},
        "opKills": {"c": ["g", "r", "p", "t", "u", "v", "z", "f", "va"], "rows": opk_rows},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "web" / "demo-data.js"))
    ap.add_argument("--live-meta", default=str(ROOT / "web" / "live-data.js"))
    args = ap.parse_args()
    ds = build_demo(pathlib.Path(args.live_meta))
    out = pathlib.Path(args.out)
    with open(out, "w", encoding="utf-8") as fh:
        fh.write("window.SKYWATCH_DEMO=")
        json.dump(ds, fh, separators=(",", ":"))
        fh.write(";\n")
    print("demo dataset:", ds["meta"]["counts"], "size MB", round(out.stat().st_size / 1e6, 2))


if __name__ == "__main__":
    main()
