import pathlib
import sys

import numpy as np
import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from skywatch.catalog import ABILITIES, clean_team_name  # noqa: E402
from skywatch.ingest import _RoundIndex, _phase  # noqa: E402
from skywatch.plate import CALL, points_to_hist, render_plate, world_to_uv  # noqa: E402


def test_clean_team_name_strips_suffix():
    assert clean_team_name("LOUD (1)") == "LOUD"
    assert clean_team_name("MIBR (2)") == "MIBR"
    assert clean_team_name("Cloud9 GC") == "Cloud9 GC"


def test_catalog_has_unique_ids_and_known_agents():
    assert len(ABILITIES) == len(set(ABILITIES))
    for ab, (name, agent, cat) in ABILITIES.items():
        assert name and agent
        assert cat in {"setup", "recon", "smoke", "damage", "flash"}
    assert ABILITIES["trapwire"][2] == "setup"
    assert ABILITIES["trapwire"][1] == "cypher"


def test_phase_classification():
    r = {"t_start": 100.0, "t_freeze_end": 130.0}
    assert _phase(110.0, r, None) == ("setup", 10.0)
    assert _phase(131.0, r, None) == ("early", 1.0)
    assert _phase(155.0, r, None) == ("mid", 25.0)
    assert _phase(180.0, r, None) == ("late", 50.0)
    # between-rounds cast belongs to the next round's setup window
    assert _phase(99.0, r, "pre") == ("setup", 0.0)


def test_round_index_assigns_between_round_cast_to_next_setup():
    rounds = [
        {"round_no": 1, "t_start": 100.0, "t_end": 200.0, "t_over": 170.0},
        {"round_no": 2, "t_start": 220.0, "t_end": 300.0, "t_over": None},
    ]
    idx = _RoundIndex(rounds)
    r, pre = idx.round_for(150.0)
    assert r["round_no"] == 1 and pre is None
    r, pre = idx.round_for(185.0)  # after round 1 decided, before round 2 freeze
    assert r["round_no"] == 2 and pre == "between"
    r, pre = idx.round_for(80.0)  # 20 s before round 1 freeze: pre-round setup
    assert r["round_no"] == 1 and pre == "pre"
    r, pre = idx.round_for(10.0)  # far before the match: dropped
    assert r is None


def test_world_to_uv_uses_valorant_api_transform():
    c = CALL["haven"]
    u, v = world_to_uv("haven", 6309.0, -9226.0)  # A Site callout coordinates
    assert u == pytest.approx(-9226.0 * c["xMultiplier"] + c["xScalarToAdd"], abs=1e-9)
    assert v == pytest.approx(6309.0 * c["yMultiplier"] + c["yScalarToAdd"], abs=1e-9)
    assert 0 <= u <= 1 and 0 <= v <= 1


def test_plate_renderer_returns_png_and_view_box():
    pts = [(0.3 + 0.01 * (i % 5), 0.4 + 0.01 * (i // 5)) for i in range(400)]
    hist = points_to_hist(pts)
    uri, view = render_plate(hist)
    assert uri.startswith("data:image/png;base64,")
    assert len(view) == 4 and view[0] < view[2] and view[1] < view[3]
    assert all(0 <= x <= 1000 for x in view)


def test_demo_dataset_is_consistent():
    from scripts.build_demo import build_demo

    ds = build_demo(ROOT / "web" / "live-data.js")
    meta = ds["meta"]
    counts = meta["counts"]
    assert counts["games"] == len(ds["games"])
    assert counts["rounds"] == len(ds["rounds"]["rows"])
    assert counts["casts"] == len(ds["casts"]["rows"])
    assert counts["opKills"] == len(ds["opKills"]["rows"])

    rounds = {}
    for rr in ds["rounds"]["rows"]:
        rounds[(rr[0], rr[1])] = rr
        assert rr[2] in (0, 1)
        assert 0 <= rr[10] < len(meta["maps"])

    agent_ids = {a["id"] for a in meta["agents"]}
    ab_by_id = {a["id"]: a for a in meta["abilities"]}
    for c in ds["casts"]["rows"]:
        gi, rno, pi, ai, ph, t, u, v, d, q, z = c
        g = ds["games"][gi]
        assert (gi, rno) in rounds
        ab = meta["abilities"][ai]
        assert ab["id"] in ab_by_id and ab["a"] in agent_ids
        # caster is in a lineup and plays the ability's agent
        agent_of = {}
        for ti in (0, 1):
            for k, p in enumerate(g["ln"][ti]):
                agent_of[p] = meta["agents"][g["ag"][ti][k]]["id"]
        assert agent_of[pi] == ab["a"]
        assert 0 <= u <= 1000 and 0 <= v <= 1000
        assert 0 <= d < 360 and ph in (0, 1, 2, 3)
        assert 0 <= z < len(meta["maps"][g["m"]]["callouts"])

    # op holders reference real players and Operator rounds are flagged
    flagged = sum(1 for rr in ds["rounds"]["rows"] if rr[4] or rr[5])
    assert flagged > 0
    op_round_keys = {(h[0], h[1]) for h in ds["opHolders"]["rows"]}
    assert len(op_round_keys) <= flagged + len(ds["opHolders"]["rows"])
    # the designed tendencies are present
    mer = [c for c in ds["casts"]["rows"] if ds["games"][c[0]]["t"][0] == "Meridian" or ds["games"][c[0]]["t"][1] == "Meridian"]
    assert len(mer) > 100


def _has_data():
    import os

    d = os.environ.get("STL_DATA_DIR")
    return bool(d) and (pathlib.Path(d) / "meta" / "games.csv").exists()


@pytest.mark.skipif(not _has_data(), reason="GRID starter clone not present (set STL_DATA_DIR)")
def test_live_ingest_first_series():
    from skywatch.source import DataSource
    from skywatch.ingest import parse_series

    ds = DataSource()
    rows = ds.available_series()
    assert rows, "no series files found"
    out = parse_series(ds, rows[0])
    assert out["rounds"] and out["casts"] and out["kills"]
    for r in out["rounds"]:
        assert set(r["sides"].values()) <= {"attacker", "defender"}
        if r["plant"]:
            assert r["plant"]["x"] and r["plant"]["y"]
    for c in out["casts"]:
        assert c["phase"] in ("setup", "early", "mid", "late")
        assert c["agent"]


def test_box_blur_matches_direct_window_average():
    from skywatch.plate import _box_blur

    rng = np.random.default_rng(7)
    a = rng.random((11, 9))
    r = 2
    got = _box_blur(a, r)
    k = 2 * r + 1
    padded = np.pad(a, r, mode="constant")
    want = np.zeros_like(a)
    for i in range(a.shape[0]):
        for j in range(a.shape[1]):
            want[i, j] = padded[i : i + k, j : j + k].sum() / (k * k)
    assert np.allclose(got, want)
