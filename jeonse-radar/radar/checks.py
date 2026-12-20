"""Deterministic checks for Jeonse Radar.

Numbers are calculated here, in plain Python, so the language model never has to do
arithmetic (and cannot get it wrong). The report quotes these figures verbatim.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

SEVERITY_ORDER = {"red": 0, "amber": 1, "info": 2}


def normalize_name(name: Optional[str]) -> str:
    if not name:
        return ""
    return re.sub(r"[\s()\[\]·.\-]", "", str(name))


def owner_check(facts: Dict[str, Any]) -> Dict[str, Any]:
    lessor_name = ((facts.get("lessor") or {}).get("name")) or None
    registry = facts.get("registry") or None
    owner_name = (registry or {}).get("owner_name") if registry else None
    result: Dict[str, Any] = {
        "lessor_name": lessor_name,
        "registered_owner_name": owner_name,
        "status": "unknown",
    }
    if not registry:
        result["note"] = "No registry extract was provided; ownership could not be verified."
        return result
    if not lessor_name or not owner_name:
        result["note"] = "The lessor name or the registered owner name could not be read."
        return result
    if normalize_name(lessor_name) == normalize_name(owner_name):
        result["status"] = "match"
    else:
        result["status"] = "mismatch"
    return result


def sum_mortgages(registry: Optional[Dict[str, Any]]) -> int:
    if not registry:
        return 0
    total = 0
    for item in registry.get("mortgages") or []:
        value = item.get("max_claim_krw")
        if isinstance(value, (int, float)) and value > 0:
            total += int(value)
    return total


def sum_seizures(registry: Optional[Dict[str, Any]]) -> int:
    if not registry:
        return 0
    total = 0
    for item in registry.get("seizures") or []:
        value = item.get("claim_krw")
        if isinstance(value, (int, float)) and value > 0:
            total += int(value)
    return total


def deposit_safety(facts: Dict[str, Any], market_price_krw: Optional[int]) -> Dict[str, Any]:
    terms = facts.get("terms") or {}
    deposit = terms.get("deposit_krw") or 0
    if not isinstance(deposit, (int, float)):
        deposit = 0
    deposit = int(deposit)
    registry = facts.get("registry") or None
    mortgages = sum_mortgages(registry)
    seizures = sum_seizures(registry)
    senior = mortgages + seizures
    out: Dict[str, Any] = {
        "deposit_krw": deposit,
        "monthly_rent_krw": int(terms.get("monthly_rent_krw") or 0),
        "mortgage_max_claim_krw": mortgages,
        "seizure_claim_krw": seizures,
        "senior_claims_krw": senior,
        "has_registry": bool(registry),
        "market_price_krw": int(market_price_krw) if market_price_krw else None,
        "level": "unknown",
    }
    if not market_price_krw or market_price_krw <= 0 or deposit <= 0:
        out["note"] = (
            "Market price was not provided, so the deposit gap could not be computed. "
            "Enter the current 시세 (KB부동산 / 국토교통부 실거래가) to see the gap."
        )
        return out
    market = int(market_price_krw)
    out["market_price_krw"] = market
    out["deposit_to_price_percent"] = round(deposit / market * 100, 1)
    out["total_claims_to_price_percent"] = round((senior + deposit) / market * 100, 1)
    out["equity_after_senior_krw"] = market - senior
    out["deposit_gap_krw"] = max(0, deposit - (market - senior))
    out["over_leveraged"] = (senior + deposit) > market
    if senior >= market:
        out["level"] = "uncovered"
    elif (market - senior) < deposit:
        out["level"] = "shortfall"
    elif (market - senior) < int(deposit * 1.2):
        out["level"] = "tight"
    else:
        out["level"] = "buffered"
    return out


def payment_sum_check(facts: Dict[str, Any]) -> Dict[str, Any]:
    payments = facts.get("payments") or []
    total = 0
    for item in payments:
        value = item.get("amount_krw")
        if isinstance(value, (int, float)):
            total += int(value)
    deposit = int((facts.get("terms") or {}).get("deposit_krw") or 0)
    return {
        "payments_total_krw": total,
        "deposit_krw": deposit,
        "matches_deposit": bool(payments) and total == deposit,
    }


def compute_checks(facts: Dict[str, Any], market_price_krw: Optional[int]) -> Dict[str, Any]:
    return {
        "owner_check": owner_check(facts),
        "deposit_safety": deposit_safety(facts, market_price_krw),
        "payment_sum": payment_sum_check(facts),
        "special_clause_count": len(facts.get("special_clauses") or []),
    }


def sort_flags(flags: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return sorted(flags, key=lambda f: SEVERITY_ORDER.get(f.get("severity", "info"), 9))


def apply_second_opinion(flags: List[Dict[str, Any]], second: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Merge the second reviewer's decisions into the first-pass flags.

    Returns {"flags": [...], "rejected": [...], "notes": [...]}.
    - reject    -> moved to rejected (kept in an appendix, out of the main risk list)
    - downgrade -> red becomes amber, amber becomes info
    - keep      -> unchanged
    - additional_flags from the reviewer are appended with ids F<next>
    """
    flags = [dict(f) for f in flags]
    rejected: List[Dict[str, Any]] = []
    if not second:
        return {"flags": sort_flags(flags), "rejected": [], "notes": []}
    by_id = {f.get("id"): f for f in flags}
    for review in second.get("reviews") or []:
        target = by_id.get(review.get("id"))
        if not target:
            continue
        decision = review.get("decision")
        target["second_opinion"] = review.get("reason", "")
        if decision == "reject":
            target["second_decision"] = "reject"
            rejected.append(target)
            flags = [f for f in flags if f.get("id") != target.get("id")]
        elif decision == "downgrade":
            target["second_decision"] = "downgrade"
            if target.get("severity") == "red":
                target["severity"] = "amber"
            elif target.get("severity") == "amber":
                target["severity"] = "info"
        else:
            target["second_decision"] = "keep"
    next_index = len(flags) + 1
    for extra in second.get("additional_flags") or []:
        extra = dict(extra)
        extra["id"] = f"F{next_index}"
        extra["source"] = "second_opinion"
        next_index += 1
        flags.append(extra)
    return {"flags": sort_flags(flags), "rejected": rejected, "notes": []}
