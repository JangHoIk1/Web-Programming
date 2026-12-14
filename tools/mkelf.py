#!/usr/bin/env python3
"""Emit small but structurally valid ELF64 files for the test fixtures.

The analyzer reads the ELF header, the loadable segment and the dynamic
section. A QNX SDP ``$QNX_TARGET`` tree is gigabytes and not redistributable, so
the repository ships a synthetic tree instead: real ELF structure, declared for
the target architecture, with no executable code in it. Point ``--sysroot`` at a
real SDP and nothing changes.

Usage:  python3 tools/mkelf.py OUT --machine aarch64 --soname libc.so.1 --needed libc.so.1
"""

from __future__ import annotations

import argparse
import struct

MACHINES = {
    "i386": 3,
    "arm": 40,
    "x86_64": 62,
    "aarch64": 183,
    "riscv": 243,
}

DT_NULL = 0
DT_NEEDED = 1
DT_STRTAB = 5
DT_STRSZ = 10
DT_SONAME = 14


def build_elf(
    machine: int = 183,
    etype: int = 3,
    soname: str | None = None,
    needed: tuple[str, ...] = (),
    size: int | None = None,
) -> bytes:
    """Return the bytes of an ELF64 little-endian file with a dynamic section."""

    dynstr = bytearray(b"\x00")
    offsets: dict[str, int] = {}

    def add_string(value: str) -> int:
        if value in offsets:
            return offsets[value]
        offsets[value] = len(dynstr)
        dynstr.extend(value.encode("utf-8") + b"\x00")
        return offsets[value]

    needed_offsets = [add_string(name) for name in needed]
    soname_offset = add_string(soname) if soname else None

    header_size = 64
    phdr_size = 56
    phnum = 2
    dynstr_offset = header_size + phdr_size * phnum
    dyn_offset = (dynstr_offset + len(dynstr) + 7) & ~7

    entries: list[tuple[int, int]] = []
    for value in needed_offsets:
        entries.append((DT_NEEDED, value))
    if soname_offset is not None:
        entries.append((DT_SONAME, soname_offset))
    entries.append((DT_STRTAB, dynstr_offset))
    entries.append((DT_STRSZ, len(dynstr)))
    entries.append((DT_NULL, 0))

    total = dyn_offset + 16 * len(entries)
    if size is not None and size > total:
        total = size

    ident = b"\x7fELF" + bytes([2, 1, 1, 0]) + b"\x00" * 8
    header = ident + struct.pack(
        "<HHIQQQIHHHHHH",
        etype,          # e_type
        machine,        # e_machine
        1,              # e_version
        0,              # e_entry
        header_size,    # e_phoff
        0,              # e_shoff
        0,              # e_flags
        64,             # e_ehsize
        phdr_size,      # e_phentsize
        phnum,          # e_phnum
        0,              # e_shentsize
        0,              # e_shnum
        0,              # e_shstrndx
    )
    load = struct.pack(
        "<IIQQQQQQ",
        1,              # p_type = PT_LOAD
        5,              # p_flags = R+X
        0,              # p_offset
        0,              # p_vaddr
        0,              # p_paddr
        dyn_offset,     # p_filesz
        dyn_offset,     # p_memsz
        0x1000,         # p_align
    )
    dynamic = struct.pack(
        "<IIQQQQQQ",
        2,              # p_type = PT_DYNAMIC
        6,              # p_flags = R+W
        dyn_offset,     # p_offset
        dyn_offset,     # p_vaddr
        dyn_offset,     # p_paddr
        16 * len(entries),
        16 * len(entries),
        8,
    )
    body = bytearray(header + load + dynamic)
    body.extend(dynstr)
    body.extend(b"\x00" * (dyn_offset - len(body)))
    for tag, value in entries:
        body.extend(struct.pack("<qQ", tag, value))
    if total > len(body):
        body.extend(b"\x00" * (total - len(body)))
    return bytes(body)


def main() -> int:
    parser = argparse.ArgumentParser(description="write a synthetic ELF64 fixture")
    parser.add_argument("output")
    parser.add_argument("--machine", default="aarch64", choices=sorted(MACHINES))
    parser.add_argument("--type", default="dyn", choices=["dyn", "exec"])
    parser.add_argument("--soname")
    parser.add_argument("--needed", action="append", default=[])
    parser.add_argument("--size", type=int)
    args = parser.parse_args()
    data = build_elf(
        machine=MACHINES[args.machine],
        etype=3 if args.type == "dyn" else 2,
        soname=args.soname,
        needed=tuple(args.needed),
        size=args.size,
    )
    with open(args.output, "wb") as handle:
        handle.write(data)
    print(f"{args.output}: {len(data)} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
