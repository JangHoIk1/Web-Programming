#!/usr/bin/env python3
"""Capture documentation screenshots of the static web app (Playwright Chromium).

Usage:
    python scripts/capture_web.py [--out docs/screenshots]

The app is opened from disk (file://), so what you see is the exact page the
judges get on GitHub Pages.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHROME = os.environ.get(
    "STELLARHOLD_CHROME",
    "/workspace/.pw-browsers/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell",
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "docs" / "screenshots"))
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    url = (ROOT / "web" / "index.html").resolve().as_uri()

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"])
        page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1.5)
        page.goto(url)
        page.wait_for_timeout(600)

        # 1 · overview (live testnet evidence, run #2)
        page.screenshot(path=str(out / "01-overview.png"))
        page.evaluate("window.scrollTo(0, 640)")
        page.wait_for_timeout(150)
        page.screenshot(path=str(out / "02-milestones-timeline.png"))
        page.evaluate("window.scrollTo(0, 0)")

        # 2 · manifest builder
        page.click("button[data-tab=builder]")
        page.wait_for_timeout(250)
        page.screenshot(path=str(out / "03-manifest-builder.png"))

        # 3 · claim window simulator on the live run #2 manifest, 12:20 UTC
        page.click("button[data-tab=window]")
        page.wait_for_timeout(250)
        page.select_option("#sim-source", "run2")
        page.wait_for_timeout(200)
        page.evaluate(
            "sim.t = Math.floor(Date.parse('2026-12-21T12:20:00Z')/1000); sim.min = Math.floor(Date.parse('2026-12-21T12:14:28Z')/1000) - 7200; sim.max = Math.floor(Date.parse('2026-12-21T12:28:43Z')/1000) + 7200; renderSim();"
        )
        page.wait_for_timeout(150)
        page.screenshot(path=str(out / "04-claim-window.png"))

        # 4 · verify on-chain: anchor + balance inspector against live Horizon
        page.click("button[data-tab=verify]")
        page.wait_for_timeout(250)
        page.click("#v-verify")
        page.wait_for_timeout(2500)
        page.screenshot(path=str(out / "05-verify-anchor.png"))
        page.click("#v-inspect")
        page.wait_for_timeout(2500)
        page.screenshot(path=str(out / "06-verify-balance.png"))
        browser.close()
    print("screenshots written to", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
