"""ELF reader tests: synthetic fixtures plus whatever real ELF the host has."""

import os
import shutil
import struct

import pytest
from mkelf import build_elf

from ifs_lens import elf as elfmod


def write(tmp_path, name, **kwargs):
    path = tmp_path / name
    path.write_bytes(build_elf(**kwargs))
    return str(path)


def test_reads_needed_and_soname(tmp_path):
    path = write(tmp_path, "libdemo.so", machine=183, etype=3, soname="libdemo.so.1", needed=("libc.so.1",))
    info = elfmod.read_elf(path)
    assert info is not None
    assert info.bits == 64
    assert info.little_endian is True
    assert info.machine == 183
    assert info.machine_name == "aarch64"
    assert info.soname == "libdemo.so.1"
    assert info.needed == ["libc.so.1"]
    assert info.is_shared_object is True


def test_reads_executable_without_soname(tmp_path):
    path = write(tmp_path, "tool", machine=62, etype=2, needed=("libc.so.1", "libsocket.so.1"))
    info = elfmod.read_elf(path)
    assert info.kind == "executable"
    assert info.is_shared_object is False
    assert info.needed == ["libc.so.1", "libsocket.so.1"]


def test_non_elf_returns_none(tmp_path):
    path = tmp_path / "notes.txt"
    path.write_text("this is not a binary\n")
    assert elfmod.read_elf(str(path)) is None


def test_truncated_elf_returns_none(tmp_path):
    path = tmp_path / "half.bin"
    path.write_bytes(b"\x7fELF\x02\x01\x01\x00")
    assert elfmod.read_elf(str(path)) is None


def test_missing_file_returns_none(tmp_path):
    assert elfmod.read_elf(str(tmp_path / "nope")) is None


def test_qnx_processor_names_map_to_elf_machines():
    assert elfmod.qnx_machine("aarch64le") == 183
    assert elfmod.qnx_machine("x86_64") == 62
    assert elfmod.qnx_machine("armle-v7") == 40
    assert elfmod.qnx_machine("riscv64") == 243
    assert elfmod.qnx_machine("vh") is None


REAL_ELVES = [
    "/usr/lib/x86_64-linux-gnu/libz.so.1",
    "/lib/x86_64-linux-gnu/libz.so.1",
    "/usr/lib/x86_64-linux-gnu/libm.so.6",
    "/usr/bin/env",
    "/bin/ls",
]


@pytest.mark.parametrize("candidate", REAL_ELVES)
def test_reads_a_real_elf_from_this_machine(candidate):
    if not os.path.exists(candidate):
        pytest.skip(f"{candidate} is not on this machine")
    info = elfmod.read_elf(candidate)
    assert info is not None
    assert info.machine in (62, 183, 40, 3)
    if info.soname:
        assert info.soname.startswith("lib")
    assert isinstance(info.needed, list)
