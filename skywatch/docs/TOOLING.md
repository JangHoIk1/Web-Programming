# Tooling Explanation — which JetBrains tools were used, and what each did

## JetBrains tool actually used for the build

**PyCharm 2025.3 Community Edition** (JetBrains, build `PY-253.28294.336`, bundled JBR 21.0.8).

| What PyCharm did | How it was used on this project |
| --- | --- |
| **Project model & indexing** | Opened `skywatch/` as a Python project (headless CLI session), indexed the `skywatch` package, `scripts/`, `tests/`, and the static web app (`web/index.html`, `styles.css`, `app.js`). |
| **Code inspection (Python + JS + CSS + HTML)** | Ran the JetBrains inspection engine headlessly with the project profile in [`tools/inspection-profile.xml`](../tools/inspection-profile.xml): `pycharm.sh inspect <project> tools/inspection-profile.xml <out> -format json`. The full report is kept in [`docs/evidence/pycharm-inspection/`](evidence/pycharm-inspection/) (29 inspection result files across Python, JavaScript, CSS and HTML). |
| **Findings acted on** | The inspection caught real issues that were fixed before submission: unused imports (`skywatch/make_plates.py`, `skywatch/presence.py`, `tests/test_skywatch.py`), unused locals (`session_game_hint` in `skywatch/ingest.py`, unused parameters in `scripts/build_demo.py`), a redundant-parenthesis slip in the box-blur kernel (`skywatch/plate.py`, now covered by a unit test that compares the blur against a direct window average), and a leftover unused `sides` mapping. In the final run, Python *unused imports / unused locals / redundant parentheses* findings are all **0**. |
| **Tests** | `pytest` suite (`tests/test_skywatch.py`, 8 tests) run from the project: round-phase logic, between-rounds cast assignment, valorant-api coordinate transform, plate renderer, synthetic-dataset consistency, and a smoke test that parses a real GRID series when `STL_DATA_DIR` is present. |

### About the remaining inspection findings (transparent)

The headless CI-style session has no interpreter configured and no GUI, so a few categories are
environment noise rather than code issues:

* `PyInterpreterInspection` (12) — “No Python interpreter configured for the project” (headless
  server session; tests were run with the system Python 3.12).
* `PyRelativeImportInspection` (14) — the offline inspector does not treat `skywatch/` as the
  package root; `python -m skywatch.*` resolves the same imports correctly.
* `PyTypeHintsInspection` (9) — same root cause (builtins unresolved without an interpreter).
* `PyProtectedMemberInspection` (2) — the test file imports `_RoundIndex` / `_phase` on purpose.
* `PyInconsistentReturnsInspection` (1) — `read_jsonl_zst` is a generator (the stub's `return` is
  fine at runtime).
* `PyShadowingNamesInspection` (18), `SpellCheckingInspection` (dominates the total; it scans the
  Korean/VALORANT vocabulary and the JSON inspection reports itself) — style/spelling only, left as-is.
* JavaScript `JSUnresolvedReference` (45) — `app.js` intentionally reads the dataset globals
  (`window.SKYWATCH_LIVE` / `window.SKYWATCH_DEMO`) and DOM ids defined in `index.html`.

The report in `docs/evidence/pycharm-inspection/` was produced by:
```
pycharm.sh inspect ../skywatch tools/inspection-profile.xml /tmp/inspect_out -format json -v1
```
(the session log is `pycharm-inspect.log` in the same folder).

### Also JetBrains in the product itself

* **JetBrains Mono** is the UI's numeric/mono typeface (round counts, evidence chips, zone labels).
* A JetBrains Account (`Hoik Jang`, created for the hackathon) was registered for the Cloud9 ×
  JetBrains event; the welcome task list links to the All Products Pack / AI Ultimate codes.
* PyCharm Community (free, open source) was chosen deliberately so the whole build and validation
  runs without a licence, a card, or a paid subscription.

### Reproducing the JetBrains step

```bash
# PyCharm Community 2025.3 (Linux tarball) with a smaller VM heap for a 4 GB container:
#   -Xms64m -Xmx800m -XX:ReservedCodeCacheSize=128m -XX:MaxMetaspaceSize=520m
bin/pycharm.sh inspect ../skywatch tools/inspection-profile.xml /tmp/inspect_out -format json -v1
```

The inspection results are plain JSON (one file per inspection tool) — see
[`docs/evidence/pycharm-inspection/`](evidence/pycharm-inspection/).
