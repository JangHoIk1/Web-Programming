from decimal import Decimal

from stellar_sdk import Keypair

from stellarhold import planner
from stellarhold.manifest import Project

CLIENT = Keypair.random().public_key
WORKER = Keypair.random().public_key
D1 = 1798189200  # 2026-12-25T09:00:00Z
D2 = D1 + 3 * 86400


def make_project():
    return Project.from_dict(
        {
            "version": 1,
            "project": "Landing page redesign",
            "client": CLIENT,
            "worker": WORKER,
            "asset": "native",
            "milestones": [
                {"id": "M1", "title": "Wireframes", "amount": "25", "deadline": "2026-12-25T09:00:00Z"},
                {"id": "M2", "title": "Build", "amount": "50.5", "deadline": "2026-12-28T09:00:00Z"},
            ],
        }
    )


def test_claim_window_boundary_is_exclusive_on_the_worker_side():
    # worker predicate is `before_absolute_time(t)` → true only while now < t
    assert planner.claim_window_state(D1, D1 - 1) == planner.WORKER_WINDOW
    assert planner.who_can_claim(D1, D1 - 1) == "worker"
    assert planner.claim_window_state(D1, D1) == planner.REFUND_WINDOW
    assert planner.who_can_claim(D1, D1) == "client"
    assert planner.who_can_claim(D1, D1 + 1) == "client"


def test_milestone_predicates_use_the_same_timestamp_and_are_complements():
    preds = planner.milestone_predicates(D1)
    assert preds["worker"] == "before_absolute_time(2026-12-25T09:00:00Z)"
    assert preds["client"] == "not(before_absolute_time(2026-12-25T09:00:00Z))"
    assert preds["client"] == f"not({preds['worker']})"


def test_humanize_seconds_formats_relative_time():
    assert planner.humanize_seconds(0) == "0s left"
    assert planner.humanize_seconds(45) == "45s left"
    assert planner.humanize_seconds(125) == "2m 5s left"
    assert planner.humanize_seconds(3660) == "1h 1m left"
    assert planner.humanize_seconds(-2 * 86400 - 3600) == "2d 1h ago"
    assert planner.humanize_seconds(2 * 86400 + 3 * 3600) == "2d 3h left"


def test_plan_project_before_both_deadlines():
    plan = planner.plan_project(make_project(), now_epoch=D1 - 3600)
    assert plan["manifest_hash_hex"]
    assert plan["checked_at"] == "2026-12-25T08:00:00Z"
    m1, m2 = plan["milestones"]
    assert m1["who_can_claim"] == "worker"
    assert m1["window"] == planner.WORKER_WINDOW
    assert m1["seconds_until_deadline"] == 3600
    assert m1["amount_xlm"] == "25.0000000"
    assert "worker may claim now" in m1["next_action"]
    assert "in 1h 0m" in m1["next_action"]
    assert m2["who_can_claim"] == "worker"
    assert plan["totals"]["total_xlm"] == "75.5000000"
    assert plan["totals"]["worker_window_xlm"] == "75.5000000"
    assert plan["totals"]["refund_window_xlm"] == "0.0000000"


def test_plan_project_between_deadlines_splits_totals():
    plan = planner.plan_project(make_project(), now_epoch=D1 + 60)
    m1, m2 = plan["milestones"]
    assert m1["who_can_claim"] == "client"
    assert m1["window"] == planner.REFUND_WINDOW
    assert m1["seconds_until_deadline"] == -60
    assert "deadline passed" in m1["next_action"]
    assert m2["who_can_claim"] == "worker"
    assert plan["totals"]["worker_window_xlm"] == "50.5000000"
    assert plan["totals"]["refund_window_xlm"] == "25.0000000"


def test_plan_project_after_all_deadlines():
    plan = planner.plan_project(make_project(), now_epoch=D2 + 1)
    assert all(m["who_can_claim"] == "client" for m in plan["milestones"])
    assert plan["totals"]["worker_window_xlm"] == "0.0000000"
    assert plan["totals"]["refund_window_xlm"] == "75.5000000"


def test_render_predicate_handles_horizon_shapes():
    assert planner.render_predicate({"unconditional": True}) == "unconditional"
    assert planner.render_predicate({"abs_before": "2026-12-20T11:49:32Z"}) == "before_absolute_time(2026-12-20T11:49:32Z)"
    assert (
        planner.render_predicate({"not": {"abs_before": "2026-12-20T11:49:32Z"}})
        == "not(before_absolute_time(2026-12-20T11:49:32Z))"
    )
    assert (
        planner.render_predicate({"and": [{"abs_before": "2026-01-01T00:00:00Z"}, {"unconditional": True}]})
        == "and(before_absolute_time(2026-01-01T00:00:00Z), unconditional)"
    )
    assert (
        planner.render_predicate({"or": [{"rel_before": "3600"}, {"not": {"abs_before": "2026-01-01T00:00:00Z"}}]})
        == "or(before_relative_time(3600), not(before_absolute_time(2026-01-01T00:00:00Z)))"
    )


def test_describe_claimants_assigns_roles():
    claimants = [
        {"destination": WORKER, "predicate": {"abs_before": "2026-12-20T11:49:32Z"}},
        {"destination": CLIENT, "predicate": {"not": {"abs_before": "2026-12-20T11:49:32Z"}}},
        {"destination": Keypair.random().public_key, "predicate": {"unconditional": True}},
    ]
    out = planner.describe_claimants(claimants, CLIENT, WORKER)
    assert [c["role"] for c in out] == ["worker", "client", "other"]
    assert out[0]["predicate"] == "before_absolute_time(2026-12-20T11:49:32Z)"
    assert out[1]["predicate"] == "not(before_absolute_time(2026-12-20T11:49:32Z))"


def test_summarise_status_adds_up_buckets():
    rows = [
        {"amount_xlm": "25", "on_chain": "claimed_by_worker"},
        {"amount_xlm": "10", "on_chain": "refunded_to_client"},
        {"amount_xlm": "5", "on_chain": "not_funded"},
        {"amount_xlm": "7.5", "on_chain": "claimable"},
    ]
    totals = planner.summarise_status(rows)
    assert totals["claimed_by_worker_xlm"] == "25.0000000"
    assert totals["refunded_to_client_xlm"] == "10.0000000"
    assert totals["not_funded_xlm"] == "5.0000000"
    assert totals["claimable_xlm"] == "7.5000000"
    assert totals["total_xlm"] == "47.5000000"
    assert totals["funded_xlm"] == "42.5000000"
    assert Decimal(totals["total_xlm"]) == sum(Decimal(r["amount_xlm"]) for r in rows)
