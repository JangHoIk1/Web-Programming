# Methodology

Skywatch answers one coaching question at a time, and every answer ships with its sample size:
*“What does this opponent actually do on this map and side — and how sure are we?”*

## 1. Data used

| Piece | Source | What Skywatch reads |
| --- | --- | --- |
| Series index | `val/series.csv` | 337 VALORANT series: VCT Americas 2025 (Kickoff, Stage 1, Stage 2), VALORANT Masters Toronto 2025, Game Changers NA 2025–26 (Splits 1–2, Kickoff 2026), Game Changers Championship 2025 → **835 maps**, **17,384 rounds** |
| Event feed | `val/events_<series>_grid.jsonl.zst` | round freeze start/end, side per round, `team-won-round`, bomb plants, `player-killed-player` + weapon, full-state player loadouts (post-buy inventory) |
| Ability supplement | `val-ability-supplements/<series>.jsonl.zst` | caster position / aim view / velocity per cast (`interpolated`), quality flags, in-grid flag |
| Meta | `meta/games.csv`, `rosters.csv`, `players.csv`, `teams.csv` | game → map, patch, teams, score, winner; per-game lineup (agent per player, team) |
| Callouts | `skywatch/callouts.json` (valorant-api.com) | official callout names in world coordinates + minimap transform per map |

Only VALORANT is ingested here; the same schema could be applied to the LoL feed. The data never
leaves the machine: `STL_DATA_DIR` points at a local clone, `data/` and `web/live-data.js` are
git-ignored, and the public demo runs on a synthetic generator (`scripts/build_demo.py`).

## 2. From feed to round-level facts (`skywatch/ingest.py`)

1. **Round timeline per game.** `round-started-freezetime` opens a round (time, side per team,
   round number); `round-ended-freezetime` closes the buy phase; the next freeze start (or
   `game-ended-round`) closes the window. Because `seriesState.games` lists every game of a series,
   the current game is resolved from the meta start times rather than `games[0]`.
2. **Round assignment of casts.** A cast is assigned to the latest round that had started. If a cast
   occurs after the round was decided (`team-won-round`) but before the next freeze (i.e. a
   between-rounds utility, often `in_grid: false` in the supplement), it belongs to the **next**
   round's setup. This captures the pre-round placement utility that defines a defensive setup.
3. **Phase.** `setup` = inside the buy phase (freeze time); otherwise seconds after barrier drop are
   bucketed `0–20`, `20–40`, `40+`.
4. **Position & aim.** `interpolated.position` / `interpolated.view` from the supplement. For
   `gap_exceeded` records the supplement README says not to use the interpolated value — Skywatch
   uses the closer raw frame (`frame_before` / `frame_after`, smallest `|offset_ms|`).
5. **Agent & side.** Agent comes from the per-game roster (`meta/rosters.csv`), side from that
   round's `round-started-freezetime` side assignment (teams swap at halftime; rosters only describe
   the lineup).
6. **Operator.** Round-level *Operator presence* is the post-buy loadout: the latest full-state
   inventory snapshot in the round before that round's first kill. Operator kills are
   `player-killed-player` events whose `weaponKills` key is `operator`.
7. **Quality.** Cast quality is stored per cast (`ok`, `gap_exceeded`, `missing_after`,
   `missing_before`). Note: VCT Americas 2025 feeds have 1 Hz movement samples (looser 1.2 s quality
   window), so positions there are coarser than the 5 Hz 2026 Game Changers feeds — the board shows
   the same data with that caveat, and a coach reading a percentage close to the line can open the
   evidence rounds.

## 3. Zones & callouts

* Every map carries the official callout coordinates from valorant-api.com (21–28 callouts per map).
* A position is labelled by its **nearest callout** in world coordinates (same centimetre scale as
  GRID positions; verified: Haven callout *A Site* (6309, −9226) sits inside the GRID map bounds and
  the median cast-to-callout distance on Haven is ≈ 7 m).
