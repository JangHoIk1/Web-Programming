"""Turn one GRID series (event feed + ability supplement) into round-level facts.

Facts are deliberately small, de-identified, analytics-ready records:
  * rounds  - one per round: map, patch, sides, timing, winner, plant, Operator holders
  * casts   - one per ability cast with position / aim from the supplement
  * kills   - one per kill with weapon, time in round and killer position

Nothing here writes to the project tree; callers decide where derived data goes.
"""
from __future__ import annotations

import bisect
import pathlib
from datetime import datetime

from .source import DataSource, read_jsonl_zst

# Weapons tracked for the Operator Profiler.
OP_WEAPON = "operator"
IGNORED_ITEMS = {"melee"}

FREEZE_FALLBACK_S = 30.0


def parse_ts(iso: str) -> float:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()


def _game_id_of(event: dict) -> str | None:
    ss = event.get("seriesState") or {}
    games = ss.get("games") or []
    if games and games[0].get("id"):
        return games[0]["id"]
    act = event.get("actor") or {}
    st = act.get("state") or {}
    if act.get("type") == "game" and act.get("id"):
        return act["id"]
    if st.get("type") == "game" and st.get("id"):
        return st["id"]
    return None


def _pos(state: dict | None):
    if not state:
        return None
    for key in ("game", "round"):
        box = state.get(key)
        if isinstance(box, dict) and box.get("position"):
            p = box["position"]
            return float(p["x"]), float(p["y"])
    if state.get("position"):
        p = state["position"]
        return float(p["x"]), float(p["y"])
    return None


def _inventory_operators(series_state: dict, game_id: str | None = None) -> dict[str, list[str]]:
    """player_id -> [weapon ids] for players holding an Operator in a full state.

    seriesState.games lists every game of the series, so pick the game that
    matches ``game_id`` (the last game is the most recent one).
    """
    out: dict[str, list[str]] = {}
    games = (series_state or {}).get("games") or []
    if not games:
        return out
    game = next((g for g in games if g.get("id") == game_id), None)
    if game is None:
        game = games[-1]
    for team in game.get("teams") or []:
        for pl in team.get("players") or []:
            inv = pl.get("inventory") or {}
            items = [
                it.get("id")
                for it in inv.get("items") or []
                if it.get("id") and it.get("id") not in IGNORED_ITEMS
            ]
            if OP_WEAPON in items:
                out.setdefault(pl["id"], []).extend([w for w in items if w == OP_WEAPON])
    return out


def _nearest_frame(cast: dict):
    """Position + aim for a cast.  For gap_exceeded, use the closer raw frame."""
    interp = cast.get("interpolated") or {}
    quality = cast.get("quality") or ""
    if interp.get("position") and quality != "gap_exceeded":
        v = interp.get("view") or {}
        return (
            float(interp["position"]["x"]),
            float(interp["position"]["y"]),
            float(v.get("x", 0.0)),
            float(v.get("y", 0.0)),
        )
    frames = [f for f in (cast.get("frame_before"), cast.get("frame_after")) if f]
    if not frames:
        if interp.get("position"):
            v = interp.get("view") or {}
            return (
                float(interp["position"]["x"]),
                float(interp["position"]["y"]),
                float(v.get("x", 0.0)),
                float(v.get("y", 0.0)),
            )
        return None
    best = min(frames, key=lambda f: abs(f.get("offset_ms") or 0))
    if not best.get("position"):
        return None
    v = best.get("view") or {}
    return (
        float(best["position"]["x"]),
        float(best["position"]["y"]),
        float(v.get("x", 0.0)),
        float(v.get("y", 0.0)),
    )


class _RoundIndex:
    """Rounds of one game with timestamp lookups."""

    def __init__(self, rounds: list[dict]):
        self.rounds = sorted(rounds, key=lambda r: r["t_start"])
        self.starts = [r["t_start"] for r in self.rounds]

    def round_for(self, t: float) -> tuple[dict | None, str | None]:
        """Return (round, 'pre' if a between-rounds setup cast for this round)."""
        if not self.rounds:
            return None, None
        i = bisect.bisect_right(self.starts, t) - 1
        if i < 0:
            r = self.rounds[0]
            if r["t_start"] - t <= 60:
                return r, "pre"
            return None, None
        r = self.rounds[i]
        # Between the round's decisive moment and the next round's freeze time:
        # a cast there belongs to the next round's setup.
        over = r.get("t_over")
        if over is not None and t > over and i + 1 < len(self.rounds):
            nxt = self.rounds[i + 1]
            if nxt["t_start"] - t <= 60:
                return nxt, "between"
        if r.get("t_end") is not None and t > r["t_end"] + 5:
            return None, None
        return r, None


