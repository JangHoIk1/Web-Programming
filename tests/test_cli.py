"""CLI and report tests: exit codes, JSON, HTML."""

import json
import os

from ifs_lens.cli import main, parse_size
from ifs_lens.report import human_bytes

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SYSROOT = os.path.join(ROOT, "examples", "sysroot-fixture")
CLEAN = os.path.join(ROOT, "examples", "qemu-aarch64.build")
BROKEN = os.path.join(ROOT, "examples", "broken", "ifs-aarch64-broken.build")


def test_clean_example_exits_zero(capsys):
    assert main(["analyze", CLEAN, "--sysroot", SYSROOT, "--no-color"]) == 0
    out = capsys.readouterr().out
    assert "no findings" in out
    assert "aarch64le" in out


def test_broken_example_exits_one_and_names_the_findings(capsys):
    assert main(["analyze", BROKEN, "--sysroot", SYSROOT, "--no-color"]) == 1
    out = capsys.readouterr().out
    assert "missing-shared-lib" in out
    assert "duplicate-target" in out


def test_json_report_is_machine_readable(capsys):
    assert main(["analyze", BROKEN, "--sysroot", SYSROOT, "--json"]) == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["schema"] == 1
    assert payload["tool"] == "ifs-lens"
    assert payload["totals"]["modules"] > 0
    assert payload["cpu"] == "aarch64le"
    assert any(module["elf"] for module in payload["modules"])


def test_html_report_is_written(tmp_path, capsys):
    target = tmp_path / "report.html"
    main(["analyze", CLEAN, "--sysroot", SYSROOT, "--html", str(target), "--no-color"])
    text = target.read_text(encoding="utf-8")
    assert "ifs-lens report" in text
    assert "libc.so" in text
    assert 'id="ifs-lens-data"' in text


def test_strict_turns_warnings_into_a_failure(tmp_path, capsys):
    buildfile = tmp_path / "warn.build"
    buildfile.write_text(
        "[search=${QNX_TARGET}/aarch64le/lib]\n[virtual=aarch64le,elf] .bootstrap = {\n"
        "    startup-aarch64-qemu-virt\n    procnto-v8\n}\n[preserve]\nlibc.so\n",
        encoding="utf-8",
    )
    assert main(["analyze", str(buildfile), "--sysroot", SYSROOT, "--no-color"]) == 0
    assert main(["analyze", str(buildfile), "--sysroot", SYSROOT, "--no-color", "--strict"]) == 1


def test_explain_and_rules():
    assert main(["explain", "missing-shared-lib"]) == 0
    assert main(["explain", "not-a-code"]) == 2
    assert main(["rules"]) == 0


def test_missing_buildfile_is_a_usage_error():
    assert main(["analyze", "/nonexistent/x.build"]) == 2


def test_parse_size_units():
    assert parse_size("8M") == 8 * 1024 ** 2
    assert parse_size("512k") == 512 * 1024
    assert parse_size("1MiB") == 1024 ** 2
    assert parse_size("4096") == 4096


def test_human_bytes():
    assert human_bytes(0) == "0 B"
    assert human_bytes(2048) == "2.0 KiB"
    assert human_bytes(1024 ** 2) == "1.0 MiB"
