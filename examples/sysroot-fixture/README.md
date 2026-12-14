# sysroot-fixture

A synthetic `$QNX_TARGET` tree for the examples and the tests. The layout is
the one `mkifs` searches (`aarch64le/{sbin,usr/sbin,boot/sys,bin,usr/bin,lib,lib/dll,usr/lib}`);
each file is a structurally valid ELF with the SONAME and DT_NEEDED entries a
real image would see, but contains no executable code and is not copied from a
QNX installation. Regenerate it with `python3 tools/make_fixture_sysroot.py`.