def _phase(t: float, r: dict, pre_kind: str | None) -> tuple[str, float]:
    """(phase, seconds) — phase is setup | early | mid | late."""
    t_start = r["t_start"]
    t_freeze_end = r.get("t_freeze_end")
    if t_freeze_end is None:
        t_freeze_end = t_start + FREEZE_FALLBACK_S
    if pre_kind in ("pre", "between"):
        return "setup", 0.0
    if t <= t_freeze_end:
        secs = max(0.0, t - t_start) if t >= t_start else 0.0
        return "setup", round(secs, 1)
    live = t - t_freeze_end
    if live < 20:
        return "early", round(live, 1)
    if live < 40:
        return "mid", round(live, 1)
    return "late", round(live, 1)


def _rounds_of_series(ds: DataSource, row: dict) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """One streaming pass over the GRID feed.

    Returns (rounds, raw_wins, raw_kills, raw_plants, op_snapshots)
    """
    sid = row["series_id"]
    games_meta = ds.games_by_series.get(sid, [])
    games_by_id = {g["game_id"]: g for g in games_meta}
    game_starts = sorted((parse_ts(g["started_at"]), g["game_id"]) for g in games_meta if g.get("started_at"))
    game_fin: dict[str, float] = {}

    rounds: dict[tuple[str, int], dict] = {}
    raw_wins: list[dict] = []
    raw_kills: list[dict] = []
    raw_plants: list[dict] = []
    op_snaps: list[dict] = []
    last_t = None

    def gid_for(event: dict, t: float) -> str | None:
        # seriesState.games lists every game of the series (games[0] is not
        # necessarily the current one), so the game whose start time is latest
        # before the event wins; the meta table gives those start times.
        cand = None
        for gs, g in game_starts:
            if gs <= t:
                cand = g
        if cand:
            return cand
        gid = _game_id_of(event)
        if gid and gid in games_by_id:
            return gid
        return game_starts[0][1] if game_starts else None

    for env in read_jsonl_zst(ds.feed_path(row)):
        t = parse_ts(env["occurredAt"])
        last_t = t
        for e in env["events"]:
            typ = e["type"]
            if typ == "grid-started-feed":
                continue
            if typ == "round-started-freezetime":
                gid = gid_for(e, t)
                st = e["actor"]["state"]
                rno = int(st["sequenceNumber"])
                if gid is None:
                    continue
                sides = {tm["id"]: tm.get("side") for tm in st.get("teams") or []}
                rounds[(gid, rno)] = {
                    "series_id": sid,
                    "game_id": gid,
                    "map": games_by_id[gid]["map"],
                    "patch": games_by_id[gid]["patch"],
                    "round_no": rno,
                    "t_start": t,
                    "t_freeze_end": None,
                    "t_end": None,
                    "t_over": None,
                    "sides": sides,
                    "winner_team_id": None,
                    "plant": None,
                    "op_holders": [],
                    "has_operator": False,
                }
            elif typ == "round-ended-freezetime":
                gid = gid_for(e, t)
                rno = int(e["actor"]["state"]["sequenceNumber"])
                key = (gid, rno)
                if key in rounds:
                    rounds[key]["t_freeze_end"] = t
            elif typ == "team-won-round":
                gid = gid_for(e, t)
                raw_wins.append({"t": t, "game_id": gid, "team_id": e["actor"]["id"]})
            elif typ == "game-ended-round":
                gid = gid_for(e, t)
                # the last round of that game ends here
                cand = [r for (g, _), r in rounds.items() if g == gid]
                if cand:
                    r = max(cand, key=lambda x: x["t_start"])
                    r["t_end"] = t
            elif typ == "player-completed-plantBomb":
                gid = gid_for(e, t)
                p = _pos(e["actor"].get("state"))
                if p and gid:
                    raw_plants.append(
                        {"t": t, "game_id": gid, "player_id": e["actor"]["id"], "team_id": (e["actor"].get("state") or {}).get("teamId"), "x": p[0], "y": p[1]}
                    )
            elif typ == "player-killed-player":
                gid = gid_for(e, t)
                if not gid:
                    continue
                actor, target = e.get("actor") or {}, e.get("target") or {}
                sd = (actor.get("stateDelta") or {}).get("series") or {}
                wk = sd.get("weaponKills") or (actor.get("stateDelta") or {}).get("game", {}).get("weaponKills") or {}
                weapon = next(iter(wk.keys()), None)
                if weapon is None:
                    # cumulative weaponKills on state fall back to the round delta
                    weapon = next(iter(((actor.get("stateDelta") or {}).get("round") or {}).get("weaponKills") or {}), None)
                raw_kills.append(
                    {
                        "t": t,
                        "game_id": gid,
                        "killer_id": actor.get("id"),
                        "killer_state": actor.get("state") or {},
                        "killer_pos": _pos(actor.get("state")),
                        "victim_id": target.get("id"),
                        "victim_state": target.get("state") or {},
                        "victim_pos": _pos(target.get("state")),
                        "weapon": weapon,
                        "first_kill": bool(sd.get("firstKill")),
                    }
                )
            if e.get("includesFullState") and typ not in ("round-started-freezetime", "game-ended-round"):
                ss = e.get("seriesState")
                if ss and ss.get("games"):
                    gid = gid_for(e, t)
                    holders = _inventory_operators(ss, gid)
                    if gid:
                        op_snaps.append({"t": t, "game_id": gid, "holders": sorted(holders.keys())})

    # ---- close out round timelines -------------------------------------
    by_game: dict[str, list[dict]] = {}
    for r in rounds.values():
        by_game.setdefault(r["game_id"], []).append(r)
    for gid, rs in by_game.items():
        rs.sort(key=lambda r: r["t_start"])
        fin = game_fin.get(gid)
        for i, r in enumerate(rs):
            if i + 1 < len(rs):
                # the next freeze start closes this round's window
                r["t_end"] = rs[i + 1]["t_start"]
            else:
                # last round: game-ended-round time if seen, else the game finish
                r["t_end"] = r.get("t_end") or fin or (last_t or r["t_start"] + 120)

    # winners + over time
    for w in raw_wins:
        gid = w["game_id"]
        rs = by_game.get(gid) or []
        for i, r in enumerate(rs):
            nxt = rs[i + 1]["t_start"] if i + 1 < len(rs) else r["t_end"] + 1
            if r["t_start"] <= w["t"] < nxt:
                r["winner_team_id"] = w["team_id"]
                r["t_over"] = w["t"]
                break
    # plants
    for p in raw_plants:
        rs = by_game.get(p["game_id"]) or []
        for r in rs:
            if r["t_start"] <= p["t"] <= (r["t_end"] or 1e18) and r["plant"] is None:
                r["plant"] = {"x": p["x"], "y": p["y"], "player_id": p["player_id"], "team_id": p["team_id"]}
                break

    # Operator inventory snapshot per round: the latest full state in the round
    # before the round's first kill (i.e. the post-buy loadout).
    first_kill: dict[tuple[str, int], float] = {}
    for k in raw_kills:
        idx = _RoundIndex(by_game.get(k["game_id"]) or [])
        r, _ = idx.round_for(k["t"])
        if r:
            key = (k["game_id"], r["round_no"])
            first_kill[key] = min(first_kill.get(key, 1e18), k["t"])
    for snap in op_snaps:
        idx = _RoundIndex(by_game.get(snap["game_id"]) or [])
        r, _ = idx.round_for(snap["t"])
        if not r:
            continue
        key = (snap["game_id"], r["round_no"])
        limit = first_kill.get(key, r["t_end"] or 1e18)
        if snap["t"] > limit:
            continue
        cur = r.get("_op_snap_t")
        if cur is None or snap["t"] >= cur:
            r["_op_snap_t"] = snap["t"]
            r["op_holders"] = snap["holders"]
    for r in rounds.values():
        r.pop("_op_snap_t", None)
        r["has_operator"] = bool(r["op_holders"])

    all_rounds = sorted(rounds.values(), key=lambda r: r["t_start"])
    return all_rounds, raw_kills, raw_plants


