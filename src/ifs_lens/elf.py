"""A small, dependency-free ELF reader: just enough to answer the questions a
QNX system image raises.

For an image buildfile the interesting facts about a binary are:

* is it an ELF file at all (mkifs strips and relinks only ELF modules);
* which architecture is it built for, so a stale foreign binary in an
  ``aarch64le`` image is caught before it is flashed;
* which shared objects does it need (``DT_NEEDED``), and what is its own
  ``SONAME`` — the QNX ``autolink`` attribute installs a shared object under its
  SONAME and creates the version-less symlink, so the SONAME is what a runtime
  loader will look up.

Only the ELF header, the loadable segments and the dynamic section are read, so
this works on any ELF file (host or QNX target) without external tools.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

ET_EXEC = 2
ET_DYN = 3
PT_LOAD = 1
PT_DYNAMIC = 2
SHT_DYNAMIC = 6
DT_NEEDED = 1
DT_STRTAB = 5
DT_STRSZ = 10
DT_SONAME = 14
DT_RPATH = 15
DT_RUNPATH = 29

MACHINES = {
    3: "i386",
    8: "mips",
    20: "ppc",
    21: "ppc64",
    40: "arm",
    62: "x86_64",
    183: "aarch64",
    243: "riscv",
}

# The QNX processor name (as used by mkifs and $PROCESSOR) to ELF machine id.
QNX_ARCH_MACHINE = {
    "x86_64": 62,
    "x86": 3,
    "aarch64le": 183,
    "aarch64be": 183,
    "armle-v7": 40,
    "armle": 40,
    "armv7": 40,
    "riscv64": 243,
    "ppcbe": 20,
    "mipsle": 8,
}


@dataclass
class ElfInfo:
    path: str
    bits: int
    little_endian: bool
    etype: int
    machine: int
    needed: List[str] = field(default_factory=list)
    soname: Optional[str] = None
    rpath: List[str] = field(default_factory=list)
    runpath: List[str] = field(default_factory=list)
    interpreter: Optional[str] = None

    @property
    def machine_name(self) -> str:
        return MACHINES.get(self.machine, f"machine {self.machine}")

    @property
    def kind(self) -> str:
        return {ET_EXEC: "executable", ET_DYN: "shared object"}.get(self.etype, f"etype {self.etype}")

    @property
    def is_shared_object(self) -> bool:
        return self.etype == ET_DYN and self.soname is not None

    def as_dict(self) -> dict:
        return {
            "path": self.path,
            "bits": self.bits,
            "little_endian": self.little_endian,
            "kind": self.kind,
            "machine": self.machine_name,
            "needed": self.needed,
            "soname": self.soname,
            "rpath": self.rpath,
            "runpath": self.runpath,
        }


def _unpack(fmt: str, data: bytes, offset: int):
    size = struct.calcsize(fmt)
    if offset + size > len(data):
        raise ValueError("truncated ELF file")
    return struct.unpack_from(fmt, data, offset)


def read_elf(path: str, max_bytes: int = 64 * 1024 * 1024) -> Optional[ElfInfo]:
    """Parse ``path`` and return its ELF info, or ``None`` when it is not ELF."""

    try:
        with open(path, "rb") as handle:
            data = handle.read(max_bytes)
    except OSError:
        return None
    if len(data) < 52 or data[:4] != b"\x7fELF":
        return None
    bits = 64 if data[4] == 2 else 32
    little = data[5] == 1
    endian = "<" if little else ">"
    try:
        if bits == 64:
            (etype, machine, _version, _entry, phoff, shoff, _flags, _ehsize,
             phentsize, phnum, shentsize, shnum, _shstrndx) = _unpack(
                endian + "HHIQQQIHHHHHH", data, 16
            )
        else:
            (etype, machine, _version, _entry, phoff, shoff, _flags, _ehsize,
             phentsize, phnum, shentsize, shnum, _shstrndx) = _unpack(
                endian + "HHIIIIIHHHHHH", data, 16
            )
    except ValueError:
        return None

    loads: List[Tuple[int, int, int, int]] = []  # (vaddr, memsz, offset, filesz)
    dynamic: Optional[Tuple[int, int]] = None  # (file offset, size)
    try:
        for index in range(phnum):
            base = phoff + index * phentsize
            if bits == 64:
                p_type, p_flags, p_offset, p_vaddr, _paddr, p_filesz, p_memsz, _align = _unpack(
                    endian + "IIQQQQQQ", data, base
                )
            else:
                p_type, p_offset, p_vaddr, _paddr, p_filesz, p_memsz, p_flags, _align = _unpack(
                    endian + "IIIIIIII", data, base
                )
            if p_type == PT_LOAD:
                loads.append((p_vaddr, p_memsz, p_offset, p_filesz))
            elif p_type == PT_DYNAMIC:
                dynamic = (p_offset, p_filesz)
    except ValueError:
        return None

    if dynamic is None:
        try:
            for index in range(shnum):
                base = shoff + index * shentsize
                if bits == 64:
                    _name, sh_type, _flags, _addr, sh_offset, sh_size, *_rest = _unpack(
                        endian + "IIQQQQIIQQ", data, base
                    )
                else:
                    _name, sh_type, _flags, _addr, sh_offset, sh_size, *_rest = _unpack(
                        endian + "IIIIIIIIII", data, base
                    )
                if sh_type == SHT_DYNAMIC:
                    dynamic = (sh_offset, sh_size)
                    break
        except (ValueError, struct.error):
            dynamic = None

    info = ElfInfo(path=path, bits=bits, little_endian=little, etype=etype, machine=machine)
    if dynamic is None:
        return info

    entries: List[Tuple[int, int]] = []
    offset, size = dynamic
    step = 16 if bits == 64 else 8
    fmt = endian + ("qQ" if bits == 64 else "iI")
    pos = offset
    while pos + step <= offset + size and pos + step <= len(data):
        tag, value = _unpack(fmt, data, pos)
        pos += step
        if tag == 0:
            break
        entries.append((tag, value))

    strtab_addr = next((value for tag, value in entries if tag == DT_STRTAB), None)
    strtab_size = next((value for tag, value in entries if tag == DT_STRSZ), 0)
    strtab_offset = None
    if strtab_addr is not None:
        for vaddr, memsz, file_offset, filesz in loads:
            if vaddr <= strtab_addr < vaddr + max(memsz, filesz):
                strtab_offset = file_offset + (strtab_addr - vaddr)
                break
    if strtab_offset is None:
        return info
    if strtab_size:
        strtab = data[strtab_offset : strtab_offset + strtab_size]
    else:
        strtab = data[strtab_offset : strtab_offset + 1024 * 1024]

    def string_at(index: int) -> str:
        if index < 0 or index >= len(strtab):
            return ""
        end = strtab.find(b"\x00", index)
        if end < 0:
            end = len(strtab)
        return strtab[index:end].decode("utf-8", "replace")

    for tag, value in entries:
        if tag == DT_NEEDED:
            name = string_at(value)
            if name and name not in info.needed:
                info.needed.append(name)
        elif tag == DT_SONAME:
            info.soname = string_at(value)
        elif tag == DT_RPATH:
            info.rpath = [part for part in string_at(value).split(":") if part]
        elif tag == DT_RUNPATH:
            info.runpath = [part for part in string_at(value).split(":") if part]
    return info


def qnx_machine(processor: str) -> Optional[int]:
    """Map a QNX processor name (``aarch64le``) to an ELF machine id."""

    name = processor.strip().lower()
    if name in QNX_ARCH_MACHINE:
        return QNX_ARCH_MACHINE[name]
    if name.endswith("-") or not name:
        return None
    base = name.split("-")[0]
    for key, value in QNX_ARCH_MACHINE.items():
        if key.split("-")[0] == base:
            return value
    return None
