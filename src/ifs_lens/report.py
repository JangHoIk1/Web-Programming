"""Rendering: a terminal report, a JSON document for CI, and a static HTML page."""

from __future__ import annotations

import html
import json
import os
from typing import List

from .checks import Analysis
from .buildfile import Issue

LEVEL_ORDER = {"error": 0, "warning": 1, "info": 2}
LEVEL_LABEL = {"error": "E", "warning": "W", "info": "I"}
LEVEL_COLOR = {"error": "\033[31m", "warning": "\033[33m", "info": "\033[36m"}
RESET = "\033[0m"
BOLD = "\033[1m"
DIM = "\033[2m"


def human_bytes(value: int) -> str:
    units = ["B", "KiB", "MiB", "GiB"]
    size = float(value)
    for unit in units:
        if size < 1024 or unit == units[-1]:
            if unit == "B":
                return f"{int(size)} B"
            return f"{size:.1f} {unit}"
        size /= 1024
    return f"{value} B"


def _bar(fraction: float, width: int = 18) -> str:
    filled = max(0, min(width, int(round(fraction * width))))
    return "#" * filled + "." * (width - filled)


def render_text(analysis: Analysis, color: bool = True, show_modules: bool = True) -> str:
    def paint(text: str, *codes: str) -> str:
        if not color:
            return text
        return "".join(codes) + text + RESET

    lines: List[str] = []
    lines.append(paint("ifs-lens", BOLD) + paint(" — QNX system image buildfile analyzer", DIM))
    lines.append(f"buildfile : {analysis.buildfile.path}")
    lines.append(f"target    : {analysis.cpu or 'unknown'}")
    if analysis.sysroot:
        lines.append(f"sysroot   : {analysis.sysroot}")
    else:
        lines.append("sysroot   : (not given — $QNX_TARGET paths were not searched)")

    lines.append("")
    lines.append(
        paint(
            f"image: {len(analysis.modules)} modules, {human_bytes(analysis.total_bytes)}",
            BOLD,
        )
    )
    if show_modules and analysis.modules:
        sysroot_abs = os.path.abspath(analysis.sysroot) if analysis.sysroot else None

        def label(module) -> str:
            if module.elf and module.elf.soname and module.elf.soname != os.path.basename(module.target):
                return f"{module.target} -> {module.elf.soname}"
            return module.target

        labelled = [(label(module), module) for module in sorted(analysis.modules, key=lambda item: -item.size)]
        width = min(max((len(name) for name, _module in labelled), default=10), 46)
        for name, module in labelled[:16]:
            origin = module.host or ("inline" if module.inline else "missing")
            if sysroot_abs and module.host and module.host.startswith(sysroot_abs):
                origin = "$QNX_TARGET/" + os.path.relpath(module.host, sysroot_abs)
            if len(origin) > 56:
                origin = "…" + origin[-55:]
            lines.append(
                "  "
                + name.ljust(width)
                + human_bytes(module.size).rjust(10)
                + paint(f"  <- {origin}", DIM)
            )
        if len(analysis.modules) > 16:
            lines.append(paint(f"  … {len(analysis.modules) - 16} more", DIM))

    directories = analysis.by_directory()
    if len(directories) > 1:
        lines.append("")
        lines.append(paint("size by directory", BOLD))
        largest = max(size for _name, _count, size in directories) or 1
        for name, count, size in directories[:8]:
            lines.append(
                "  "
                + name.ljust(22)
                + _bar(size / largest)
                + " "
                + human_bytes(size).rjust(9)
                + paint(f"  {count} files", DIM)
            )

    errors = analysis.errors
    warnings = analysis.warnings
    infos = [issue for issue in analysis.issues if issue.level == "info"]
    lines.append("")
    summary = f"findings: {len(errors)} error(s), {len(warnings)} warning(s), {len(infos)} note(s)"
    lines.append(paint(summary, BOLD))
    for issue in sorted(analysis.issues, key=lambda item: (LEVEL_ORDER[item.level], item.line, item.code)):
        marker = LEVEL_LABEL[issue.level]
        marker_color = LEVEL_COLOR[issue.level]
        location = f"line {issue.line}" if issue.line else "image"
        lines.append(
            "  "
            + paint(marker, marker_color)
            + " "
            + location.ljust(9)
            + " "
            + issue.code.ljust(20)
            + " "
            + issue.message
        )
    if not analysis.issues:
        lines.append("  " + paint("no findings", "\033[32m"))
    return "\n".join(lines)


def render_json(analysis: Analysis) -> str:
    payload = analysis.as_dict()
    payload["tool"] = "ifs-lens"
    payload["schema"] = 1
    return json.dumps(payload, indent=2, ensure_ascii=False)


