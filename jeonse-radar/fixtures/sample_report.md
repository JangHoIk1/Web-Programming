# Jeonse Radar — lease pre-signing report

**Verdict: HIGH — Do not sign: the lessor is not the registered owner, and the deposit is exposed to senior claims that exceed the property value.**

The contract lessor (김철수) does not match the registry owner (김현주), and no authority to lease is shown. The registry carries a mortgage (₩240,000,000) and a seizure (₩35,000,000) totaling ₩275,000,000, which exceeds the property's equity cushion and leaves a ₩145,000,000 deposit gap. Several special clauses delay deposit return, shift restoration costs to the tenant, waive objections to mortgages, and let the lessor handle move-in registration and confirmation date. These are serious red flags; do not sign until ownership authority is verified, liens are cleared or accounted for, and the clauses are removed or amended.

## Deal snapshot

```json
{
  "owner_check": {
    "lessor_name": "김철수",
    "registered_owner_name": "김현주",
    "status": "mismatch"
  },
  "deposit_safety": {
    "deposit_krw": 250000000,
    "monthly_rent_krw": 0,
    "mortgage_max_claim_krw": 240000000,
    "seizure_claim_krw": 35000000,
    "senior_claims_krw": 275000000,
    "has_registry": true,
    "market_price_krw": 380000000,
    "level": "shortfall",
    "deposit_to_price_percent": 65.8,
    "total_claims_to_price_percent": 138.2,
    "equity_after_senior_krw": 105000000,
    "deposit_gap_krw": 145000000,
    "over_leveraged": true
  },
  "payment_sum": {
    "payments_total_krw": 250000000,
    "deposit_krw": 250000000,
    "matches_deposit": true
  },
  "special_clause_count": 7
}
```

## Red flags

### [RED] Lessor is not the registered owner (page 1)
> 임대인: 김철수 / 등기부 소유자: 김현주

- Why it matters: The contract lessor (김철수) differs from the registered owner (김현주). No power of attorney or proof of leasing authority is provided. Signing with a non-owner exposes the deposit to fraud or invalid contract risk.
- Ask before signing: Require the registered owner (김현주) to sign as lessor, or provide a notarized power of attorney and identity documents before signing.

### [RED] Senior claims exceed property equity; deposit gap of ₩145,000,000 (page 3)
> 근저당권: ○○은행, 채권최고액 ₩240,000,000 / 압류: △△캐피탈 주식회사, ₩35,000,000 / 시세 ₩380,000,000

- Why it matters: The mortgage (₩240,000,000) and seizure (₩35,000,000) total ₩275,000,000, which is 138.2% of the market price. After senior claims, equity is only ₩105,000,000 against a ₩250,000,000 deposit, creating a ₩145,000,000 shortfall. In a foreclosure, the deposit may not be recovered.
- Ask before signing: Do not sign unless the mortgage and seizure are released, or the deposit is reduced to a safe level, or a deposit-return guarantee (e.g., HUG) is confirmed eligible.

### [RED] Special clause allows indefinite deposit return delay (page 2)
> 계약기간 만료 시 보증금의 반환은 임대인의 자금 사정에 따라 최대 3개월까지 연기될 수 있으며, 임차인은 이에 동의한다.

- Why it matters: This lets the lessor postpone deposit return for up to 3 months based on their own financial situation, with tenant consent baked in. It removes certainty of deposit return at contract end.
- Ask before signing: Delete or amend this clause to require deposit return within the statutory period after move-out, with penalties for delay.

### [RED] Clause waives tenant objection to mortgage and additional collateral (page 2)
> 임차인은 임대인의 근저당권 설정 및 추가 담보 제공에 대하여 이의를 제기하지 않는다.

- Why it matters: The tenant waives the right to object to new mortgages or collateral, allowing the lessor to increase senior claims after signing and further endanger deposit priority.
- Ask before signing: Remove this clause entirely; the tenant must retain the right to object to new encumbrances.

### [RED] Lessor handles move-in registration and confirmation date (page 2)
> 전입신고 및 확정일자는 잔금 지급 후 임대인이 대리하여 처리한다.

- Why it matters: The tenant must personally file move-in registration (전입신고) and obtain the confirmation date (확정일자) to secure opposition and priority rights. Delegating this to the lessor risks delay or manipulation and weakens legal protection.
- Ask before signing: Delete this clause; the tenant will file 전입신고 and obtain 확정일자 personally on the move-in day.

### [AMBER] Contract start date is in the future relative to contract date, with long gap before move-in (page 1)
> 계약금 금 25,000,000원은 2026년 12월 20일에, 잔금 금 225,000,000원은 2026년 12월 30일에 각 지급한다.

- Why it matters: The contract is dated 2026-12-20 and the balance/move-in is 2026-12-30, leaving the tenant's deposit at risk during the gap before 전입신고 and 확정일자 can be obtained. Combined with the existing mortgage and seizure, the tenant should not pay the balance before confirming release of senior claims and securing priority.
- Ask before signing: Pay the balance only simultaneously with receipt of documents proving release of the seizure/mortgage or with a confirmed deposit-return guarantee, and file 전입신고/확정일자 immediately on the same day.

### [INFO] Tenant bears all restoration and cleaning costs (page 2)
> 임차인은 계약 종료 시 도배·장판 교체, 청소 및 모든 원상복구 비용을 전액 부담한다.

- Why it matters: This shifts all normal wear-and-tear restoration costs to the tenant, which is typically the landlord's responsibility under standard practice. It can create large unexpected move-out charges.
- Ask before signing: Amend so the lessor bears normal wear-and-tear restoration; the tenant pays only for damage beyond normal use.

