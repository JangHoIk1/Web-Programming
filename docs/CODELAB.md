# Codelab: find three faults in a QNX image in 15 minutes

You need: Python 3.9+, this repository, and nothing else. No QNX SDP, no board,
no license — the codelab runs against `examples/sysroot-fixture`, a synthetic
target tree with real ELF structure.

The goal: take an image buildfile that looks fine, find the three faults that
would cost you a flash cycle, fix them, and leave with a check you can run in CI.

---

## Step 0 — run it on the good image (2 min)

```bash
python3 -m pip install -e .
ifs-lens analyze examples/qemu-aarch64.build --sysroot examples/sysroot-fixture
```

Read the top of the report. Three lines matter:

```
target    : aarch64le
image: 13 modules, 2.1 MiB
findings: 0 error(s), 0 warning(s), 0 note(s)
```

Each module is listed with its image path, its size, and where on the host it
came from — `$QNX_TARGET/aarch64le/lib/libc.so` and so on. If you have a real
SDP installed, the same command with `--sysroot "$QNX_TARGET"` analyzes your
own tree instead.

**Question 0:** why does `libc.so` show `-> libc.so.1`? (Answer: `autolink` is on
by default, so `mkifs` installs a shared object under its SONAME and makes the
version-less name a symlink. `ifs-lens` reads the SONAME out of the ELF.)

## Step 1 — analyze the broken image (2 min)

```bash
ifs-lens analyze examples/broken/ifs-aarch64-broken.build \
    --sysroot examples/sysroot-fixture
```

The report ends with a findings block: five errors, two warnings, two notes.

```
E line 32  start-missing       the startup script starts 'ntpd', but no file with that name is in the image
E line 37  duplicate-target    'libc.so' is already added on line 36
E line 42  missing-file        'devnp-emac0' was not found on the host
E line 47  missing-shared-lib  'ping' needs libsocket.so.1, which is not in the image
E line 48  missing-shared-lib  'stray-tool' needs libc.so.6, which is not in the image
W line 41  unknown-attribute   attribute 'preserve' is not in the QNX 8.0 mkifs attribute list
W line 48  arch-mismatch       'stray-tool' is a x86_64 ELF but the image targets aarch64le
I line 43  unused-binary       'dumper' is in the image but is never started by the script
I line 48  unused-binary       'stray-tool' is in the image but is never started by the script
```

Anything marked `E` means the image cannot work as written; `W` means it is
almost certainly a mistake; `I` is information about what `mkifs` will produce.

## Step 2 — follow one finding back to `mkifs` behaviour (4 min)

Take the `missing-file` one. `mkifs` searches for each entry in a fixed order:
the CWD, then the `search` attribute, then the default `$QNX_TARGET` paths
(`$PROCESSOR/sbin`, `usr/sbin`, `boot/sys`, `$PROCESSOR_BASE/boot/sys`, `bin`,
`usr/bin`, `lib`, `lib/dll`, `usr/lib`). Ask the tool what it tried:

```bash
ifs-lens analyze examples/broken/ifs-aarch64-broken.build \
    --sysroot examples/sysroot-fixture --json | grep -A3 'devnp'
```

The message lists the directories, in order. Now open the buildfile at line 42
and see whether the fix is the name or the search path:

```bash
sed -n '38,48p' examples/broken/ifs-aarch64-broken.build
```

The sysroot has `devnp-e1000`; the buildfile says `devnp-emac0`. That is a typo,
and `mkifs` would have found it out after the build.

## Step 3 — the library closure (3 min)

`ping` needs `libsocket.so.1`. Look at the module list: the image does not
contain it. The broken buildfile never adds `libsocket.so`, and `autoso` defaults
to `none`, so `mkifs` says nothing. Flash the image and `ping` dies at start.

Fix: add `libsocket.so` to the buildfile. Re-run and the finding is gone.

**Question 3:** why is `libz.so` in the image with nothing needing it? (Answer:
`unused-binary` only reports executables — a library the image never references
is silently dead weight. `ifs-lens` lists it in the module table with its size,
so you can decide.)

## Step 4 — fix the rest and gate it in CI (4 min)

Fix the rest: drop the duplicate `libc.so` line, delete `[preserve]` (or replace
it with `+raw`), remove `stray-tool` from the buildfile, and either add `ntpd` to
the image or delete the line that starts it.

Then:

```bash
ifs-lens analyze examples/broken/ifs-aarch64-broken.build \
    --sysroot examples/sysroot-fixture --max-size 4M --strict
echo "exit: $?"
```

`0` means nothing is wrong. `1` means something is, and the report says what.
That exit code is the whole CI integration:

```yaml
- name: Check the image buildfile
  run: ifs-lens analyze images/my-board.build --sysroot "$QNX_TARGET" --strict --max-size 16M
```

## Step 5 — where to go next

* `ifs-lens rules` lists every check; `ifs-lens explain missing-shared-lib`
  prints the `mkifs` behaviour behind it.
* `--html report.html` writes a static page of the same analysis, for a build
  log or a code review.
* Try it on your own image: `ifs-lens analyze "$QNX_TARGET/../images/*.build"
  --sysroot "$QNX_TARGET" --processor "$PROCESSOR"`.
