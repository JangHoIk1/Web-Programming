"""The Jeonse Radar audit pipeline.

1. Read      - NVIDIA Nemotron 3.5 Super VL (vision) via Nebius Token Factory reads every page.
2. Checks    - deterministic arithmetic: owner match, senior claims, deposit gap.
3. Ground    - Tavily live web search for the rules that apply to the findings.
4. Analyze   - NVIDIA Nemotron 3.5 Super VL (reasoning) writes the structured risk report.
5. Challenge - DeepSeek V4.1 Flash on Token Factory reviews every flag (keep / downgrade / reject,
               plus any missed risk) before the report is shown.
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from . import checks as checks_mod
from . import prompts, sources
from .nebius_client import NebiusClient, NebiusError, parse_json_block

Emitter = Callable[[Dict[str, Any]], None]


def _noop(_: Dict[str, Any]) -> None:
    return None


class AuditPipeline:
    def __init__(self, client: Optional[NebiusClient] = None, emit: Optional[Emitter] = None):
        self.client = client or NebiusClient.from_env()
        self.emit = emit or _noop

    # -- events ------------------------------------------------------------
    def _step(self, step_id: str, status: str, detail: str = "") -> None:
        self.emit({"type": "step", "id": step_id, "status": status, "detail": detail})

    def run(
        self,
        *,
        page_paths: List[str],
        market_price_krw: Optional[int] = None,
        language: str = "en",
    ) -> Dict[str, Any]:
        started = time.time()
        page_images = [
            {
                "page": index + 1,
                "data_url": self.client.image_to_data_url(path),
                "path": os.path.basename(path),
            }
            for index, path in enumerate(page_paths)
        ]

        # 1 ── read pages with NVIDIA Nemotron 3.5 Super VL ─────────────
        self._step("read", "start", f"{len(page_images)} page(s) → {prompts.MODEL_VISION}")
        extraction_reply = self.client.chat(
            step="read",
            model=prompts.MODEL_VISION,
            messages=prompts.build_extraction_messages(page_images),
            response_format={
                "type": "json_schema",
                "json_schema": {"name": "lease_extraction", "schema": prompts.EXTRACTION_SCHEMA},
            },
            max_tokens=6000,
            temperature=0.0,
            # Nemotron 3.5 Super VL is a hybrid reasoner: thinking is billed inside max_tokens
            # and can leave no budget for the JSON answer, so switch it off for structured output.
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        )
        facts = parse_json_block(extraction_reply["content"])
        facts = _normalise_facts(facts)
        self._step("read", "done", _read_detail(facts))

        # 2 ── deterministic checks ──────────────────────────────────────
        self._step("checks", "start", "owner match · senior claims · deposit gap")
        checks = checks_mod.compute_checks(facts, market_price_krw)
        self._step("checks", "done", _checks_detail(checks))

        # 3 ── live web grounding (Tavily, or offline snapshot) ─────────
        self._step("ground", "start", "Tavily search for the rules that apply")
        references = sources.get_references(facts)
        using_tavily = any(r.get("source") == "tavily" for r in references)
        self._step(
            "ground",
            "done",
            f"{len(references)} references" + (" · live Tavily" if using_tavily else " · offline snapshot"),
        )

        # 4 ── analysis with NVIDIA Nemotron 3.5 Super VL ──────────────
        self._step("analyze", "start", f"risk report ← {prompts.MODEL_VISION}")
        analysis_reply = self.client.chat(
            step="analyze",
            model=prompts.MODEL_VISION,
            messages=prompts.build_analysis_messages(
                language=language,
                facts=facts,
                checks=checks,
                references=references,
                market_price_krw=market_price_krw,
            ),
            response_format={
                "type": "json_schema",
                "json_schema": {"name": "risk_report", "schema": prompts.REPORT_SCHEMA},
            },
            max_tokens=8000,
            temperature=0.1,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        )
        analysis = parse_json_block(analysis_reply["content"])
        flags = analysis.get("flags") or []
        self._step("analyze", "done", f"{len(flags)} first-pass flag(s)")

        # 5 ── second opinion (DeepSeek V4.1 Flash on Token Factory) ───
        self._step("challenge", "start", f"second reviewer → {prompts.MODEL_SECOND_OPINION}")
        second: Optional[Dict[str, Any]] = None
        second_error = ""
        try:
            second_reply = self.client.chat(
                step="challenge",
                model=prompts.MODEL_SECOND_OPINION,
                messages=prompts.build_second_opinion_messages(
                    facts=facts, flags=flags, checks=checks
                ),
                response_format={
                    "type": "json_schema",
                    "json_schema": {
                        "name": "second_opinion",
                        "schema": prompts.SECOND_OPINION_SCHEMA,
                    },
                },
                max_tokens=4000,
                temperature=0.0,
                # DeepSeek V4.1 Flash is a hybrid reasoner: without this it spends the whole
                # max_tokens budget on hidden thinking and returns empty content.
                extra_body={"chat_template_kwargs": {"enable_thinking": False}},
            )
            second = parse_json_block(second_reply["content"])
            merged = checks_mod.apply_second_opinion(flags, second)
            self._step(
                "challenge",
                "done",
                f"{len(merged['flags'])} confirmed · {len(merged['rejected'])} rejected",
            )
        except (NebiusError, ValueError) as exc:  # second opinion is optional
            second_error = str(exc)[:300]
            merged = checks_mod.apply_second_opinion(flags, None)
            self._step("challenge", "skipped", second_error)

        # 6 ── assemble ─────────────────────────────────────────────────
        self._step("report", "start", "assembling the report")
        report = {
            "meta": {
                "language": language,
                "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "seconds": round(time.time() - started, 1),
                "models": {
                    "vision_and_reasoning": prompts.MODEL_VISION,
                    "second_opinion": prompts.MODEL_SECOND_OPINION,
                },
                "provider": "Nebius Token Factory (api.tokenfactory.nebius.com/v1)",
                "references_source": "tavily" if using_tavily else "offline",
                "market_price_krw": market_price_krw,
                "second_opinion_error": second_error or None,
                "calls": [c.as_dict() for c in self.client.calls],
            },
            "facts": facts,
            "checks": checks,
            "references": references,
            "analysis": analysis,
            "second_opinion": second,
            "flags": merged["flags"],
            "rejected_flags": merged["rejected"],
        }
        self._step("report", "done", f"{report['meta']['seconds']}s total")
        return report


# ---------------------------------------------------------------------------
# normalisation helpers
# ---------------------------------------------------------------------------

def _normalise_facts(facts: Dict[str, Any]) -> Dict[str, Any]:
    """Make sure every top-level key exists and types are sane."""
    facts = facts if isinstance(facts, dict) else {}
    default = {
        "pages": [], "lessor": {}, "lessee": {}, "property": {}, "terms": {},
        "payments": [], "special_clauses": [], "other_clauses": [], "registry": None,
        "notes": [],
    }
    for key, value in default.items():
        if key not in facts or facts[key] is None:
            facts[key] = value
    terms = facts.get("terms") or {}
    for key in ("deposit_krw", "monthly_rent_krw"):
        value = terms.get(key)
        if isinstance(value, str):
            digits = "".join(ch for ch in value if ch.isdigit())
            terms[key] = int(digits) if digits else None
    facts["terms"] = terms
    clauses = facts.get("special_clauses") or []
    cleaned = []
    for clause in clauses:
        if not isinstance(clause, dict):
            continue
        quote = (clause.get("quote") or "").strip()
        if not quote:
            continue
        try:
            page = int(clause.get("page")) if clause.get("page") is not None else None
        except (TypeError, ValueError):
            page = None
        cleaned.append({"number": clause.get("number"), "quote": quote, "page": page})
    facts["special_clauses"] = cleaned
    return facts


def _read_detail(facts: Dict[str, Any]) -> str:
    deposit = (facts.get("terms") or {}).get("deposit_krw")
    parts = []
    if deposit:
        parts.append(f"deposit ₩{deposit:,}")
    if facts.get("special_clauses"):
        parts.append(f"{len(facts['special_clauses'])} special clause(s)")
    if facts.get("registry"):
        parts.append("registry extract read")
    return " · ".join(parts) or "pages read"


def _checks_detail(checks: Dict[str, Any]) -> str:
    owner = checks["owner_check"]
    safety = checks["deposit_safety"]
    bits = [f"owner: {owner['status']}"]
    if safety.get("market_price_krw"):
        bits.append(f"gap ₩{safety.get('deposit_gap_krw', 0):,}")
    return " · ".join(bits)


def report_to_markdown(report: Dict[str, Any], language: str = "en") -> str:
    """A plain-text/markdown export of the report (download button)."""
    analysis = report.get("analysis") or {}
    verdict = analysis.get("verdict") or {}
    facts = report.get("facts") or {}
    lines: List[str] = []
    lines.append("# Jeonse Radar — lease pre-signing report")
    lines.append("")
    lines.append(f"**Verdict: {str(verdict.get('level', '')).upper()} — {verdict.get('headline', '')}**")
    lines.append("")
    lines.append(verdict.get("summary", ""))
    lines.append("")
    lines.append("## Deal snapshot")
    lines.append(json.dumps(_snapshot(facts), ensure_ascii=False, indent=2))
    lines.append("")
    lines.append("## Red flags")
    for flag in report.get("flags") or []:
        lines.append(
            f"- **[{flag.get('severity', '').upper()}] {flag.get('title', '')}** "
            f"(page {flag.get('evidence_page')})"
        )
        lines.append(f"  - Quote: {flag.get('evidence_quote', '')}")
        lines.append(f"  - Why: {flag.get('why', '')}")
        lines.append(f"  - Ask: {flag.get('ask', '')}")
    lines.append("")
    lines.append("## Deposit safety")
    lines.append(json.dumps(report.get("checks", {}).get("deposit_safety", {}), ensure_ascii=False, indent=2))
    lines.append("")
    lines.append("## Checklist")
    for item in analysis.get("checklist") or []:
        lines.append(f"- {item.get('item', '')}: {item.get('detail', '')}")
    lines.append("")
    lines.append("## References")
    for ref in report.get("references") or []:
        lines.append(f"- [{ref.get('id')}] {ref.get('title')} — {ref.get('url')}")
    lines.append("")
    lines.append("## Limitations")
    for item in analysis.get("limitations") or []:
        lines.append(f"- {item}")
    lines.append("")
    lines.append(
        "Generated by Jeonse Radar with NVIDIA Nemotron 3.5 Super VL and DeepSeek V4.1 Flash on "
        "Nebius Token Factory. Information only — not legal advice."
    )
    return "\n".join(lines)


def _snapshot(facts: Dict[str, Any]) -> Dict[str, Any]:
    terms = facts.get("terms") or {}
    prop = facts.get("property") or {}
    return {
        "lessor": (facts.get("lessor") or {}).get("name"),
        "lessee": (facts.get("lessee") or {}).get("name"),
        "property": " ".join(
            str(x) for x in [prop.get("address"), prop.get("building"), prop.get("unit")] if x
        ),
        "deposit_krw": terms.get("deposit_krw"),
        "monthly_rent_krw": terms.get("monthly_rent_krw"),
        "term": f"{terms.get('start_date')} → {terms.get('end_date')}",
        "registry_owner": ((facts.get("registry") or {}) or {}).get("owner_name"),
    }
