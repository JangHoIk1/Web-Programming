"""Pure planning helpers: claim windows, "who can claim right now", totals.

Everything in this module is offline and deterministic — it only looks at the
manifest and a clock value — so the schedule logic can be tested without a
network and shared with the web UI.

The predicate pair for a milestone deadline ``t`` is:

* worker  — ``before_absolute_time(t)``           (ledger close time <  t)
* client  — ``not(before_absolute_time(t))``      (ledger close time >= t)

``who_can_claim`` answers which side can claim at a given epoch; the boundary
is exclusive on the worker side, exactly like Stellar consensus.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from .manifest import Milestone, Project, format_deadline

WORKER_WINDOW = "worker_window"
REFUND_WINDOW = "refund_window"


def utcnow_epoch() -> int:
    return int(datetime.now(timezone.utc).timestamp())


def claim_window_state(deadline_epoch: int, now_epoch: int) -> str:
    """``worker_window`` while now < deadline, then ``refund_window`` forever."""
    return WORKER_WINDOW if int(now_epoch) < int(deadline_epoch) else REFUND_WINDOW


def who_can_claim(deadline_epoch: int, now_epoch: int) -> str:
    """Return ``'worker'`` before the deadline and ``'client'`` from it on."""
    return "worker" if claim_window_state(deadline_epoch, now_epoch) == WORKER_WINDOW else "client"


def humanize_duration(seconds: int) -> str:
    """``3d 4h`` / ``12m 5s`` style duration, without direction."""
    s = abs(int(seconds))
    days, rem = divmod(s, 86400)
    hours, rem = divmod(rem, 3600)
    minutes, secs = divmod(rem, 60)
    if days:
        return f"{days}d {hours}h"
    if hours:
        return f"{hours}h {minutes}m"
    if minutes:
        return f"{minutes}m {secs}s"
    return f"{secs}s"


def humanize_seconds(seconds: int) -> str:
    """``3d 4h left`` / ``12m 5s ago`` style relative time."""
    sign = "ago" if seconds < 0 else "left"
    return f"{humanize_duration(seconds)} {sign}"


def milestone_predicates(deadline_epoch: int) -> dict[str, str]:
    """Human-readable versions of the two predicates built for a deadline."""
    iso = format_deadline(datetime.fromtimestamp(int(deadline_epoch), tz=timezone.utc))
    return {
        "worker": f"before_absolute_time({iso})",
        "client": f"not(before_absolute_time({iso}))",
    }


def plan_milestone(ms: Milestone, now_epoch: int) -> dict[str, Any]:
    deadline_epoch = ms.deadline_epoch()
    seconds_until = deadline_epoch - int(now_epoch)
    window = claim_window_state(deadline_epoch, now_epoch)
    preds = milestone_predicates(deadline_epoch)
    if window == WORKER_WINDOW:
        next_action = (
            "worker may claim now — automatic client refund opens in "
            + humanize_duration(seconds_until)
        )
    else:
        next_action = (
            "deadline passed " + humanize_seconds(seconds_until) + " — client may refund at any time"
        )
    return {
        "id": ms.id,
        "title": ms.title,
        "amount_xlm": f"{Decimal(ms.amount):.7f}",
        "deadline": format_deadline(ms.deadline_dt()),
        "deadline_epoch": deadline_epoch,
        "window": window,
        "who_can_claim": who_can_claim(deadline_epoch, now_epoch),
        "seconds_until_deadline": seconds_until,
        "time_until_deadline": humanize_seconds(seconds_until),
        "worker_predicate": preds["worker"],
        "client_predicate": preds["client"],
        "next_action": next_action,
    }


def plan_project(project: Project, now_epoch: int | None = None) -> dict[str, Any]:
    now = utcnow_epoch() if now_epoch is None else int(now_epoch)
    rows = [plan_milestone(ms, now) for ms in project.milestones]
    total = sum((Decimal(ms.amount) for ms in project.milestones), Decimal("0"))
    worker_xlm = sum(
        (Decimal(ms.amount) for ms in project.milestones if claim_window_state(ms.deadline_epoch(), now) == WORKER_WINDOW),
        Decimal("0"),
    )
    refund_xlm = total - worker_xlm
    return {
        "project": project.project,
        "manifest_hash_hex": project.manifest_hash_hex(),
        "client": project.client,
        "worker": project.worker,
        "checked_at": format_deadline(datetime.fromtimestamp(now, tz=timezone.utc)),
        "checked_at_epoch": now,
        "milestones": rows,
        "totals": {
            "total_xlm": f"{total:.7f}",
            "worker_window_xlm": f"{worker_xlm:.7f}",
            "refund_window_xlm": f"{refund_xlm:.7f}",
        },
    }


# ---------------------------------------------------------------------------
# Horizon predicate JSON → human-readable text
# ---------------------------------------------------------------------------
def render_predicate(predicate: dict[str, Any]) -> str:
    """Render a Horizon claimant predicate JSON object as a one-line expression.

    Handles the shapes Horizon returns: ``unconditional``, ``abs_before``,
    ``rel_before``, ``not``, ``and``, ``or``.
    """
    if not isinstance(predicate, dict):
        return str(predicate)
    if predicate.get("unconditional"):
        return "unconditional"
    if "abs_before" in predicate:
        return f"before_absolute_time({predicate['abs_before']})"
    if "rel_before" in predicate:
        return f"before_relative_time({predicate['rel_before']})"
    if "not" in predicate:
        return f"not({render_predicate(predicate['not'])})"
    if "and" in predicate:
        return "and(" + ", ".join(render_predicate(p) for p in predicate["and"]) + ")"
    if "or" in predicate:
        return "or(" + ", ".join(render_predicate(p) for p in predicate["or"]) + ")"
    return str(predicate)


def describe_claimants(
    claimants: list[dict[str, Any]],
    client: str | None = None,
    worker: str | None = None,
) -> list[dict[str, str]]:
    """Attach a role and a readable predicate to each Horizon claimant."""
    out: list[dict[str, str]] = []
    for c in claimants or []:
        dest = str(c.get("destination", ""))
        if client and dest == client:
            role = "client"
        elif worker and dest == worker:
            role = "worker"
        else:
            role = "other"
        out.append(
            {
                "role": role,
                "destination": dest,
                "predicate": render_predicate(c.get("predicate", {})),
            }
        )
    return out


# ---------------------------------------------------------------------------
# Status totals
# ---------------------------------------------------------------------------
STATUS_BUCKETS = (
    "not_funded",
    "claimable",
    "claimed_by_worker",
    "refunded_to_client",
    "claimed",
    "spent_or_missing",
)


def summarise_status(rows: list[dict[str, Any]]) -> dict[str, str]:
    """Sum XLM amounts in ``status`` rows by their on-chain state."""
    buckets = {key: Decimal("0") for key in STATUS_BUCKETS}
    total = Decimal("0")
    for row in rows:
        amount = Decimal(str(row.get("amount_xlm") or "0"))
        total += amount
        state = str(row.get("on_chain") or "not_funded")
        buckets[state] = buckets.get(state, Decimal("0")) + amount
    funded = total - buckets["not_funded"]
    out = {f"{key}_xlm": f"{value:.7f}" for key, value in buckets.items()}
    out["total_xlm"] = f"{total:.7f}"
    out["funded_xlm"] = f"{funded:.7f}"
    return out