def parse_series(ds: DataSource, row: dict) -> dict:
    """Parse one series into rounds / casts / kills records."""
    sid = row["series_id"]
    rounds, raw_kills, raw_plants = _rounds_of_series(ds, row)
    if not rounds:
        return {"series_id": sid, "rounds": [], "casts": [], "kills": []}

    by_game: dict[str, list[dict]] = {}
    for r in rounds:
        by_game.setdefault(r["game_id"], []).append(r)
    idx_by_game = {g: _RoundIndex(rs) for g, rs in by_game.items()}

    def roster(game_id: str, player_id: str):
        return ds.rosters.get((game_id, player_id))

    def team_meta(game_id: str, team_id: str):
        g = ds.games_by_id[game_id]
        if g["team1_id"] == team_id:
            return g["team1_name"]
        if g["team2_id"] == team_id:
            return g["team2_name"]
        return ds.teams.get(team_id, {}).get("name", team_id)

    # --- casts from the ability supplement -----------------------------
    casts: list[dict] = []
    sup_path = ds.supplement_path(row)
    if sup_path and sup_path.exists():
        for c in read_jsonl_zst(sup_path):
            gid = c.get("game_id")
            game_rounds = by_game.get(gid)
            if not game_rounds:
                continue
            t = parse_ts(c["occurred_at"])
            r, pre_kind = idx_by_game[gid].round_for(t)
            if not r:
                continue
            if not c.get("in_grid") and pre_kind is None:
                # not in the GRID feed and not between rounds: still a real cast
                pass
            geo = _nearest_frame(c)
            if geo is None:
                continue
            x, y, dx, dy = geo
            pid = c.get("player_id")
            ros = roster(gid, pid)
            if not ros:
                continue
            team_id = ros["team_id"]
            side = r["sides"].get(team_id)
            if side is None:
                side = ros.get("side")
            phase, secs = _phase(t, r, pre_kind)
            casts.append(
                {
                    "series_id": sid,
                    "game_id": gid,
                    "map": r["map"],
                    "patch": r["patch"],
                    "team_id": team_id,
                    "team_name": team_meta(gid, team_id),
                    "side": side,
                    "player_id": pid,
                    "player_name": ros.get("player_name") or ds.players.get(pid, {}).get("name", pid),
                    "agent": ros.get("character_name"),
                    "ability": c.get("ability"),
                    "slot": c.get("slot"),
                    "round_no": r["round_no"],
                    "phase": phase,
                    "t": secs,
                    "x": round(x, 1),
                    "y": round(y, 1),
                    "dx": round(dx, 3),
                    "dy": round(dy, 3),
                    "quality": c.get("quality"),
                    "in_grid": bool(c.get("in_grid")),
                }
            )

    # --- kills ---------------------------------------------------------
    kills: list[dict] = []
    for k in raw_kills:
        gid = k["game_id"]
        if gid not in by_game:
            continue
        r, pre_kind = idx_by_game[gid].round_for(k["t"])
        if not r or pre_kind:
            continue
        killer = k["killer_state"] or {}
        victim = k["victim_state"] or {}
        killer_id = k["killer_id"]
        ros = roster(gid, killer_id)
        team_id = killer.get("teamId") or (ros or {}).get("team_id")
        if not team_id:
            continue
        side = r["sides"].get(team_id) or killer.get("side")
        phase, secs = _phase(k["t"], r, None)
        victim_ros = roster(gid, k["victim_id"]) if k["victim_id"] else None
        kills.append(
            {
                "series_id": sid,
                "game_id": gid,
                "map": r["map"],
                "patch": r["patch"],
                "team_id": team_id,
                "team_name": team_meta(gid, team_id),
                "side": side,
                "player_id": killer_id,
                "player_name": (ros or {}).get("player_name") or killer.get("name") or killer_id,
                "agent": (ros or {}).get("character_name") or (killer.get("character") or {}).get("name"),
                "victim_id": k["victim_id"],
                "victim_team_id": victim.get("teamId") or (victim_ros or {}).get("team_id"),
                "victim_agent": (victim_ros or {}).get("character_name") or (victim.get("character") or {}).get("name"),
                "weapon": k["weapon"],
                "first_kill": k["first_kill"],
                "round_no": r["round_no"],
                "phase": phase,
                "t": secs,
                "x": round(k["killer_pos"][0], 1) if k["killer_pos"] else None,
                "y": round(k["killer_pos"][1], 1) if k["killer_pos"] else None,
            }
        )

    # --- round records (lean) ------------------------------------------
    round_rows = []
    for r in rounds:
        round_rows.append(
            {
                "series_id": sid,
                "game_id": r["game_id"],
                "map": r["map"],
                "patch": r["patch"],
                "round_no": r["round_no"],
                "t_start": r["t_start"],
                "t_end": r["t_end"],
                "sides": r["sides"],
                "winner_team_id": r["winner_team_id"],
                "plant": r["plant"],
                "op_holders": r["op_holders"],
                "has_operator": r["has_operator"],
            }
        )

    return {"series_id": sid, "rounds": round_rows, "casts": casts, "kills": kills}
