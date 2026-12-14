#!/usr/bin/env python3
"""Build ``examples/sysroot-fixture``: a synthetic $QNX_TARGET tree.

The layout mirrors a real QNX SDP target tree::

    <root>/aarch64le/{boot/sys,sbin,bin,usr/sbin,usr/bin,lib,lib/dll,usr/lib}

Every file is a synthetic ELF (see tools/mkelf.py) declared for aarch64le, with
the SONAME and DT_NEEDED entries a real image would see. Sizes are padded so the
size report has something to show. Nothing here is copied from a QNX install;
rebuild it with ``python3 tools/make_fixture_sysroot.py``.
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mkelf import build_elf  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "examples", "sysroot-fixture")
AARCH64 = 183

FILES = [
    # path under aarch64le/, etype, soname, needed, padded size, machine
    ("boot/sys/startup-aarch64-qemu-virt", "exec", None, (), 96_512, AARCH64),
    ("sbin/procnto-v8", "exec", None, ("libc.so.1",), 264_192, AARCH64),
    ("sbin/slogger2", "exec", None, ("libc.so.1", "libslog2.so.1"), 42_000, AARCH64),
    ("sbin/pipe", "exec", None, ("libc.so.1",), 18_400, AARCH64),
    ("sbin/dumper", "exec", None, ("libc.so.1",), 52_800, AARCH64),
    ("bin/if_up", "exec", None, ("libc.so.1", "libsocket.so.1"), 24_600, AARCH64),
    ("bin/ping", "exec", None, ("libc.so.1", "libsocket.so.1"), 31_200, AARCH64),
    ("bin/echo", "exec", None, ("libc.so.1",), 9_800, AARCH64),
    ("bin/sleep", "exec", None, ("libc.so.1",), 8_200, AARCH64),
    ("bin/mount", "exec", None, ("libc.so.1",), 27_400, AARCH64),
    ("bin/umount", "exec", None, ("libc.so.1",), 21_500, AARCH64),
    ("usr/sbin/display_msg", "exec", None, ("libc.so.1",), 12_300, AARCH64),
    ("usr/sbin/pdebug", "exec", None, ("libc.so.1",), 148_000, AARCH64),
    ("usr/bin/sloginfo", "exec", None, ("libc.so.1", "libslog2.so.1"), 38_700, AARCH64),
    ("lib/libc.so", "dyn", "libc.so.1", (), 1_240_000, AARCH64),
    ("lib/libslog2.so", "dyn", "libslog2.so.1", ("libc.so.1",), 46_100, AARCH64),
    ("lib/libsocket.so", "dyn", "libsocket.so.1", ("libc.so.1",), 88_400, AARCH64),
    ("lib/libz.so", "dyn", "libz.so.1", ("libc.so.1",), 118_000, AARCH64),
    ("lib/dll/devc-ser8250", "dyn", None, ("libc.so.1",), 61_300, AARCH64),
    ("lib/dll/devnp-e1000", "dyn", None, ("libc.so.1",), 74_900, AARCH64),
]


def main() -> int:
    for relative, kind, soname, needed, size, machine in FILES:
        path = os.path.join(ROOT, "aarch64le", *relative.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = build_elf(
            machine=machine,
            etype=2 if kind == "exec" else 3,
            soname=soname,
            needed=tuple(needed),
            size=size,
        )
        with open(path, "wb") as handle:
            handle.write(data)
        print(f"{relative:40s} {len(data):>9,} bytes")
    stray = os.path.join(ROOT, "aarch64le", "usr", "bin", "stray-tool")
    os.makedirs(os.path.dirname(stray), exist_ok=True)
    with open(stray, "wb") as handle:
        handle.write(build_elf(machine=62, etype=2, needed=("libc.so.6",), size=39_400))
    print(f"{'usr/bin/stray-tool (x86_64 on purpose)':40s} {os.path.getsize(stray):>9,} bytes")

    with open(os.path.join(ROOT, "README.md"), "w", encoding="utf-8") as handle:
        handle.write(
            "# sysroot-fixture\n\n"
            "A synthetic `$QNX_TARGET` tree for the examples and the tests. The layout is\n"
            "the one `mkifs` searches (`aarch64le/{sbin,usr/sbin,boot/sys,bin,usr/bin,lib,lib/dll,usr/lib}`);\n"
            "each file is a structurally valid ELF with the SONAME and DT_NEEDED entries a\n"
            "real image would see, but contains no executable code and is not copied from a\n"
            "QNX installation. Regenerate it with `python3 tools/make_fixture_sysroot.py`.\n"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
