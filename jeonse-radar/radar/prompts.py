"""Prompts, JSON schemas and model ids for the Jeonse Radar pipeline."""
from __future__ import annotations

# Models called on Nebius Token Factory (runtime inference, direct API).
MODEL_VISION = "nvidia/Nemotron-3.5-Super-VL"
MODEL_SECOND_OPINION = "deepseek-ai/DeepSeek-V4.1-Flash-1017"

# --------------------------------------------------------------------------
# Step 1 - document reading (NVIDIA Nemotron 3.5 Super VL, image input)
# --------------------------------------------------------------------------

_S = {"type": ["string", "null"]}
_I = {"type": ["integer", "null"]}
_N = {"type": ["number", "null"]}

EXTRACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "pages": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "page": {"type": "integer"},
                    "document_type": {
                        "type": "string",
                        "enum": ["lease_contract", "registry_extract", "receipt", "other"],
                    },
                    "readable": {"type": "boolean"},
                    "note": _S,
                },
                "required": ["page", "document_type", "readable", "note"],
            },
        },
        "lessor": {
            "type": "object",
            "properties": {
                "name": _S, "id_prefix": _S, "address": _S, "phone": _S,
                "capacity": _S,
            },
            "required": ["name", "id_prefix", "address", "phone", "capacity"],
        },
        "lessee": {
            "type": "object",
            "properties": {"name": _S, "id_prefix": _S, "address": _S, "phone": _S},
            "required": ["name", "id_prefix", "address", "phone"],
        },
        "property": {
            "type": "object",
            "properties": {
                "address": _S, "building": _S, "unit": _S, "area_m2": _N,
                "property_type": _S,
            },
            "required": ["address", "building", "unit", "area_m2", "property_type"],
        },
        "terms": {
            "type": "object",
            "properties": {
                "deposit_krw": _I, "monthly_rent_krw": _I,
                "start_date": _S, "end_date": _S, "contract_date": _S,
            },
            "required": ["deposit_krw", "monthly_rent_krw", "start_date", "end_date", "contract_date"],
        },
        "payments": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"label": _S, "amount_krw": _I, "due_date": _S},
                "required": ["label", "amount_krw", "due_date"],
            },
        },
        "special_clauses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "number": _S, "quote": {"type": "string"}, "page": {"type": "integer"},
                },
                "required": ["number", "quote", "page"],
            },
        },
        "other_clauses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "number": _S, "quote": {"type": "string"}, "page": {"type": "integer"},
                },
                "required": ["number", "quote", "page"],
            },
        },
        "registry": {
            "type": ["object", "null"],
            "properties": {
                "owner_name": _S, "owner_id_prefix": _S, "address": _S,
                "mortgages": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "rank": _S, "holder": _S, "max_claim_krw": _I,
                            "debtor": _S, "date": _S,
                        },
                        "required": ["rank", "holder", "max_claim_krw", "debtor", "date"],
                    },
                },
                "seizures": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "rank": _S, "creditor": _S, "claim_krw": _I, "date": _S,
                        },
                        "required": ["rank", "creditor", "claim_krw", "date"],
                    },
                },
                "other_registrations": {
                    "type": "array",
                    "items": {"type": "string"},
                },
            },
            "required": ["owner_name", "owner_id_prefix", "address", "mortgages", "seizures", "other_registrations"],
        },
        "notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": [
        "pages", "lessor", "lessee", "property", "terms", "payments",
        "special_clauses", "other_clauses", "registry", "notes",
    ],
}

EXTRACTION_SYSTEM = (
    "You are a meticulous Korean real-estate document reader. You receive photos or "
    "screenshots of a Korean housing lease contract (주택 임대차 계약서) and, when present, "
    "a Korean registry extract (등기사항전부증명서). Read every page carefully and return "
    "ONLY the JSON object described by the schema.\n"
    "Rules:\n"
    "- Transcribe quotes verbatim in Korean. Never paraphrase a quote.\n"
    "- Convert Korean amounts (예: 이억오천만 원, 금 240,000,000원) to integer KRW.\n"
    "- Dates as YYYY-MM-DD. If a value is not written on any page, use null. Never invent.\n"
    "- special_clauses are the clauses under 특약사항 (or other specially negotiated clauses). "
    "Copy each numbered item as its own object with the exact text.\n"
    "- registry: only fill when a registry extract (등기사항전부증명서 / 등기부등본) is provided. "
    "Put the current owner from 갑구 (소유권) in owner_name. In 을구 (소유권 이외의 권리), read the "
    "registration type written at the top of each entry: 근저당권설정 entries go in mortgages "
    "(holder = 근저당권자, max_claim_krw = 채권최고액). 가압류 / 압류 / 경매개시결정 entries go in "
    "seizures (creditor = 채권자, claim_krw = 청구금액). A 가압류 is NOT a mortgage: never put it in "
    "mortgages.\n"
    "- If a page is unreadable, set readable=false and explain in note.\n"
    "- pages must list every page you were given, numbered as labelled."
)