### [INFO] Tenant bears full brokerage fee on early termination (page 2)
> 계약이 중도 해지되는 경우 중개보수는 임차인이 전액 부담한다.

- Why it matters: If the contract is terminated early, the tenant must pay the entire brokerage fee, which is unfair and can discourage lawful early termination.
- Ask before signing: Amend to split brokerage costs or follow statutory/customary allocation on early termination.

## Deposit safety

The deposit is ₩250,000,000 (65.8% of the ₩380,000,000 market price). Senior claims total ₩275,000,000 (138.2% of market price), leaving only ₩105,000,000 equity after senior claims and a ₩145,000,000 deposit gap. The property is over-leveraged, so the deposit is not adequately covered by property value alone.

```json
{
  "deposit_krw": 250000000,
  "monthly_rent_krw": 0,
  "mortgage_max_claim_krw": 240000000,
  "seizure_claim_krw": 35000000,
  "senior_claims_krw": 275000000,
  "has_registry": true,
  "market_price_krw": 380000000,
  "level": "shortfall",
  "deposit_to_price_percent": 65.8,
  "total_claims_to_price_percent": 138.2,
  "equity_after_senior_krw": 105000000,
  "deposit_gap_krw": 145000000,
  "over_leveraged": true
}
```

## Before you sign

- **Re-issue the registry extract (등기부등본) on the signing day and confirm the owner matches the lessor or that valid authority is provided.** — Verify the owner name (김현주) and check for new mortgages, seizures, or auctions right before signing.
- **Confirm the lessor's identity and authority.** — If the lessor (김철수) is not the owner, require a notarized power of attorney from the registered owner (김현주) and match ID documents.
- **Negotiate removal or amendment of the high-risk special clauses (F2–F7).** — Especially the deposit-delay clause, mortgage waiver, lessor-handled registration, and full restoration cost clauses.
- **Move in on the start date, file 전입신고 the same day, and obtain 확정일자 personally.** — Do not delegate this to the lessor; both are needed for 대항력 and 우선변제권.
- **Check HUG 전세보증금반환보증 eligibility before paying the balance.** — Confirm the deposit (₩250,000,000) is within the guarantee limit and that senior liens do not block coverage.
- **Obtain a current 시세 (market price) appraisal if not already verified.** — The deterministic check used ₩380,000,000; confirm this reflects actual local market value before relying on the safety calculation.

## References

- [R1] 확정일자 - 신우법무사 — https://korea.legal/wiki/%ED%99%95%EC%A0%95%EC%9D%BC%EC%9E%90
- [R2] 주택임대차보호법 종합 가이드 — 전세사기 예방·우선변제·임차권 등기 | ThorKit(토르킷) — https://thorkit.kr/guides/rental-protection-act
- [R3] 임차인 권리 5가지, 전입신고만 하면 보증금 안전할까? | 유리지갑 (Glasswallet) — https://glasswallet.com/blog/tenant-rights-protection-guide
- [R4] HUG 전세보증금반환보증: 언제, 무엇을 확인할까요? | 집고 — https://zgc.kr/guides/jeonse-guarantee
- [R5] 전세보증금반환보증 HUG 가입 조건과 보증료 — https://universe-human-center.tistory.com/entry/jeonse-deposit-return-guarantee-2026
- [R6] 전세보증보험 2026｜HUG·HF·SGI 가입조건·보증료 - 하우인포뉴스 — https://howinfonews.com/%EC%A0%84%EC%84%B8%EB%B3%B4%EC%A6%9D%EB%B3%B4%ED%97%98-%EA%B0%80%EC%9E%85%EC%A1%B0%EA%B1%B4-2026
- [R7] 전세사기 피해 예방 방법 및 특약사항 : 네이버 블로그 — https://m.blog.naver.com/samunjin0089/223598414544?targetKeyword=%EC%A0%84%EC%84%B8%EC%82%AC%EA%B8%B0%EC%98%88%EB%B0%A9%EB%B2%95
- [R8] 전세사기 예방법 주의사항 정리 전세 계약 전 필수 체크리스트 — https://snag0212.tistory.com/292
- [R9] 전세 계약 시 꼭 알아야 할 10가지 주의사항 총정리 (전세사기 예방 가이드) - 라이프 정보박스 — https://lifeinfobox.com/%EC%A0%84%EC%84%B8-%EA%B3%84%EC%95%BD-%EC%8B%9C-%EA%BC%AD-%EC%95%8C%EC%95%84%EC%95%BC-%ED%95%A0-10%EA%B0%80%EC%A7%80-%EC%A3%BC%EC%9D%98%EC%82%AC%ED%95%AD-%EC%B4%9D%EC%A0%95%EB%A6%AC
- [R10] 전세계약서 작성법 근저당 확인 등기부등본 분석 — https://www.zzang402.com/2025/12/lease-contract-legal-guide-2026.html
- [R11] 보증금 지키는 핵심 열쇠: 근저당, 전세권, 가압류가 있을 때 위험성 판단 기준 (우선순위 완전 분석) - 법무법인 슈가스퀘어 공식 블로그 — https://blog.sugar.legal/79610
- [R12] 전세 계약 전 등기부등본 확인하는 방법과 선순위 채권 계산 — https://zi02.tistory.com/entry/전세-계약-전-등기부등본-확인하는-방법과-선순위-채권-계산

## Limitations

- This is an audit aid, not legal advice; consult a qualified attorney before signing.
- The registry extract is a snapshot; new liens can be filed between extraction and signing.
- Photos or extracted text may miss handwritten clauses or alterations; review the full original contract.

_Jeonse Radar · a hackathon project for the Nebius AI Builder Hackathon. Inference on Nebius Token Factory (api.tokenfactory.nebius.com/v1). Not legal advice._