def render_html(analysis: Analysis, title: str = "ifs-lens report") -> str:
    payload = analysis.as_dict()
    rows = []
    for module in sorted(analysis.modules, key=lambda item: (-item.size, item.target)):
        elf = module.elf
        arch = elf.machine_name if elf else "—"
        soname = elf.soname or "—" if elf else "—"
        rows.append(
            "<tr>"
            f"<td class='mono'>{html.escape(module.target)}</td>"
            f"<td class='num'>{human_bytes(module.size)}</td>"
            f"<td>{html.escape(arch)}</td>"
            f"<td class='mono'>{html.escape(soname)}</td>"
            f"<td class='mono dim'>{html.escape(module.host or ('inline' if module.inline else 'missing'))}</td>"
            "</tr>"
        )
    findings = []
    for issue in sorted(analysis.issues, key=lambda item: (LEVEL_ORDER[item.level], item.line)):
        findings.append(
            f"<li class='{issue.level}'><span class='tag'>{LEVEL_LABEL[issue.level]}</span>"
            f"<span class='code'>{html.escape(issue.code)}</span>"
            f"<span class='where'>{('line %d' % issue.line) if issue.line else 'image'}</span>"
            f"{html.escape(issue.message)}</li>"
        )
    directory_rows = "".join(
        f"<tr><td class='mono'>{html.escape(name)}</td><td class='num'>{count}</td>"
        f"<td class='num'>{human_bytes(size)}</td></tr>"
        for name, count, size in analysis.by_directory()
    )
    embedded = json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{html.escape(title)}</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin: 0; padding: 32px 40px 64px; background: #101418; color: #d7dde3;
         font: 14px/1.5 "Helvetica Neue", Arial, sans-serif; }}
  h1 {{ font-size: 20px; margin: 0 0 4px; letter-spacing: .2px; }}
  h2 {{ font-size: 15px; margin: 32px 0 10px; color: #9fb3c8; text-transform: uppercase;
        letter-spacing: .8px; }}
  .sub {{ color: #7d8b99; margin-bottom: 24px; }}
  .cards {{ display: flex; gap: 12px; flex-wrap: wrap; }}
  .card {{ background: #171d23; border: 1px solid #232c34; border-radius: 8px;
           padding: 12px 16px; min-width: 120px; }}
  .card b {{ display: block; font-size: 20px; color: #e8eef4; }}
  .card span {{ color: #7d8b99; font-size: 12px; }}
  table {{ border-collapse: collapse; width: 100%; }}
  th, td {{ text-align: left; padding: 6px 10px; border-bottom: 1px solid #1d252c; }}
  th {{ color: #7d8b99; font-weight: 500; font-size: 12px; text-transform: uppercase; }}
  .mono {{ font-family: "SFMono-Regular", Menlo, Consolas, monospace; font-size: 12.5px; }}
  .dim {{ color: #6b7a88; }}
  .num {{ text-align: right; font-variant-numeric: tabular-nums; }}
  ul.findings {{ list-style: none; padding: 0; margin: 0; }}
  ul.findings li {{ padding: 8px 12px; border-left: 3px solid #2a333c; background: #141a20;
                    margin-bottom: 6px; border-radius: 0 6px 6px 0; }}
  ul.findings li.error {{ border-color: #e5534b; }}
  ul.findings li.warning {{ border-color: #d29922; }}
  ul.findings li.info {{ border-color: #3b82f6; }}
  .tag {{ font-weight: 700; margin-right: 8px; }}
  li.error .tag {{ color: #e5534b; }}
  li.warning .tag {{ color: #d29922; }}
  li.info .tag {{ color: #3b82f6; }}
  .code {{ font-family: monospace; font-size: 12px; color: #9fb3c8; margin-right: 8px; }}
  .where {{ color: #6b7a88; font-size: 12px; margin-right: 8px; }}
</style>
</head>
<body>
  <h1>ifs-lens report</h1>
  <div class="sub">{html.escape(analysis.buildfile.path)} · target {html.escape(analysis.cpu or "unknown")}
    {(" · sysroot " + html.escape(analysis.sysroot)) if analysis.sysroot else ""}</div>
  <div class="cards">
    <div class="card"><b>{len(analysis.modules)}</b><span>modules</span></div>
    <div class="card"><b>{human_bytes(analysis.total_bytes)}</b><span>image size</span></div>
    <div class="card"><b>{len(analysis.errors)}</b><span>errors</span></div>
    <div class="card"><b>{len(analysis.warnings)}</b><span>warnings</span></div>
    <div class="card"><b>{len(analysis.started)}</b><span>start commands</span></div>
  </div>
  <h2>Findings</h2>
  <ul class="findings">{''.join(findings) or '<li>no findings</li>'}</ul>
  <h2>Modules</h2>
  <table><thead><tr><th>target</th><th class="num">size</th><th>arch</th><th>SONAME</th><th>source</th></tr></thead>
  <tbody>{''.join(rows)}</tbody></table>
  <h2>Size by directory</h2>
  <table><thead><tr><th>path</th><th class="num">files</th><th class="num">bytes</th></tr></thead>
  <tbody>{directory_rows}</tbody></table>
  <script type="application/json" id="ifs-lens-data">{embedded}</script>
</body>
</html>
"""
