# Skywatch — VALORANT scouting desk

**Scout the setup. Break the site.**

Skywatch turns the official **GRID** esports telemetry into coach-ready VALORANT scouting:
where an opponent actually places their utility (trapwires, turrets, cages, walls, smokes),
how they hold the Operator, and what to do about it — with the sample size behind every claim.

Built for **Cloud9 × JetBrains: Sky's The Limit 2026** — Category 1 (VAL/GC):
*VALORANT Tactical Scouting, Utility Placement & Operator Profiler* — with **PyCharm** (JetBrains)
as the development environment.

![Utility board — G2 Esports · Ascent · Defense · Razorvine](docs/screenshots/01-utility-g2-ascent.png)

---

## What it does

| View | What a coach gets |
| --- | --- |
| **Utility board** | Pick an opponent, map, side, patch, phase and utility. The board draws every cast at the position and aim direction from the GRID ability supplement, a density heatmap, and the named callout zones ranked by **rounds covered**. The insight card states the tendency in one sentence with its evidence (e.g. *66 of 103 defense rounds with Vyse — 64% — put Razorvine in B Site*), generates counter-strat bullets, and lists the exact rounds (series, map, round, player) to VOD-review. |
| **Operator profiler** | Operator round share (from post-buy loadout snapshots), the primary carrier, Operator kills, kill timing histogram, kill-spot heatmap, kill depth (% of the way toward the enemy spawn) and a per-player table. |
| **Self-scout** | The same engine pointed at Cloud9 (or Cloud9 GC): your most repeatable setups, ranked by predictability, with concrete ways to break your own tell. |

Filters: **team · map · side (defense / attack) · patch · phase (setup / 0–20s / 20–40s / 40s+) · player**.
Click any zone ring, zone tab or evidence round to highlight it; **Copy report** exports the current scout as Markdown.

### Findings that came out of the real data

Captured from the local GRID build (337 VALORANT series, 835 maps, 17,384 rounds):

| Scout | Finding | Evidence |
| --- | --- | --- |
| G2 Esports · Ascent · defense · Vyse | **Razorvine anchors B Site — 64% of Vyse rounds** | 66 / 103 rounds · 115 casts · 12 games |
| KRÜ Esports · Haven · defense · Cypher | **Cyber Cage at C Site — 72%** | 64 / 89 rounds · 96 casts · 9 games |
| Cloud9 · Icebox · defense · Killjoy | **Turret at Mid Boiler — 86%** (self-scout: your own tell) | 44 / 51 rounds · 45 casts · 4 games |
| NRG · Ascent · defense · Operator | **mada carries 100% of Op rounds (14/36, 39%)** | 12 Op kills · median 42s · depth 36% toward attacker spawn |

![Operator profiler — NRG · Ascent · Defense](docs/screenshots/03-operator-nrg-ascent.png)

---

## How it works

```
GRID starter clone (STL_DATA_DIR, never committed)
   ├─ val/events_<series>_grid.jsonl.zst      event feed  ──► round timeline, sides, plants,
   ├─ val-ability-supplements/<series>.jsonl.zst             post-buy loadouts, kills + weapons
   └─ meta/*.csv                               rosters, maps, patches, team/player names
                         │
                 skywatch/ingest.py  (streams zstd JSONL → round-level facts, parallel cache)
                         │
                 skywatch/build_live.py  (quantised columnar dataset, map plates, callouts)
                         │
                 web/  (static app: canvas board, insight engine, operator profiler)
```

* **Positions & aim come from the GRID ability supplement** (`interpolated.position` / `view`).
  For `gap_exceeded` records (caster died right after casting) Skywatch uses the closer raw frame
  instead of the interpolated value, as the supplement README instructs.
* **Rounds and sides** are reconstructed from `round-started-freezetime` / `round-ended-freezetime`
  / `team-won-round` events; a cast between rounds belongs to the next round's setup.
* **Round coverage, not cast count**, is the headline metric: a zone is credited per round, so a
  player double-casting in one round cannot inflate a tendency, and the denominator is the number of
  rounds in which the team actually had that agent on that side (from `meta/rosters.csv`).
* **Operator rounds** come from the last full-state player inventory before the round's first kill
  (the post-buy loadout); Operator kills come from `player-killed-player` with weapon `operator`.
* **Zones / callouts** are official VALORANT callout coordinates (valorant-api.com); any position
  is labelled with its nearest callout. Spawn callouts are used to compute kill depth.