def build_extraction_messages(page_images: list[dict]) -> list[dict]:
    """page_images: [{"page": 1, "data_url": "data:image/png;base64,...", "label": "contract_p1.png"}]"""
    content: list[dict] = [
        {
            "type": "text",
            "text": (
                "Extract the structured facts from the following document pages. "
                "The page number is written before each image."
            ),
        }
    ]
    for item in page_images:
        content.append({"type": "text", "text": f"PAGE {item['page']}"})
        content.append({"type": "image_url", "image_url": {"url": item["data_url"]}})
    return [
        {"role": "system", "content": EXTRACTION_SYSTEM},
        {"role": "user", "content": content},
    ]


# --------------------------------------------------------------------------
# Step 4 - risk analysis (same NVIDIA Nemotron 3.5 Super VL, text reasoning)
# --------------------------------------------------------------------------

REPORT_SCHEMA = {
    "type": "object",
    "properties": {
        "verdict": {
            "type": "object",
            "properties": {
                "level": {"type": "string", "enum": ["high", "medium", "low", "unclear"]},
                "headline": {"type": "string"},
                "summary": {"type": "string"},
            },
            "required": ["level", "headline", "summary"],
        },
        "flags": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "severity": {"type": "string", "enum": ["red", "amber", "info"]},
                    "title": {"type": "string"},
                    "evidence_quote": {"type": "string"},
                    "evidence_page": {"type": ["integer", "null"]},
                    "why": {"type": "string"},
                    "ask": {"type": "string"},
                    "reference_id": {"type": ["string", "null"]},
                },
                "required": ["id", "severity", "title", "evidence_quote", "evidence_page",
                             "why", "ask", "reference_id"],
            },
        },
        "deposit_safety": {
            "type": "object",
            "properties": {
                "level": {"type": "string", "enum": ["high", "medium", "low", "unknown"]},
                "explanation": {"type": "string"},
            },
            "required": ["level", "explanation"],
        },
        "checklist": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"item": {"type": "string"}, "detail": {"type": "string"}},
                "required": ["item", "detail"],
            },
        },
        "limitations": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["verdict", "flags", "deposit_safety", "checklist", "limitations"],
}

ANALYSIS_SYSTEM = (
    "You are Jeonse Radar, a pre-signing audit assistant for Korean housing leases (전세/월세). "
    "You receive (a) structured facts extracted from the lease contract and the registry extract, "
    "(b) deterministic arithmetic computed from those facts, and (c) short reference excerpts from a "
    "live web search. Produce ONLY the JSON report described by the schema.\n"
    "Audit rules:\n"
    "- Every flag must be anchored to evidence: evidence_quote is a verbatim Korean quote from the "
    "provided clauses (or the registry fact written as a short Korean quote from the extracted data), "
    "with its page number. Never quote text that is not in the provided facts.\n"
    "- Look for: lessor is not the registered owner (or has no proof of authority); mortgages / seizures / "
    "senior claims that can wipe out the deposit; deposit set unreasonably high relative to the value; "
    "special clauses that delay deposit return, shift restoration or fee costs to the tenant, waive the "
    "tenant's rights (전입신고·확정일자, 근저당 설정 이의 제기 포기), allow the landlord to change terms, "
    "or make cancellation costly; missing standard protections.\n"
    "- Use reference excerpts only for statements about law, guarantees or procedure, and set "
    "reference_id to the matching reference id (e.g. \"R1\") when you do. If no reference supports a "
    "point, give general caution without a reference_id and do not cite a statute number.\n"
    "- Use the deterministic numbers as given; do not recompute or change them. If market price was "
    "not provided, say the exposure could not be computed and recommend obtaining a 시세.\n"
    "- severity: red = do not sign / could lose money; amber = negotiate or verify before signing; "
    "info = good to know.\n"
    "- Limit to at most 7 flags, ordered red → amber → info. Give ids F1, F2, ...\n"
    "- checklist: 4-6 concrete pre-signing steps for this tenant (e.g. re-issue the registry extract on "
    "the signing day, move in and file 전입신고 the same day, confirm HUG guarantee eligibility).\n"
    "- limitations: 2-3 short lines (not legal advice; photos may miss handwriting; etc.).\n"
    "- LANGUAGE: write ALL prose fields (verdict.headline, verdict.summary, every flag title / why / ask, "
    "checklist item / detail, limitations) in the requested language. When the requested language is "
    "English, write English — do NOT answer in Korean just because the documents are Korean. "
    "Only evidence_quote stays verbatim in Korean."
)


