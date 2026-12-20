"""Access to a local clone of the Sky's The Limit 2026 GRID starter repository.

The GRID event feeds, ability supplements and metadata tables are licensed only
for building this hackathon project.  They are never copied into this project:
every read goes through ``STL_DATA_DIR`` (default: a sibling clone named
``stl-hackathon-2026-grid-starter``).
"""
from __future__ import annotations

import csv
import json
import os
import pathlib
import zstandard
from typing import Iterator

VAL = "val"


def default_data_dir() -> pathlib.Path:
    env = os.environ.get("STL_DATA_DIR")
    if env:
        return pathlib.Path(env)
    return pathlib.Path(__file__).resolve().parents[2] / "stl-hackathon-2026-grid-starter"


def read_jsonl_zst(path: pathlib.Path) -> Iterator[dict]:
    """Stream a zstd-compressed JSON Lines file (standard frame, no dictionary)."""
    with zstandard.open(str(path), "rt", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                yield json.loads(line)


def _csv(path: pathlib.Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


class DataSource:
    """Lazy index over meta/*.csv, val/series.csv and the VAL feeds."""

    def __init__(self, root: str | os.PathLike | None = None):
        self.root = pathlib.Path(root) if root else default_data_dir()
        meta = self.root / "meta"
        self.games = [g for g in _csv(meta / "games.csv") if g["title"] == VAL]
        self.games_by_series: dict[str, list[dict]] = {}
        self.games_by_id: dict[str, dict] = {}
        for g in self.games:
            self.games_by_series.setdefault(g["series_id"], []).append(g)
            self.games_by_id[g["game_id"]] = g

        self.rosters: dict[tuple[str, str], dict] = {}
        for r in _csv(meta / "rosters.csv"):
            if r["title"] == VAL:
                self.rosters[(r["game_id"], r["player_id"])] = r

        self.players = {r["player_id"]: r for r in _csv(meta / "players.csv") if r["title"] == VAL}
        self.teams = {r["team_id"]: r for r in _csv(meta / "teams.csv") if r["title"] == VAL}
        self.characters = {r["character_id"]: r for r in _csv(meta / "characters.csv") if r["title"] == VAL}
        self.tournaments = _csv(meta / "tournaments.csv")

        with open(self.root / "val" / "series.csv", newline="", encoding="utf-8") as fh:
            self.series = list(csv.DictReader(fh))
        self.series_by_id = {s["series_id"]: s for s in self.series}

    def feed_path(self, row: dict) -> pathlib.Path:
        return self.root / row["file"]

    def supplement_path(self, row: dict) -> pathlib.Path | None:
        p = row.get("ability_supplement") or ""
        return self.root / p if p else None

    def available_series(self) -> list[dict]:
        """Series whose feed and supplement both exist in the local clone."""
        out = []
        for s in self.series:
            feed = self.feed_path(s)
            sup = self.supplement_path(s)
            if feed.exists() and sup is not None and sup.exists():
                out.append(s)
        return out

    def game_row(self, game_id: str) -> dict | None:
        return self.games_by_id.get(game_id)
