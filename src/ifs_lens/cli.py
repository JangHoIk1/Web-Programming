"""Command line entry point for ifs-lens."""

from __future__ import annotations

import argparse
import os
import re
import sys
from typing import List, Optional

from . import __version__
from .buildfile import default_variables, parse_file
from .checks import analyze
from .report import render_html, render_json, render_text

RULES = {
    "missing-file": "mkifs resolves each entry against the CWD, the search attribute, then $QNX_TARGET; "
    "a miss aborts the build after the bootstrap stage.",
    "duplicate-target": "two entries that land on the same image path are an error for mkifs unless "
    "+dupignore is set on one of them.",
    "unknown-attribute": "the attribute is not in the QNX SDP 8.0 mkifs attribute list; it is probably a typo.",
    "undefined-variable": "the variable is not in the environment mkifs expands; it stays literal in the path.",
    "arch-mismatch": "mkifs copies what it is given; a foreign architecture binary only fails on the target.",
    "missing-shared-lib": "mkifs autoso=list reports needed shared objects missing from the image; "
    "autoso=add adds them, and +optional downgrades the failure to a warning.",
    "autolink": "with autolink on, a shared object is installed under its SONAME and the version-less "
    "name becomes a symlink to it.",
    "start-missing": "a command the startup script runs must be in the image, or the boot stops there.",
    "unused-binary": "an executable in the image that the script never starts is image weight.",
    "loader-path": "the image root is mounted at /proc/boot on the target; shared objects at the root "
    "need /proc/boot on LD_LIBRARY_PATH.",
    "no-bootstrap": "an image without a .bootstrap section cannot boot.",
    "no-startup": "the .bootstrap section must include the startup-* binary for the board.",
    "size-budget": "the sum of the modules is over the budget given with --max-size.",
    "unterminated-block": "a block opened with '{' must be closed by a line that is only '}'.",
}


def parse_size(text: str) -> int:
    value = text.strip().lower().replace("_", "")
    multipliers = {"k": 1024, "kb": 1024, "kib": 1024, "m": 1024 ** 2, "mb": 1024 ** 2,
                   "mib": 1024 ** 2, "g": 1024 ** 3, "gb": 1024 ** 3, "gib": 1024 ** 3}
    for suffix, factor in sorted(multipliers.items(), key=lambda item: -len(item[0])):
        if value.endswith(suffix):
            return int(float(value[: -len(suffix)]) * factor)
    return int(float(value))


def _processor_from_file(path: str) -> Optional[str]:
    """Read the processor out of ``[virtual=<cpu>,elf]`` before parsing.

    Parsing needs $PROCESSOR for the search paths, and the buildfile itself is
    where the target architecture is written down.
    """

    pattern = re.compile(r"virtual\s*=\s*([A-Za-z0-9_-]+)")
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            for _index, line in enumerate(handle):
                if _index > 200:
                    break
                match = pattern.search(line)
                if match:
                    return match.group(1)
    except OSError:
        return None
    return None


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ifs-lens",
        description="Static analyzer for QNX SDP 8.0 system image buildfiles (mkifs input).",
    )
    parser.add_argument("--version", action="version", version=f"ifs-lens {__version__}")
    subparsers = parser.add_subparsers(dest="command")

    analyze_parser = subparsers.add_parser("analyze", help="analyze a buildfile")
    analyze_parser.add_argument("buildfile", help="path to the .build file used by mkifs")
    analyze_parser.add_argument("--sysroot", help="path to $QNX_TARGET (the target tree of a QNX SDP install)")
    analyze_parser.add_argument("--processor", help="QNX processor name, for example aarch64le")
    analyze_parser.add_argument("--processor-base", help="PROCESSOR_BASE, for example aarch64")
    analyze_parser.add_argument("--cwd", help="directory mkifs is run from (default: the buildfile's directory)")
    analyze_parser.add_argument("--max-size", help="fail when the image is bigger than this (8M, 512K, bytes)")
    analyze_parser.add_argument("--json", action="store_true", help="print the JSON report instead of text")
    analyze_parser.add_argument("--html", metavar="FILE", help="also write a static HTML report")
    analyze_parser.add_argument("--strict", action="store_true", help="exit non-zero on warnings too")
    analyze_parser.add_argument("--no-modules", action="store_true", help="hide the module list in the text report")
    analyze_parser.add_argument("--no-color", action="store_true", help="never use ANSI colours")

    dump_parser = subparsers.add_parser("dump", help="print the parsed buildfile as JSON")
    dump_parser.add_argument("buildfile")
    dump_parser.add_argument("--sysroot")
    dump_parser.add_argument("--processor")

    explain_parser = subparsers.add_parser("explain", help="explain a finding code")
    explain_parser.add_argument("code")

    subparsers.add_parser("rules", help="list the checks and what they mirror")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 2

    if args.command == "explain":
        text = RULES.get(args.code)
        if text is None:
            print(f"unknown code: {args.code}", file=sys.stderr)
            return 2
        print(f"{args.code}: {text}")
        return 0

    if args.command == "rules":
        for code in sorted(RULES):
            print(f"{code}\n    {RULES[code]}")
        return 0

    if not os.path.exists(args.buildfile):
        print(f"ifs-lens: no such buildfile: {args.buildfile}", file=sys.stderr)
        return 2

    processor = args.processor or _processor_from_file(args.buildfile)
    variables = default_variables(args.sysroot, processor)
    buildfile = parse_file(args.buildfile, variables)

    if args.command == "dump":
        import json

        print(json.dumps(buildfile.as_dict(), indent=2, ensure_ascii=False))
        return 0

    max_size = parse_size(args.max_size) if args.max_size else None
    analysis = analyze(
        buildfile,
        cwd=args.cwd,
        sysroot=args.sysroot,
        processor=processor,
        processor_base=args.processor_base,
        max_size=max_size,
    )

    if args.json:
        print(render_json(analysis))
    else:
        color = sys.stdout.isatty() or os.environ.get("CLICOLOR_FORCE") == "1"
        print(render_text(analysis, color=color and not args.no_color, show_modules=not args.no_modules))

    if args.html:
        directory = os.path.dirname(os.path.abspath(args.html))
        os.makedirs(directory, exist_ok=True)
        with open(args.html, "w", encoding="utf-8") as handle:
            handle.write(render_html(analysis))
        if not args.json:
            print(f"\nHTML report: {args.html}")

    if analysis.errors:
        return 1
    if args.strict and analysis.warnings:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
