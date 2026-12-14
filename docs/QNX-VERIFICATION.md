# How this was verified against QNX, and how you verify it yourself

An analyzer is only worth what its model of the real tool is worth, so this page
is explicit about which statements come from QNX documentation, which were
verified by running code, and which were not verified at all.

## Verified against QNX documentation

Everything the tool models is documented behaviour of `mkifs` in the QNX SDP 8.0
Utilities Reference
(<https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkifs.html>):

| Modelled behaviour | Where it comes from |
| --- | --- |
| `[attributes] file_specification` lines; an attribute on its own line applies to every following file | "Buildfiles" section: the two attribute forms and their scope |
| `+name` / `-name` booleans, `name=value` values, `?` conditional attributes | "There are two types of attributes", and the `?` paragraph |
| `path`, `target=host`, `target={ inline }` file forms; absolute paths, CWD, `search=` | the three file_specification forms and the paragraph on how the host file is looked up |
| Default host search order (`$PROCESSOR/sbin`, `usr/sbin`, `boot/sys`, `$PROCESSOR_BASE/boot/sys`, `bin`, `usr/bin`, `lib`, `lib/dll`, `usr/lib`) | `-r rootdir` option, numbered list |
| `$QNX_TARGET`, `$PROCESSOR`, `$PROCESSOR_BASE`, `MKIFS_PATH` | "Environment variables" and `-r` |
| `autolink` installs a shared object under its SONAME and creates the version-less symlink | `autolink` attribute |
| `autoso=none/list/add` compares `DT_NEEDED` of every binary in the image with the libraries in the image, recursively | `autoso` attribute |
| `+optional` downgrades a missing library from error to warning | `autoso` attribute, last paragraph |
| `dupignore` decides whether a duplicate target is an error | `dupignore` attribute |
| `.bootstrap` / `.script` are the bootfile and the startup script sections | Building Embedded Systems, OS image buildfiles, and the `script` attribute |
| The image root is mounted at `/proc/boot` on the target | Building Embedded Systems, bootable images |
| The license check `mkifs` performs | `mkifs` "License checking" |

## Verified by running the code

* **ELF reading.** `ifs-lens` parses the ELF header, program headers and the
  dynamic section itself. The tests run it against the synthetic fixtures *and*
  against real ELF files on the host (for example `libz.so.1`, `/bin/ls`), and
  check that the SONAME and `DT_NEEDED` names it reports are the real ones.
* **Resolution order.** Unit tests build small directory trees and assert the
  order: absolute path, CWD, `search`, then the `$QNX_TARGET` directories in the
  documented sequence, and that a miss reports every path that was tried.
* **Grammar.** Unit tests cover persistent versus per-line attributes, blocks,
  links, prefixes, filters, comments and variable expansion, including the
  documented rule that a `#` only starts a comment after a space.
* **The examples.** `examples/qemu-aarch64.build` analyzes clean (exit 0);
  `examples/broken/ifs-aarch64-broken.build` trips each of the seeded faults.

## Not verified — stated as limits

* **No QNX SDP was installed in the environment this was built in**, so the tool
  was not run against a real `$QNX_TARGET` tree, and its findings were not
  compared side by side with `mkifs -v` or `mkifs autoso=list` output on real
  images. The examples therefore use a synthetic sysroot whose layout and ELF
  dynamic sections mirror what a real tree contains.
* `mkifs`'s compressed image size is not modelled; the size figure is the sum of
  the module sizes.
* ELF sections are not inspected beyond the dynamic section, so a present but
  ABI-incompatible library is not detected. Inline file contents are measured,
  not interpreted.

## How to verify it against your own SDP (5 minutes)

```bash
# 1. analyze an image you already build
ifs-lens analyze "$PROJECT"/images/*.build --sysroot "$QNX_TARGET" --processor "$PROCESSOR"

# 2. compare the module list with what mkifs actually packed
mkifs -v "$PROJECT"/images/board.build | grep -E '^(PATH|MODULE)'

# 3. compare the library closure with autoso's own answer
ifs-lens analyze "$PROJECT"/images/board.build --sysroot "$QNX_TARGET" --json \
    | python3 -c 'import json,sys; print(*[i["message"] for i in json.load(sys.stdin)["issues"] if i["code"]=="missing-shared-lib"], sep="\n")'

# 4. break something on purpose: rename one module in a copy of the buildfile and
#    confirm that both mkifs and ifs-lens refuse, with the same list of paths.

# 5. check a SONAME yourself
readelf -d "$QNX_TARGET/$PROCESSOR/lib/libc.so" | grep SONAME
```

If a finding disagrees with `mkifs`, the finding is a bug — the checks and the
documented behaviour they mirror are in [RULES.md](RULES.md).