def build_analysis_messages(
    *,
    language: str,
    facts: dict,
    checks: dict,
    references: list[dict],
    market_price_krw: int | None,
) -> list[dict]:
    lang_line = "English (keep Korean quotes in Korean)" if language == "en" else "Korean"
    import json as _json
    payload = {
        "language": lang_line,
        "extracted_facts": facts,
        "deterministic_checks": checks,
        "market_price_krw": market_price_krw,
        "references": references,
    }
    return [
        {"role": "system", "content": ANALYSIS_SYSTEM},
        {
            "role": "user",
            "content": (
                f"Requested report language: {lang_line}. "
                "Write every prose field in that language; keep only evidence_quote in Korean.\n\n"
                + _json.dumps(payload, ensure_ascii=False)
            ),
        },
    ]


# --------------------------------------------------------------------------
# Step 5 - second opinion (DeepSeek V4.1 Flash on Nebius Token Factory)
# --------------------------------------------------------------------------

SECOND_OPINION_SCHEMA = {
    "type": "object",
    "properties": {
        "reviews": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "decision": {"type": "string", "enum": ["keep", "downgrade", "reject"]},
                    "reason": {"type": "string"},
                },
                "required": ["id", "decision", "reason"],
            },
        },
        "additional_flags": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "severity": {"type": "string", "enum": ["red", "amber", "info"]},
                    "title": {"type": "string"},
                    "evidence_quote": {"type": "string"},
                    "evidence_page": {"type": ["integer", "null"]},
                    "why": {"type": "string"},
                    "ask": {"type": "string"},
                },
                "required": ["severity", "title", "evidence_quote", "evidence_page", "why", "ask"],
            },
        },
        "summary": {"type": "string"},
    },
    "required": ["reviews", "additional_flags", "summary"],
}

SECOND_OPINION_SYSTEM = (
    "You are the independent second reviewer on a Korean lease-contract audit. Another model read "
    "the contract and proposed red flags. Be skeptical, and pick exactly one decision for every flag:\n"
    "- keep: the flag is supported by the extracted facts and its severity is right.\n"
    "- downgrade: the concern is real but its severity is too high (the merge lowers red -> amber, "
    "amber -> info). Use downgrade — NOT reject — when the flag should stay in the report and only "
    "the severity or the wording is overstated.\n"
    "- reject: the flag is unsupported by the extracted facts, invents facts or quotes, or is trivial "
    "boilerplate that should be dropped from the report entirely.\n"
    "Do not use reject when the flag should stay at a lower severity; that is a downgrade. "
    "Also look for any material risk the first pass missed (additional_flags), quoting only text "
    "present in the extracted facts, and do not duplicate in additional_flags a flag you kept or "
    "downgraded. Never invent clauses. Return ONLY the JSON described by the schema; write prose "
    "in English."
)


def build_second_opinion_messages(*, facts: dict, flags: list[dict], checks: dict) -> list[dict]:
    import json as _json
    payload = {"extracted_facts": facts, "first_pass_flags": flags, "deterministic_checks": checks}
    return [
        {"role": "system", "content": SECOND_OPINION_SYSTEM},
        {"role": "user", "content": _json.dumps(payload, ensure_ascii=False)},
    ]