* **Map plates are data-derived.** Every map image is drawn from where players actually stood in
  the feeds (full-state positions, cast positions, kill positions, bomb plants) projected into the
  official minimap coordinate space. **No Riot artwork or minimap textures are used.**

Full detail: [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) · JetBrains tooling:
[`docs/TOOLING.md`](docs/TOOLING.md) · AI workflow story: [`docs/AI_SHOWCASE.md`](docs/AI_SHOWCASE.md)

---

## Live demo (synthetic demo data)

**Public demo:** https://janghoik1.github.io/JangHoIk1/skywatch/  
**Demo video (2:52, YouTube):** https://youtu.be/zEjvgo95HBg

The GRID data licence forbids redistributing the data or datasets derived from it, so the public
site runs the **exact same app** on a small **synthetic demo dataset** (fictional teams and
simulated rounds, clearly labelled `DEMO DATA · SIMULATED` in the header). The demo exercises every
screen — utility board, operator profiler, self-scout, filters, copy report.

Run locally with the **real GRID data** (what the screenshots and video show):

```bash
# 1. Clone the official GRID starter repo NEXT TO this project (never inside it)
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
# (the VALORANT series used here: VCT Americas 2025, Masters Toronto, Game Changers NA 2025–26, GC Championship 2025)

# 2. Install Python deps (Python 3.12+)
pip install zstandard numpy pillow pytest

# 3. Build the local cache + dataset (≈2 minutes with 8 workers)
export STL_DATA_DIR=../stl-hackathon-2026-grid-starter
python -m skywatch.cache_cli --workers 8          # data/cache/<series>.json.gz
python -m skywatch.build_live --data $STL_DATA_DIR --out web/live-data.js --plates-dir web/plates

# 4. Open web/index.html in a browser (it prefers live-data.js when present)
```

Or run from one entry point: `python scripts/build_live_all.py --data $STL_DATA_DIR --workers 8`
(cache → dataset → plates → tests).

Without `live-data.js` the same page falls back to `web/demo-data.js` (rebuild it with
`python scripts/build_demo.py`).

---

## Repository layout

```
skywatch/
├── skywatch/               Python package
│   ├── source.py           local GRID clone access (STL_DATA_DIR), zstd JSONL streaming
│   ├── ingest.py           series → rounds / casts / kills / loadout facts
│   ├── cache.py            parallel, resumable extraction to data/cache (git-ignored)
│   ├── catalog.py          curated ability catalog (54 scouting abilities × 5 categories)
│   ├── plate.py            data-derived map plates (occupancy → PNG + view box)
│   ├── callouts.json       official map callouts & minimap transforms (valorant-api.com)
│   ├── build_live.py       quantised columnar web dataset (live-data.js, git-ignored)
│   ├── make_plates.py      plate CLI (full-state presence pass)
│   └── presence.py         full-state occupancy collector
├── scripts/
│   ├── build_demo.py       synthetic demo dataset generator (public site)
│   └── build_live_all.py   one-shot live pipeline
├── web/                    the product (static, no build step, no network at runtime)
│   ├── index.html · styles.css · app.js
│   ├── demo-data.js        synthetic dataset (committed)
│   ├── live-data.js        GRID-derived dataset (git-ignored — never commit)
│   └── plates/             data-derived map silhouettes (charts)
├── tests/                  pytest (ingest logic, callouts, plates, demo dataset consistency)
├── tools/inspection-profile.xml   PyCharm inspection profile used
├── docs/                   methodology, tooling, AI showcase, screenshots, inspection report
└── LICENSE                 MIT (code); GRID data stays under its own licence
```

---

## Data licence & responsible use

* The GRID starter data is **proprietary** and licensed only for building this hackathon project.
  It is **not** in this repository. `STL_DATA_DIR` points at a separate local clone;
  `.gitignore` blocks `.zst`, `.jsonl`, `data/` and `web/live-data.js`.
* The public site ships only the synthetic demo dataset. Screenshots and the demo video show
  aggregate outputs from the real data, which the licence permits for judges and demos.
* Map callout names/coordinates: [valorant-api.com](https://valorant-api.com) (community API).
  VALORANT is a trademark of Riot Games, Inc. This project is not endorsed by Riot Games.

## Tests

```bash
STL_DATA_DIR=../stl-hackathon-2026-grid-starter python -m pytest -q   # 9 tests
```

PyCharm 2025.3 Community inspected the project headlessly with
`tools/inspection-profile.xml`; the report is in `docs/evidence/pycharm-inspection/` and
summarised in [`docs/TOOLING.md`](docs/TOOLING.md).
