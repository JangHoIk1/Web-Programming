"""Analysis tests: the examples in the repository and the checks they trigger."""

import os

import pytest

from ifs_lens.buildfile import default_variables, parse_text
from ifs_lens.checks import analyze

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SYSROOT = os.path.join(ROOT, "examples", "sysroot-fixture")
CLEAN = os.path.join(ROOT, "examples", "qemu-aarch64.build")
BROKEN = os.path.join(ROOT, "examples", "broken", "ifs-aarch64-broken.build")


def analyze_file(path, **kwargs):
    from ifs_lens.buildfile import parse_file

    processor = kwargs.pop("processor", "aarch64le")
    variables = default_variables(kwargs.pop("sysroot", SYSROOT), processor)
    buildfile = parse_file(path, variables)
    return analyze(buildfile, processor=processor, **kwargs)


def codes(analysis, level=None):
    return {
        issue.code
        for issue in analysis.issues
        if level is None or issue.level == level
    }


def test_the_clean_example_has_no_errors():
    analysis = analyze_file(CLEAN, sysroot=SYSROOT)
    assert analysis.errors == []
    assert analysis.cpu == "aarch64le"
    assert len(analysis.modules) == 13


def test_every_module_is_resolved_to_the_sysroot():
    analysis = analyze_file(CLEAN, sysroot=SYSROOT)
    for module in analysis.modules:
        assert module.host is not None, module.target
        assert module.host.startswith(os.path.abspath(SYSROOT))
        assert module.size > 0


def test_sonames_are_read_from_the_real_binaries():
    analysis = analyze_file(CLEAN, sysroot=SYSROOT)
    by_target = {module.target: module for module in analysis.modules}
    assert by_target["libc.so"].elf.soname == "libc.so.1"
    assert "libslog2.so.1" in by_target["slogger2"].elf.needed


def test_the_startup_script_is_parsed_in_order():
    analysis = analyze_file(CLEAN, sysroot=SYSROOT)
    assert analysis.started[0].startswith("devc-ser8250")
    assert analysis.started[-1].startswith("if_up")
    assert len(analysis.started) == 8


def test_the_broken_example_trips_every_seeded_check():
    analysis = analyze_file(BROKEN, sysroot=SYSROOT, max_size=1024 * 1024)
    found = codes(analysis)
    for expected in (
        "missing-file",
        "duplicate-target",
        "missing-shared-lib",
        "start-missing",
        "unknown-attribute",
        "arch-mismatch",
        "size-budget",
    ):
        assert expected in found, expected
    assert analysis.errors


def test_a_typo_in_a_module_name_offers_a_suggestion():
    analysis = analyze_file(BROKEN, sysroot=SYSROOT)
    missing = [issue for issue in analysis.issues if issue.code == "missing-file"]
    assert missing
    assert "devnp-emac0" in missing[0].message


def test_a_missing_shared_library_names_the_library(tmp_path):
    text = """
[virtual=aarch64le,elf] .bootstrap = {
    startup-aarch64-qemu-virt
    procnto-v8
}
[+script] .script = {
    ping 127.0.0.1
}
ping
"""
    variables = default_variables(SYSROOT, "aarch64le")
    analysis = analyze(parse_text(text, "x.build", variables), sysroot=SYSROOT, processor="aarch64le")
    messages = [issue.message for issue in analysis.issues if issue.code == "missing-shared-lib"]
    socket_message = [message for message in messages if "libsocket.so.1" in message]
    assert socket_message
    assert "found on host" in socket_message[0]


def test_dupignore_silences_the_duplicate():
    text = "[+dupignore]\nlibc.so\nlibc.so\n"
    variables = default_variables(SYSROOT, "aarch64le")
    analysis = analyze(parse_text(text, "x.build", variables), sysroot=SYSROOT, processor="aarch64le")
    assert "duplicate-target" not in codes(analysis)


def test_size_budget_is_reported_with_both_numbers():
    analysis = analyze_file(CLEAN, sysroot=SYSROOT, max_size=1024 * 1024)
    budget = [issue for issue in analysis.issues if issue.code == "size-budget"]
    assert budget and "1,048,576" in budget[0].message


def test_without_a_sysroot_the_missing_message_says_why():
    analysis = analyze_file(CLEAN, sysroot=None, processor="aarch64le")
    assert "missing-file" in codes(analysis)
    message = [issue.message for issue in analysis.issues if issue.code == "missing-file"][0]
    assert "--sysroot" in message


def test_an_image_without_bootstrap_is_flagged():
    variables = default_variables(SYSROOT, "aarch64le")
    analysis = analyze(parse_text("libc.so\n", "x.build", variables), sysroot=SYSROOT, processor="aarch64le")
    assert "no-bootstrap" in codes(analysis)


def test_findings_are_sorted_by_line():
    analysis = analyze_file(BROKEN, sysroot=SYSROOT, max_size=1024 * 1024)
    lines = [issue.line for issue in analysis.issues]
    assert lines == sorted(lines)
