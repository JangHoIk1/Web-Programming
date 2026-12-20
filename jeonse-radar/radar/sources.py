"""Reference lookups for Jeonse Radar.

Primary: a live Tavily search at runtime (TAVILY_API_KEY). The prompt tells the model to
cite only the excerpts it is given. Fallback: a small, clearly-labelled offline reference
snapshot so the pipeline still works when no Tavily key is configured.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List

import requests

TAVILY_URL = "https://api.tavily.com/search"


def build_queries(facts: Dict[str, Any]) -> List[str]:
    queries: List[str] = [
        "주택임대차보호법 대항력 확정일자 우선변제권 요건",
        "전세보증금반환보증 HUG 가입 조건 보증금 반환 2026",
        "전세사기 예방 계약서 특약사항 주의사항",
    ]
    registry = facts.get("registry") or {}
    mortgages = registry.get("mortgages") or []
    seizures = registry.get("seizures") or []
    if mortgages or seizures:
        queries.append("등기부등본 근저당권 채권최고액 가압류 전세 보증금 선순위 위험")
    if (facts.get("lessor") or {}).get("name") and registry.get("owner_name"):
        queries.append("임대인과 등기부 소유자 불일치 대리인 위임장 확인 방법")
    return queries[:4]


def tavily_search(queries: List[str], api_key: str, max_results: int = 3) -> List[Dict[str, Any]]:
    references: List[Dict[str, Any]] = []
    index = 1
    for query in queries:
        try:
            response = requests.post(
                TAVILY_URL,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "query": query,
                    "search_depth": "basic",
                    "topic": "general",
                    "max_results": max_results,
                    "include_answer": False,
                    "include_raw_content": False,
                    "api_key": api_key,
                },
                timeout=40,
            )
            if response.status_code >= 400:
                continue
            data = response.json()
        except Exception:  # noqa: BLE001 - a failed search must not kill the audit
            continue
        for result in data.get("results") or []:
            content = (result.get("content") or "").strip()
            if not content:
                continue
            references.append(
                {
                    "id": f"R{index}",
                    "query": query,
                    "title": (result.get("title") or "").strip(),
                    "url": result.get("url") or "",
                    "content": content[:600],
                    "source": "tavily",
                }
            )
            index += 1
    return references


OFFLINE_REFERENCES = [
    {
        "id": "R1",
        "query": "주택임대차보호법 대항력 확정일자",
        "title": "주택임대차보호법 — 국가법령정보센터",
        "url": "https://www.law.go.kr/lsSc.do?menuId=1&subMenuId=15&query=%EC%A3%BC%ED%83%9D%EC%9E%84%EB%8C%80%EC%B0%A8%EB%B3%B4%ED%98%B8%EB%B2%95",
        "content": (
            "Offline reference snapshot (live search was not configured). The Housing Lease "
            "Protection Act gives a lessee who takes delivery of the home and files a move-in "
            "report (전입신고) the right to oppose third parties (대항력); filing a fixed date "
            "(확정일자) additionally gives a preferential right to be repaid from the property "
            "ahead of later creditors. Verify the current text at the source."
        ),
        "source": "offline",
    },
    {
        "id": "R2",
        "query": "전세보증금반환보증",
        "title": "HUG 전세보증금반환보증 — 주택도시보증공사",
        "url": "https://www.khug.or.kr/",
        "content": (
            "Offline reference snapshot. HUG's jeonse deposit return guarantee protects a lessee "
            "if the landlord cannot return the deposit at the end of the lease. Eligibility, the "
            "guarantee ratio and the required documents depend on the home's price, senior claims "
            "and the lease terms; check the current conditions on the HUG website before signing."
        ),
        "source": "offline",
    },
    {
        "id": "R3",
        "query": "등기사항전부증명서",
        "title": "인터넷등기소 — 등기사항전부증명서 발급",
        "url": "https://www.iros.go.kr/",
        "content": (
            "Offline reference snapshot. A registry extract (등기사항전부증명서) shows the current "
            "owner (갑구) and encumbrances such as mortgages and seizures (을구). Because the "
            "registry can change after it is issued, check it again on the day the balance is paid."
        ),
        "source": "offline",
    },
    {
        "id": "R4",
        "query": "전세사기 예방 체크리스트",
        "title": "국토교통부 — 전세사기 예방 정보",
        "url": "https://www.molit.go.kr/",
        "content": (
            "Offline reference snapshot. Common prevention steps: confirm that the person signing "
            "is the registered owner (or holds a valid power of attorney), check the registry for "
            "senior claims the same day you pay the balance, file 전입신고 and 확정일자 on the "
            "day you move in, and consider a deposit return guarantee."
        ),
        "source": "offline",
    },
]


def get_references(facts: Dict[str, Any]) -> List[Dict[str, Any]]:
    api_key = os.environ.get("TAVILY_API_KEY", "").strip()
    if api_key:
        refs = tavily_search(build_queries(facts), api_key)
        if refs:
            return refs
    return [dict(item) for item in OFFLINE_REFERENCES]
