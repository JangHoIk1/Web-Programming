# Devpost submission — Open Agentic Web Challenge

**Project name:** Wage Desk (임금 데스크)
**Live site:** https://janghoik1.github.io/Web-Programming/wage-desk/
**Network URL (for agents):** https://janghoik1.github.io/Web-Programming/wage-desk/wage_desk
**Category/track:** agentified website + a callable rule desk
**Licence:** MIT · **Built:** 2026-12-14 · **Rules version:** 2026-12-14

---

## Tagline

Korea's 2026 part-time pay rules, worked out in code, published for any agent to call —
and the visitor's hours never leave their browser.

## The problem

Korea has millions of part-time and short-hour workers, and the single most common wage
dispute is not a mystery: it is arithmetic that nobody does.

- The 2026 minimum wage is **₩10,320 an hour** (고용노동부고시 제2025-47호). A shop paying
  ₩10,000 is breaking the law by ₩320 an hour, and nobody adds that up over a month.
- **주휴수당** (weekly holiday pay) is owed to anyone working 15 hours or more a week who
  attends every scheduled day — and, contrary to what many small employers believe, it is
  owed in workplaces **with fewer than 5 employees** too (근로기준법 제55조 제1항).
- Annual leave and severance pay follow formulas (제60조, 근로자퇴직급여 보장법 제8조) that
  a 20-year-old on their first job has no reason to know.

The information exists. It is scattered across statutes, notices and lawyer blogs, and it
arrives as prose when what the worker needs is a number and a message to send.

## What Wage Desk does

1. **It computes.** Enter the contract's hours, days, hourly rate, months worked and
   workplace size. The page returns the minimum-wage gap, weekly holiday pay, accrued annual
   leave and severance pay — every won computed by `wage-engine.js` from `wage-rules.js`.
2. **It cites.** Each line carries the article it comes from and a link to the source, with
   the date the rule was checked. A published `wage-rules-2026.json` holds the same rules as
   machine-readable data.
3. **It drafts the message.** One click writes the Korean message that asks the employer for
   the difference, quoting the amount and the statute. The desk sends nothing: the worker
   reads it and sends it.
4. **It answers as an agent.** The assistant explains a rule, asks for the missing detail,
   computes a what-if, and drafts the letter — using the same site actions the page uses, so
   the chat and the page can never disagree.
5. **It can be called.** `compute_entitlements` and `get_rules` are shared through the action
   bridge with **every** site (`callerOrigins: ["*"]`), because they return only published
   rules or a computation of the caller's own arguments. A university job board's assistant,
   a union's assistant or a payroll app can ask this desk "what is this contract owed?" without
   the worker typing anything twice — and without the desk ever seeing their page.

## How it is built (Open Agentic Web MVP Profile 0.3)

| Requirement | Here |
| --- | --- |
| A public `.json` describing an agent network and its capabilities | `agent-manifest.json` → `wage_desk.network.json`, built by the official `build_network.mjs` |
| A runtime that runs the network in the browser | `runtime/` — the agentify-website copy of nsdeploy's runtime, unchanged |
| An interface to interact with the network | the **Ask Wage Desk** section, plus the calculator the network acts on |
| An optional interface for the LLM and key | ⚙ AI model settings — BYOK, or OpenRouter/Otari sign-in; the site pays for nothing |
| The network interacts with the website, and can be called by other agentic websites | four `website_*` site actions, and a bridge that shares two reads with every origin |

- **Data, not code.** The network is HOCON compiled to data; every instruction is public.
- **The model never does arithmetic.** Amounts come from site actions; the instructions forbid
  invented figures. A judge can recompute every number by hand from `wage-engine.js`.
- **No server, no account, no key to see the numbers.** The calculator is deterministic and
  keyless; the assistant is optional.
- **Private by construction.** The profile lives in page memory. A fresh page starts from the
  defaults. Nothing is stored, sent or logged, and the bridge frame has no access to the page.
- **Honest scope.** The site says what it does not do — insurance and tax deductions, premium
  pay, retirement pensions, whether a contract clause is lawful, non-Korean jurisdictions —
  and the agent is instructed to say so rather than improvise.

## What was deliberately not built

- **No sending.** A message that leaves the site on the worker's behalf would need their
  confirmation and their account; the desk stops at the draft.
- **No write shared with callers.** A caller can compute, not change anything here.
- **No risky precision.** Severance is labelled an estimate: 3 months' wage ÷ 91 days, with
  the page explaining that the exact figure divides by the real calendar days and never falls
  below the ordinary wage.

## Potential impact

The audience is specific: a part-timer in a 3-person shop, a 20-year-old on their first
contract, and the small employer who genuinely does not know that 주휴수당 survives the
5-employee threshold. The demo shows the desk producing the exact monthly shortfall and a
sendable message in under a minute, with no AI key, no sign-up and no data leaving the tab.

Built and shared with the community while making this: a **zero-dependency Korean part-time
pay engine** (`wage-engine.js`, pure functions, no DOM, no model, importable by any site or
Node script), the **published rule card** (`wage-rules-2026.json`) with statute and source
per rule, and the test suite that pins each rule's boundary cases — all MIT, all reusable by
anyone building a labour or payroll agent.

## Testing instructions (for judges)

1. Open https://janghoik1.github.io/Web-Programming/wage-desk/. No key, no sign-in. The result panel is
   already filled in for 20 hours a week at ₩10,000 in a 5+ employee workplace.
2. Change the hourly wage to 10320: the minimum-wage card turns to OK. Set hours to 14: the
   holiday pay disappears. Switch the workplace to "fewer than 5": annual leave disappears
   while weekly holiday pay stays.
3. Press **Draft the message to my employer**: the Korean message appears with the same
   numbers.
4. For the agent: in **Ask Wage Desk**, add a provider key (or Connect with OpenRouter), then
   try the sample questions — for example "My employer says a 4-person shop owes no weekly
   holiday pay. Is that right?"
5. For the bridge: `GET https://janghoik1.github.io/Web-Programming/wage-desk/agent-manifest.json` is public
   with CORS, and the network URL above is callable from any other agentic site.
