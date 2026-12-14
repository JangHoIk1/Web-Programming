"""Parser tests: the grammar rules that mkifs documents, one test each."""

from ifs_lens.buildfile import (
    Attrs,
    parse_text,
    split_spec,
    split_tokens,
    strip_comment,
)


def build(text, variables=None):
    return parse_text(text, "test.build", variables or {})


def test_persistent_attribute_applies_to_following_files():
    buildfile = build("[perms=0644]\nA\nB\n")
    files = [entry for entry in buildfile.entries if entry.kind == "file"]
    assert [entry.target for entry in files] == ["A", "B"]
    assert all(entry.attrs.values["perms"] == "0644" for entry in files)


def test_inline_attribute_only_applies_to_its_own_line():
    buildfile = build("[perms=0644]\n[uid=5] A\nB\n")
    files = {entry.target: entry for entry in buildfile.entries if entry.kind == "file"}
    assert files["A"].attrs.values["uid"] == "5"
    assert files["A"].attrs.values["perms"] == "0644"
    assert "uid" not in files["B"].attrs.values


def test_boolean_and_conditional_attributes():
    buildfile = build("[+raw -autolink ?+big_pages]\nA\n")
    entry = buildfile.entries[0]
    assert entry.attrs.boolean["raw"] is True
    assert entry.attrs.boolean["autolink"] is False
    assert entry.attrs.boolean["big_pages"] is True
    assert entry.attrs.conditional["big_pages"] is True


def test_bootstrap_and_script_blocks():
    text = """
[virtual=aarch64le,elf] .bootstrap = {
    startup-aarch64-qemu-virt -v
    PATH=/proc/boot:/bin LD_LIBRARY_PATH=/proc/boot:/lib
    [pri=13] procnto-v8
}

[+script] .script = {
    reopen /dev/ser1
    slogger2 &
}
libc.so
"""
    buildfile = build(text)
    bootstrap = [
        entry for entry in buildfile.entries if entry.block == ".bootstrap" and entry.inline_text is None
    ]
    script = [
        entry for entry in buildfile.entries if entry.block == ".script" and entry.inline_text is None
    ]
    assert [entry.kind for entry in bootstrap] == ["file", "env", "file"]
    assert bootstrap[2].target == "procnto-v8"
    assert bootstrap[2].attrs.values["pri"] == "13"
    assert [entry.spec.strip() for entry in script] == ["reopen /dev/ser1", "slogger2 &"]
    assert buildfile.entries[-1].target == "libc.so"


def test_link_entry_keeps_both_sides():
    buildfile = build("[type=link] /usr/lib/ldqnx.so.2=libc.so\n")
    entry = buildfile.entries[0]
    assert entry.kind == "link"
    assert entry.target == "/usr/lib/ldqnx.so.2"
    assert entry.source == "libc.so"


def test_target_host_form_and_prefix():
    buildfile = build("[prefix=/proc/boot]\nlib/libc.so\n[type=file] /etc/passwd=/etc/passwd\n")
    first, second = buildfile.entries
    assert first.target == "/proc/boot/libc.so"
    assert first.source == "lib/libc.so"
    assert second.target == "/etc/passwd"
    assert second.source == "/etc/passwd"


def test_comment_needs_a_space_before_it():
    assert strip_comment("libc.so # the runtime").strip() == "libc.so"
    assert strip_comment("[virtual=x#y]").strip() == "[virtual=x#y]"
    assert strip_comment("# whole line").strip() == ""


def test_variables_expand_and_missing_ones_are_reported():
    text = "[search=${QNX_TARGET}/${PROCESSOR}/lib:/nowhere]\nlibc.so\n"
    buildfile = build(text, {"QNX_TARGET": "/opt/qnx/target", "PROCESSOR": "aarch64le"})
    file_entry = [entry for entry in buildfile.entries if entry.kind == "file"][0]
    assert file_entry.attrs.values["search"] == "/opt/qnx/target/aarch64le/lib:/nowhere"

    buildfile = build("[search=${QNX_TARGET}/lib]\nlibc.so\n")
    codes = [issue.code for issue in buildfile.issues]
    assert "undefined-variable" in codes


def test_unknown_attribute_is_reported_not_fatal():
    buildfile = build("[preserve]\nA\n")
    assert [issue.code for issue in buildfile.issues] == ["unknown-attribute"]
    assert buildfile.entries[0].target == "A"


def test_unterminated_block_is_an_error():
    buildfile = build("[+script] .script = {\n    echo hi\n")
    assert any(issue.code == "unterminated-block" for issue in buildfile.issues)


def test_split_spec_and_tokens_handle_quotes():
    assert split_spec('"a b"=c') == ('"a b"', "c")
    assert split_spec("plain") == (None, "plain")
    assert split_tokens('-n"::1" -s 1024') == ['-n"::1"', "-s", "1024"]


def test_attrs_merge_prefers_the_inline_value():
    base = Attrs(values={"perms": "0644", "uid": "1"})
    over = Attrs(values={"uid": "5"})
    merged = base.merged(over)
    assert merged.values == {"perms": "0644", "uid": "5"}
