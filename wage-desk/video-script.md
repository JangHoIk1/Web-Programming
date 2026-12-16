# 데모 영상 촬영 대본 — Wage Desk (2분 이내, 규정상 반드시 본인 육성)

규정 원문: "Include a video of you demonstrating your Project in a browser … **must include the
Entrant explaining the Project (not AI generated)** … must be uploaded to and made publicly
visible on YouTube". 그래서 (1) 화면 녹화, (2) 대표님 목소리, (3) YouTube 공개 업로드가 필요합니다.
아래 대본은 1분 50초 기준입니다. 그대로 읽지 않으셔도 되고, 요점만 살려 편하게 말하시면 됩니다.

## 촬영 준비 (5분)

1. 크롬 창 하나만 띄우고 창 크기는 **1440×900** 정도, 배율 100%. 북마크 바는 숨기기(Ctrl+Shift+B).
2. 주소: `https://janghoik1.github.io/Web-Programming/wage-desk/`
3. 마이크는 조용한 방에서, 이어폰 마이크면 충분합니다. **배경음악 금지**(규정: 저작권 음악 불가).
4. 녹화는 Windows면 `Win + G`(Xbox Game Bar) 또는 OBS, Mac이면 `Cmd + Shift + 5`.
   마이크 트랙이 함께 녹음되는지 꼭 확인하세요.
5. 페이지를 새로 고쳐 처음 상태(5인 이상 · 시급 10,000원 · 주 20시간 · 주 4일 · 8개월)로 맞춥니다.

## 대본

### 0:00–0:12 — 인트로 (화면: 히어로 영역)
> "안녕하세요, 장호익입니다. 이건 Wage Desk, 한국 아르바이트 임금 규칙을 코드로 계산해서
> 누구나 — 사람이든 다른 AI 에이전트든 — 물어볼 수 있게 만든 웹사이트입니다."

### 0:12–0:34 — 문제 (화면: 계산기 영역으로 살짝 스크롤)
> "2026년 최저임금은 시급 10,320원입니다. 그런데 10,000원을 주는 가게가 얼마나 많은지 아시죠?
> 한 시간에 320원, 한 달이면 3만 원이 넘습니다. 그리고 4명짜리 가게는 주휴수당을 안 줘도 된다고
> 아는 사장님이 많은데, 그건 틀렸습니다. 근로기준법 제55조는 5인 미만에도 적용됩니다.
> 이걸 매번 변호사 블로그에서 찾아 읽는 대신, 계산되게 만들었습니다."

### 0:34–1:00 — 계산 (화면: 결과 카드 조작)
> "지금 화면에 20시간, 시급 1만 원, 8개월 근무가 들어가 있습니다. 결과는 한 달 104만 원,
> 최저임금 미달 3만 3,370원, 주휴수당 한 달 17만 3,800원."
>
> *(시급 칸을 10,320으로 바꾸고 Calculate 클릭)*
> "시급을 최저임금으로 올리면 최저임금 카드가 OK로 바뀝니다."
>
> *(주 소정근로시간을 14로 바꾸고 Calculate)*
> "주 14시간으로 줄이면 주휴수당이 사라집니다. 15시간이 기준이니까요."
>
> *(사업장 규모를 'Fewer than 5 employees'로 바꾸고 Calculate)*
> "5인 미만으로 바꾸면 연차는 적용되지 않습니다. 대신 주휴수당은 그대로 남습니다. 이게 핵심입니다."

### 1:00–1:22 — 문자 만들기 (화면: Draft 버튼 → 편지 섹션)
> "여기서 끝이 아닙니다. 'Draft the message to my employer'를 누르면 — 사장님께 보낼 문자를
> 같은 숫자로 만들어 줍니다. 최저임금 미달분, 주휴수당, 근거 조문까지 들어갑니다.
> 이 문자는 절대 자동으로 발송하지 않습니다. 본인이 읽고 보내는 겁니다."
>
> *(편지가 나오면 스크롤해서 금액 부분을 보여 주고, 다시 위로)*

### 1:22–1:42 — 에이전트와 공개 (화면: Ask 섹션 → 주소창에 agent-manifest.json)
> "AI 키를 넣으면 채팅으로도 같은 계산을 합니다. 중요한 건, 이 사이트의 규칙과 계산이 전부
> 공개 JSON으로 배포된다는 점입니다. 그래서 다른 사이트의 에이전트가 이 데스크를 직접 호출해서
> 같은 답을 받을 수 있습니다. 방문자가 입력한 근무 조건은 브라우저 밖으로 나가지 않습니다."
>
> *(주소창에 `https://janghoik1.github.io/Web-Programming/wage-desk/agent-manifest.json` 입력 → JSON 보여 주기)*

### 1:42–1:50 — 마무리 (화면: 히어로로 돌아가기)
> "코드는 MIT 라이선스로 공개했고, 규칙은 조문별로 출처를 달았습니다. Wage Desk였습니다. 감사합니다."

## 업로드 (YouTube)

- 제목: `Wage Desk — Korea's 2026 part-time pay, computed in code (Open Agentic Web Challenge)`
- 공개 범위: **공개(Public)** — 규정상 "publicly visible" 필수
- 설명란:
  ```
  Wage Desk (임금 데스크) — an open agentic website that computes Korea's 2026 minimum-wage
  gap, weekly holiday pay (주휴수당), annual leave (연차) and severance pay (퇴직금) from the
  statutes, drafts the message to the employer, and publishes its rules so any other agent
  can call it.

  Live site: https://janghoik1.github.io/Web-Programming/wage-desk/
  Network URL: https://janghoik1.github.io/Web-Programming/wage-desk/wage_desk
  Source (MIT): https://github.com/JangHoIk1/wage-desk
  ```
- 업로드 후 **링크만** 알려 주시면 제가 Devpost 제출 폼에 넣고 최종 제출합니다.

## 촬영 체크리스트

- [ ] 브라우저에서 실제로 동작하는 화면이 나온다 (규정)
- [ ] 본인 목소리로 설명한다 (AI 음성 금지)
- [ ] 2분을 넘기지 않는다 (심사위원은 2분까지만 본다)
- [ ] 저작권 음악·타사 상표가 없다
- [ ] YouTube에 **공개**로 올라가 있다