* Display names follow the in-game convention (`A Site`, `Mid Market`, `C Long`, `Defender Spawn`).
* **Landing locations are not in GRID.** As the Submission Specifics note, exact landing
  reconstruction is not required. Skywatch therefore plots the *caster position* and the *aim
  direction* (the aim tick) for each cast; for placeable utility (Trapwire, Alarmbot, Turret,
  Trademark, Arc Rose, …) the caster stands at the setup spot, so the map shows the setup itself.

## 4. Metrics

| Metric | Definition |
| --- | --- |
| **Rounds covered** (headline) | distinct rounds in which the selected team cast the selected ability in the selected zone(s), with the current team / map / side / patch / player / phase filters |
| **Agent rounds** (denominator) | rounds on that map and side in which the team's lineup included the ability's agent (from `meta/rosters.csv`) |
| **Share %** | rounds covered ÷ agent rounds. A round can only be credited once per zone, so double-casting inside a round cannot inflate a tendency |
| **Confidence** | `HIGH` = ≥ 18 agent rounds and share ≥ 55%; `MEDIUM` = ≥ 8 agent rounds; otherwise `LOW` |
| **Operator round share** | rounds with an Operator in the post-buy loadout ÷ rounds on that map/side |
| **Primary carrier** | player with the most Operator rounds; share = carrier rounds ÷ Operator rounds |
| **Kill timing** | seconds after barrier drop at the killing blow; histogram buckets 0–10/10–20/20–30/30–40/40+ |
| **Kill depth** | projection of the kill position on the Defender Spawn → Attacker Spawn axis (callout coordinates), 0 = defender spawn, 1 = attacker spawn; for attack-side kills the axis is reversed |

## 5. Insight & counter-strat generation

The sentence and the **How to play it** bullets are generated client-side (`web/app.js`) from the
aggregated numbers with a deterministic rule set and an ability-specific counter library:

1. **Headline**: `{team} {verb} {ability} at {top zone}` (setup → *anchors*, smoke → *sets*, …).
2. **Claim**: rounds covered / agent rounds (share %), casts, games, and the second-most common zone.
3. **Counter bullets**:
   * two lines from the counter library for that ability (how to break/clear that utility at that
     zone, how to bait it);
   * a **weak-side / secondary-read** line driven by the data: if the remaining rounds are ≤ 25% of
     agent rounds, point at the least-used zone; otherwise point at the second zone;
   * a zone-kind note (site / main entrance / mid) when it applies.
4. **Self-scout** uses the same numbers with "how to break your own tell" templates (repeat rate,
   least-used alternative, pairing with a rotate).

Anti-strat text is advisory and always shown next to the evidence so a coach can verify it against
the listed rounds. It is not an automated play-caller.

## 6. Map plates (no Riot artwork)

Each map silhouette is rendered from the same feed: a 512² occupancy grid is filled from every
full-state player position (plus cast, kill and plant positions), smoothed, thresholded and shaded
by density; a brighter rim is added. Coordinates use the valorant-api minimap transform
(`u = y·xMultiplier + xScalarToAdd`, `v = x·yMultiplier + yScalarToAdd`). The result is an original,
data-derived radar plate — recognisable as the map because players walked there.

## 7. Known limitations

* Callout zones are nearest-callout Voronoi regions, not painted polygons: a cast on the border
  between two callouts is attributed to the closer name.
* GRID positions are 2D and sampled from movement frames; the 1 Hz VCT Americas 2025 series are less
  precise than 5 Hz series.
* No map has data for every team/patch; the UI reports the actual games/series behind each number
  and falls back gracefully when a filter combination is empty.
* The public demo is synthetic and says so in the header; only a local run against the GRID clone
  shows real scouting.
* Team names are canonicalised from `meta/teams.csv` (broadcast suffixes like `LOUD (1)` stripped).
