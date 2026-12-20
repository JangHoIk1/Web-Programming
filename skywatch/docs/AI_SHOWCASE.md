# Best AI-Powered Workflow Story — building Skywatch with an AI coding partner + JetBrains tooling

*Bonus prize entry (optional) for Categories 1–3. A written case study hosted in the public repo.*

## The short version

Skywatch went from “read the 866-file GRID starter repo” to a deployed scouting app with a
validated Python pipeline and three working screens in **one evening**, by pairing an AI coding
agent with a fast, verification-heavy loop:

1. **The AI explored the licensed data** by writing throwaway streaming scripts (zstd → JSONL →
   counts) instead of opening large files by hand. That is how we learned the feed's quirks in
   minutes: `seriesState.games[0]` is *not* the current game, `team-won-round` doesn't carry the
   round number, `inventory` only exists in full states, and operator kills appear under
   `weaponKills.operator`.
2. **The AI wrote the pipeline and the app**, and each risky assumption was turned into a test or a
   measurable check (e.g. “does every cast's caster play the ability's agent in that game's lineup?”
   in `tests/test_skywatch.py`).
3. **JetBrains PyCharm 2025.3 Community was the reviewer.** The project was opened and inspected
   headlessly with a custom JetBrains inspection profile (`tools/inspection-profile.xml`) across
   Python, JavaScript, CSS and HTML. The inspection surfaced concrete bugs/smells (unused imports,
   unused locals left from an earlier iteration, a redundant-parenthesis mistake in the box-blur
   kernel) that the AI fixed in a second pass — the final PyCharm report is committed in
   `docs/evidence/pycharm-inspection/`.

## Concrete examples of the AI workflow paying off

| Moment | What the AI did | What a human alone would have done |
| --- | --- | --- |
| **Data archaeology** | Wrote 5 tiny probe scripts against one series to discover the event grammar; found that the current game must be resolved from start times (a bug that silently dropped half of every multi-map series). | Open a 1 GB decompressed feed in an editor and grep for hours. |
| **“Map art” without Riot assets** | Proposed drawing maps from where players actually stood, then implemented an occupancy → blurred → rim-lit plate renderer (`skywatch/plate.py`) and checked it visually (preview contact sheets) before wiring it in. | Either use copyrighted minimap images (not allowed) or hand-draw 13 maps. |
| **Callout names** | Found official callout coordinates via valorant-api.com, verified alignment against GRID positions numerically (median cast-to-callout distance ≈ 7 m on Haven) instead of trusting the transform blindly. | Guess callout polygons from memory. |
| **Insight wording** | Turned the same aggregate into a sentence, a confidence label and counter-strat bullets with an ability-specific template library, keeping the evidence (rounds/games/series) visible next to the claim. | Hand-write a scouting report for each opponent. |
| **Verification loop** | Kept a Python prototype (`proto.py`) to cross-check the browser's numbers — e.g. *G2 Esports · Ascent · Razorvine · B Site = 66/103 rounds (64%)* matches in both Python and the UI. | Manually add up statistics in a spreadsheet. |
| **Environment firefighting** | When PyCharm's inspection died with a JVM out-of-memory error in a 4 GB container, the AI read the JVM error, tuned `pycharm64.vmoptions` (heap, metaspace, code cache) and re-ran the inspection to completion. | Give up on the IDE check. |

## What the AI did *not* do

* It did not fabricate data. Every number in the UI is computed from the local GRID clone; the public
  demo is explicitly labelled **DEMO DATA · SIMULATED** and built by `scripts/build_demo.py`.
* It did not redistribute licensed data. The dataset build output (`web/live-data.js`, `data/`) is
  git-ignored; the public site only ships the synthetic dataset and aggregate screenshots.
* It did not claim tool usage that didn't happen. The JetBrains tool actually used is PyCharm
  Community; the JetBrains Account and trial-code welcome tasks were set up during registration.

## Tooling summary for the judges

* **JetBrains tool**: PyCharm 2025.3 Community Edition — headless project inspection
  (`pycharm.sh inspect`), custom inspection profile, findings fixed, report committed.
* **AI coding partner**: a Claude-based agent inside the Pickle workspace (data probing, pipeline,
  frontend, tests, documentation, video script).
* **Result**: 3,200+ lines of Python/JS/CSS/HTML, 9 passing tests, 29 inspection report files,
  4 evidence screenshots, a 3-minute demo video and a deployed public demo.
