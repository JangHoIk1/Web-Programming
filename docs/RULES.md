# Every check, and the `mkifs` behaviour it mirrors

Reference for all findings: QNX SDP 8.0 Utilities Reference, `mkifs`
(<https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkifs.html>)
and the Building Embedded Systems guide's OS image buildfiles chapter.

Findings carry a line number from the buildfile (or `image` when they are about
the image as a whole). `error` means the image as written cannot work, `warning`
means it is almost certainly a mistake, `note` is information about what
`mkifs` will produce.

---

## missing-file — error

`mkifs` resolves each file specification to a host file: an absolute path as it
is; a relative path with a directory separator against the current working
directory first; then every directory of the `search` attribute in order; then
the default paths inside `$QNX_TARGET` (or a `-r rootdir`):

```
$PROCESSOR/sbin
$PROCESSOR/usr/sbin
$PROCESSOR/boot/sys
$PROCESSOR_BASE/boot/sys
$PROCESSOR/bin
$PROCESSOR/usr/bin
$PROCESSOR/lib
$PROCESSOR/lib/dll
$PROCESSOR/usr/lib
```

If nothing matches, `mkifs` stops. The finding repeats the search order the tool
used, and — when `--sysroot` is given — suggests the closest names it found in
those directories.

*False positives:* a file produced by the build itself and named by an absolute
path that does not exist yet. `mkifs` would fail on that too, so it is not
really a false positive; it is a build-order problem.

## missing-shared-lib — error (`warning` under `+optional`)

`autoso` is the `mkifs` attribute that compares the shared objects a binary
needs (`DT_NEEDED` in its dynamic section) with the shared objects in the image:

* `autoso=none` (the default) says nothing;
* `autoso=list` prints `needed_lib_name=host_pathname` for each missing library;
* `autoso=add` adds them to the image, searching the same paths as above.

`ifs-lens` computes the same closure from the ELF files themselves — recursively,
because a library has needs of its own — and reports each unmet name once per
depending binary. When the library exists in the sysroot it names the host path
`mkifs` would have taken it from, which is exactly what you would paste into the
buildfile.

The QNX loader looks a library up by its SONAME, so a library counts as present
when the image contains a module whose target name or SONAME matches. That makes
the common `libfoo.so` → `libfoo.so.1` autolink case count as satisfied, as it
does for `mkifs`.

## start-missing — error

The `.script` block is the startup script the process manager runs after the
kernel starts. Every command it runs must exist in the image (or be a builtin of
the script interpreter, such as `reopen` or `waitfor`). A missing one is where
the boot stops, with the console already quiet.

Startup-script builtins are not files and are never reported: `reopen`,
`waitfor`, `echo`, `printf`, `export`, `setenv`, `unsetenv` and the shell control
words.

## duplicate-target — error (`+dupignore` silences it)

Two entries that land on the same image path. The image is a filesystem, so the
second one either overwrites or is rejected; `mkifs` rejects it unless
`+dupignore` is set. The finding names the line that added the path first.

## arch-mismatch — warning

`mkifs` copies the ELF it is given without looking at `e_machine`. An
`aarch64le` image containing an `x86_64` binary builds fine and fails on the
board. The tool compares each module's `e_machine` with the CPU of the
`[virtual=<cpu>,elf]` bootstrap line.

## unknown-attribute — warning

The attribute is not in the QNX SDP 8.0 `mkifs` attribute list (`autolink`,
`autoso`, `big_pages`, `bigendian`, `cd`, `chain`, `cksum`, `compress`,
`dperms`, `drop`, `dupignore`, `filter`, `followlink`, `gid`, `ifs_csa`,
`image`, `include`, `keeplinked`, `keepsection`, `linker`, `module`, `mount`,
`mtime`, `optional`, `page_align`, `pagesizes`, `perms`, `phys_align`,
`physical`, `prefix`, `ram`, `raw`, `script`, `search`, `sha256`, `sha512`,
`type`, `uid`, `virtual`). Usually a typo, and `mkifs` ignores what it does not
understand — which is worse than failing.

## undefined-variable — warning

`mkifs` expands `$NAME` and `${NAME}` from its environment. A variable that is
not set stays as literal text, so the path silently becomes wrong. Pass
`--sysroot` and `--processor` (or set `QNX_TARGET`/`PROCESSOR`) so the tool
expands the same variables.

## unused-binary — note

An executable in the image that the startup script never starts. Sometimes
deliberate (a tool you run by hand from the console), sometimes a leftover that
costs flash and load time.

## loader-path — warning

The image root is mounted at `/proc/boot` on the target. Shared objects that sit
at the image root therefore need `/proc/boot` on `LD_LIBRARY_PATH`, or the loader
will not find them.

## no-bootstrap / no-startup — warning

An image without a `.bootstrap` section is not bootable, and a `.bootstrap`
section without a `startup-*` binary is not bootable either.

## size-budget — error

The sum of the modules is over the number given with `--max-size` (`8M`, `512K`,
or bytes). Useful when the image has to fit in a flash partition.

## unterminated-block — error

A block opened with `{` must be closed by a line that contains only `}`.
`mkifs` reads to the end of the file and then fails.

---

## What the tool deliberately does not claim

* It does not run `mkifs`, so it cannot predict the compressed size of the
  image, only the sum of the module sizes.
* It reads ELF headers and the dynamic section. It does not check relocations,
  symbol versions or ABI, so a library that is present but ABI-incompatible is
  not detected.
* Inline files are measured but not parsed; their content is whatever the target
  program expects.
* It does not model `-r rootdir` search roots; pass the tree you build against
  as `--sysroot`.
