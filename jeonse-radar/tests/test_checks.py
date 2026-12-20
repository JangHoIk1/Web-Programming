"""Unit tests for the deterministic parts (no network, no API key needed)."""
from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from radar import checks  # noqa: E402

SAMPLE_FACTS = {
    "lessor": {"name": "김철수"},
    "terms": {"deposit_krw": 250_000_000, "monthly_rent_krw": 0},
    "payments": [
        {"label": "계약금", "amount_krw": 25_000_000, "due_date": "2026-12-20"},
        {"label": "잔금", "amount_krw": 225_000_000, "due_date": "2026-12-30"},
    ],
    "special_clauses": [
        {"number": "제2조", "quote": "계약기간 만료 시 보증금의 반환은 임대인의 자금 사정에 따라 최대 3개월까지 연기될 수 있으며, 임차인은 이에 동의한다.", "page": 2},
        {"number": "제4조", "quote": "임차인은 임대인의 근저당권 설정 및 추가 담보 제공에 대하여 이의를 제기하지 않는다.", "page": 2},
    ],
    "registry": {
        "owner_name": "김현주",
        "mortgages": [{"rank": "을 1", "holder": "○○은행", "max_claim_krw": 240_000_000, "debtor": "김현주", "date": "2025-03-14"}],
        "seizures": [{"rank": "을 2", "creditor": "△△캐피탈", "claim_krw": 35_000_000, "date": "2025-11-02"}],
    },
}


class OwnerCheckTests(unittest.TestCase):
    def test_mismatch(self):
        result = checks.owner_check(SAMPLE_FACTS)
        self.assertEqual(result["status"], "mismatch")

    def test_match_ignores_spaces(self):
        facts = {"lessor": {"name": "김 현주"}, "registry": {"owner_name": "김현주"}}
        self.assertEqual(checks.owner_check(facts)["status"], "match")

    def test_no_registry(self):
        self.assertEqual(checks.owner_check({"lessor": {"name": "김철수"}, "registry": None})["status"], "unknown")


class DepositSafetyTests(unittest.TestCase):
    def test_gap(self):
        out = checks.deposit_safety(SAMPLE_FACTS, 380_000_000)
        self.assertEqual(out["senior_claims_krw"], 275_000_000)
        self.assertEqual(out["equity_after_senior_krw"], 105_000_000)
        self.assertEqual(out["deposit_gap_krw"], 145_000_000)
        self.assertEqual(out["level"], "shortfall")
        self.assertTrue(out["over_leveraged"])
        self.assertEqual(out["total_claims_to_price_percent"], 138.2)

    def test_buffered(self):
        facts = {
            "terms": {"deposit_krw": 200_000_000, "monthly_rent_krw": 0},
            "registry": {"owner_name": "x", "mortgages": [], "seizures": []},
        }
        out = checks.deposit_safety(facts, 500_000_000)
        self.assertEqual(out["deposit_gap_krw"], 0)
        self.assertEqual(out["level"], "buffered")

    def test_no_market_price(self):
        out = checks.deposit_safety(SAMPLE_FACTS, None)
        self.assertEqual(out["level"], "unknown")
        self.assertIn("note", out)


class PaymentTests(unittest.TestCase):
    def test_payments_match_deposit(self):
        out = checks.payment_sum_check(SAMPLE_FACTS)
        self.assertTrue(out["matches_deposit"])


class SecondOpinionTests(unittest.TestCase):
    def test_apply(self):
        flags = [
            {"id": "F1", "severity": "red", "title": "a"},
            {"id": "F2", "severity": "amber", "title": "b"},
        ]
        second = {
            "reviews": [
                {"id": "F1", "decision": "keep", "reason": "ok"},
                {"id": "F2", "decision": "downgrade", "reason": "boilerplate"},
            ],
            "additional_flags": [
                {"severity": "red", "title": "c", "evidence_quote": "q", "evidence_page": 1, "why": "w", "ask": "a"}
            ],
        }
        merged = checks.apply_second_opinion(flags, second)
        by_id = {f["id"]: f for f in merged["flags"]}
        self.assertEqual(by_id["F1"]["severity"], "red")
        self.assertEqual(by_id["F2"]["severity"], "info")
        self.assertEqual(by_id["F3"]["title"], "c")
        self.assertEqual(merged["rejected"], [])

    def test_reject_moves_flag(self):
        flags = [{"id": "F1", "severity": "red", "title": "a"}]
        second = {"reviews": [{"id": "F1", "decision": "reject", "reason": "no"}], "additional_flags": []}
        merged = checks.apply_second_opinion(flags, second)
        self.assertEqual(merged["flags"], [])
        self.assertEqual(len(merged["rejected"]), 1)


if __name__ == "__main__":
    unittest.main()
