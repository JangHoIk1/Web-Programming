# Projects in this repository

* **[ifs-lens](.)** — QNX SDP 8.0 system-image buildfile static analyzer (QNX Global Hackathon 2026).
* **[jeonse-radar/](./jeonse-radar)** — Jeonse Radar: a pre-signing lease-contract red-flag audit for Korean renters, built on Nebius Token Factory (NVIDIA Nemotron 3.5 Super VL + DeepSeek V4.1 Flash) with Tavily live grounding (Nebius AI Builder Hackathon).
* **[stellarhold/](./stellarhold)** — StellarHold: deadline-auto-refund milestone escrow on Stellar native Claimable Balances (CAP-23 time predicates, manifest hash anchored in funding-tx memo), with two live testnet runs, 41 offline tests and a [static web demo](https://janghoik1.github.io/JangHoIk1/stellarhold/) (Stellar Hacks: Full Orbit).

---

# ifs-lens

**A static analyzer for QNX SDP 8.0 system image buildfiles — the file you hand to `mkifs`.**

`mkifs` is the last step of a QNX image build, and it is the step with the worst
feedback loop: you wait for the build, you flash the board, the board stops after
`startup-*`, and only then do you learn that one module was not in `$QNX_TARGET`,
that one library was never added to the image, or that the startup script runs a
binary the image does not contain.

`ifs-lens` answers those questions *before* `mkifs` runs, in milliseconds, from
the buildfile and a sysroot:

```
$ ifs-lens analyze examples/broken/ifs-aarch64-broken.build --sysroot examples/sysroot-fixture
image: 13 modules, 3.2 MiB

findings: 6 error(s), 2 warning(s), 2 note(s)
  E line 42   missing-file         'devnp-emac0' was not found on the host; tried: $QNX_TARGET/aarch64le/boot/sys/devnp-emac0, …
  E line 47   missing-shared-lib   'ping' needs libsocket.so.1, which is not in the image (found on host: …/lib/libsocket.so)
  E line 32   start-missing        the startup script starts 'ntpd', but no file with that name is in the image
  E line 37   duplicate-target     'libc.so' is already added on line 36; mkifs rejects the duplicate unless +dupignore is set
  W line 48   arch-mismatch        'stray-tool' is a x86_64 ELF but the image targets aarch64le
```

## What it checks

| code | what it catches |
| --- | --- |
| `missing-file` | an entry that no search path resolves, with the list of places `mkifs` would look and a "did you mean" from the sysroot |
| `missing-shared-lib` | a `DT_NEEDED` of any binary in the image that nothing else in the image provides — what `autoso=list` prints, but before the build |
| `start-missing` | a command the startup script runs that is not in the image |
| `duplicate-target` | two entries that land on the same image path (a hard error for `mkifs` unless `+dupignore`) |
| `arch-mismatch` | a foreign-architecture ELF in the image (`mkifs` copies it happily; the target will not load it) |
| `unknown-attribute` | an attribute that is not in the QNX 8.0 `mkifs` attribute list |
| `undefined-variable` | a `$VAR` that `mkifs` will leave as literal text |
| `unused-binary` | an executable that is in the image but never started |
| `loader-path` | shared objects at the image root with no `/proc/boot` on `LD_LIBRARY_PATH` |
| `no-bootstrap` / `no-startup` | an image that cannot boot |
| `size-budget` | the image is over `--max-size` |

Every check is written down in [docs/RULES.md](docs/RULES.md) together with the
`mkifs` behaviour it mirrors, so a finding can be argued with instead of just
trusted.

## Install and run

Python 3.9+, standard library only — no dependencies.

```bash
git clone <this repository> && cd qnx-ifs-lens
python3 -m pip install -e .          # or: PYTHONPATH=src python3 -m ifs_lens
```

```bash
ifs-lens analyze image.build --sysroot "$QNX_TARGET" --processor aarch64le
```

Useful flags:

```
--json                 machine-readable report (schema 1)
--html report.html     static HTML page for a build log or a review
--max-size 8M          fail when the image is bigger than this
--strict               exit non-zero on warnings too
--no-color             plain text
```

Exit codes: `0` clean, `1` findings (errors, or warnings with `--strict`), `2`
usage error — so it drops straight into CI.

```
ifs-lens rules            list every check
ifs-lens explain CODE     what a finding means and what mkifs does
ifs-lens dump image.build the parsed buildfile as JSON
```

## How it models `mkifs`

The tool follows the QNX SDP 8.0 Utilities Reference for `mkifs`:

* **Buildfile grammar** — `[attributes] file_specification`, attributes on their
  own line applying to every following file, `+name`/`-name` booleans,
  `name=value` values, `?` conditional attributes, `target=host` and inline
  `target={ … }` forms, blocks (`.bootstrap`, `.script`), and `#` comments.
* **Host-file resolution** — absolute path, then the CWD for relative paths with
  a separator, then the `search=` directories, then the default
  `$QNX_TARGET/$PROCESSOR/…` directories in the documented order (`sbin`,
  `usr/sbin`, `boot/sys`, `$PROCESSOR_BASE/boot/sys`, `bin`, `usr/bin`, `lib`,
  `lib/dll`, `usr/lib`).
* **Shared objects** — `soname` and `DT_NEEDED` are read from the ELF files
  themselves, so `autolink` (install under the SONAME, link the version-less
  name), `autoso=list/add` and `+optional` all behave the way the reference
  describes.
* **The startup script** — the commands the `.script` block runs, in order, and
  which of them exist in the image.

## Pointing it at a real SDP

```bash
ifs-lens analyze "$PROJECT/images/my-board.build" \
    --sysroot "$QNX_TARGET" \
    --processor "$PROCESSOR" \
    --max-size 16M --html build/ifs-report.html
```

`examples/sysroot-fixture` is synthetic: the directory layout of an aarch64le
target tree with structurally valid ELF files that carry the SONAME and
`DT_NEEDED` entries a real image would see, but no executable code. It exists so
the examples and the tests run anywhere; nothing in it is copied from a QNX
installation. Regenerate it with `python3 tools/make_fixture_sysroot.py`.

## What it does not do

`ifs-lens` is a static analyzer, not a build system. It does not run `mkifs`,
does not check licenses, does not resolve every inline-file semantic (an inline
file's content is only measured), and it does not verify that the image boots.
It reads ELF headers, program headers and the dynamic section; it does not
verify code, relocations or ABI. Findings are statements about what `mkifs`
would do with the buildfile as written — see [docs/RULES.md](docs/RULES.md) for
the exact wording of each.

## Tests

```bash
python3 -m pytest
```

53 tests: the parser grammar, the resolution order, the ELF reader (against the
synthetic fixtures and against whatever real ELF files the host has), every
check, and the CLI's exit codes, JSON and HTML output.

## Docs

* [docs/RULES.md](docs/RULES.md) — every check and the `mkifs` behaviour behind it
* [docs/CODELAB.md](docs/CODELAB.md) — a 15-minute codelab: find three seeded faults in an image
* [docs/QNX-VERIFICATION.md](docs/QNX-VERIFICATION.md) — what was verified against QNX documentation, and how to verify against your own SDP

## License

MIT — see [LICENSE](LICENSE).
