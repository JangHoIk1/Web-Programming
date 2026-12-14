"""The analysis: what a QNX system image buildfile will produce, and what will
go wrong when ``mkifs`` runs.

Each check is written down in ``docs/RULES.md`` with the mkifs behaviour it
mirrors, so a finding can be argued with instead of just trusted.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

from . import elf as elfmod
from .buildfile import Attrs, Buildfile, Entry, Issue, expand_variables
from .resolve import (
    Resolution,
    default_target_dirs,
    expand_search_attr,
    library_hint,
    resolve,
)

SHELL_KEYWORDS = {
    # startup-script builtins (procmgr / the shell itself), not files in the image
    "reopen",
    "waitfor",
    "echo",
    "printf",
    "export",
    "setenv",
    "unsetenv",
    # shell control words
    "if",
    "then",
    "else",
    "elif",
    "fi",
    "for",
    "while",
    "until",
    "do",
    "done",
    "case",
    "esac",
    "export",
    "cd",
    "return",
    "set",
    "unset",
    "local",
    "true",
    "false",
    "{",
    "}",
    "(",
    ")",
    "&",
    "|",
    "&&",
    "||",
    ";",
    "waitfor",
}


@dataclass
class Module:
    entry: Entry
    target: str
    host: Optional[str]
    size: int = 0
    via: Optional[str] = None
    elf: Optional[elfmod.ElfInfo] = None
    inline: bool = False

    @property
    def name(self) -> str:
        return os.path.basename(self.target)

    def as_dict(self) -> dict:
        return {
            "line": self.entry.line,
            "target": self.target,
            "host": self.host,
            "via": self.via,
            "size": self.size,
            "inline": self.inline,
            "elf": self.elf.as_dict() if self.elf else None,
        }


@dataclass
class Analysis:
    buildfile: Buildfile
    cpu: Optional[str]
    modules: List[Module] = field(default_factory=list)
    links: List[Entry] = field(default_factory=list)
    started: List[str] = field(default_factory=list)
    started_with_lines: List[Tuple[int, str]] = field(default_factory=list)
    issues: List[Issue] = field(default_factory=list)
    sysroot: Optional[str] = None
    processor: Optional[str] = None

    @property
    def errors(self) -> List[Issue]:
        return [issue for issue in self.issues if issue.level == "error"]

    @property
    def warnings(self) -> List[Issue]:
        return [issue for issue in self.issues if issue.level == "warning"]

    @property
    def total_bytes(self) -> int:
        return sum(module.size for module in self.modules)

    def by_directory(self) -> List[Tuple[str, int, int]]:
        buckets: Dict[str, List[int]] = {}
        for module in self.modules:
            directory = os.path.dirname(module.target) or "."
            bucket = buckets.setdefault(directory, [0, 0])
            bucket[0] += 1
            bucket[1] += module.size
        return sorted(((name, count, size) for name, (count, size) in buckets.items()), key=lambda row: -row[2])

    def as_dict(self) -> dict:
        return {
            "buildfile": self.buildfile.path,
            "cpu": self.cpu,
            "sysroot": self.sysroot,
            "processor": self.processor,
            "totals": {
                "modules": len(self.modules),
                "bytes": self.total_bytes,
                "errors": len(self.errors),
                "warnings": len(self.warnings),
            },
            "modules": [module.as_dict() for module in self.modules],
            "links": [
                {"line": link.line, "target": link.target, "source": link.source}
                for link in self.links
            ],
            "started": self.started,
            "issues": [issue.as_dict() for issue in self.issues],
            "directories": [
                {"path": name, "files": count, "bytes": size}
                for name, count, size in self.by_directory()
            ],
        }


def _virtual_cpu(attrs: Attrs) -> Optional[str]:
    value = attrs.values.get("virtual", "")
    if not value:
        return None
    return value.split(",")[0].strip() or None


def _module_entries(buildfile: Buildfile) -> Iterable[Entry]:
    for entry in buildfile.entries:
        if entry.kind in ("file", "bootfile") and entry.inline_text is None:
            yield entry


def _absent_hint(source: str, directories: Sequence[str]) -> List[str]:
    import difflib

    wanted = os.path.basename(source)
    if not wanted:
        return []
    names: List[str] = []
    for directory in directories:
        try:
            with os.scandir(directory) as entries:
                for index, item in enumerate(entries):
                    if index > 4000:
                        break
                    names.append(item.name)
        except OSError:
            continue
    if not names:
        return []
    return difflib.get_close_matches(wanted, sorted(set(names)), n=3, cutoff=0.6)


def analyze(
    buildfile: Buildfile,
    *,
    cwd: Optional[str] = None,
    sysroot: Optional[str] = None,
    processor: Optional[str] = None,
    processor_base: Optional[str] = None,
    max_size: Optional[int] = None,
) -> Analysis:
    cwd = cwd or (os.path.dirname(os.path.abspath(buildfile.path)) if os.path.dirname(buildfile.path) else os.getcwd())
    cpu = None
    for entry in buildfile.entries:
        if "virtual" in entry.attrs.values:
            cpu = _virtual_cpu(entry.attrs)
            if cpu:
                break
    cpu = cpu or processor or buildfile.variables.get("PROCESSOR") or None
    processor = processor or cpu
    processor_base = processor_base or (processor.split("-")[0] if processor else None)
    analysis = Analysis(
        buildfile=buildfile,
        cpu=cpu,
        issues=list(buildfile.issues),
        sysroot=sysroot,
        processor=processor,
    )
    target_dirs = default_target_dirs(sysroot, processor, processor_base)

    search_paths: List[str] = []
    for entry in buildfile.entries:
        if "search" in entry.attrs.values:
            expanded, _missing = expand_variables(entry.attrs.values["search"], buildfile.variables)
            for directory in expand_search_attr(expanded):
                if directory and directory not in search_paths:
                    search_paths.append(directory)
    if not search_paths:
        mkifs_path = buildfile.variables.get("MKIFS_PATH", "")
        for directory in expand_search_attr(mkifs_path):
            if directory and directory not in search_paths:
                search_paths.append(directory)

    # ---- resolve every entry to a host file -------------------------------
    by_target: Dict[str, Module] = {}
    for entry in _module_entries(buildfile):
        if entry.kind == "bootfile" and entry.inline_text is not None:
            continue
        target = entry.target or os.path.basename(entry.source or "")
        if not target:
            continue
        module = Module(entry=entry, target=target, host=None)
        if entry.source is None and entry.inline_text is not None:
            module.inline = True
            module.size = len(entry.inline_text.encode("utf-8"))
            analysis.modules.append(module)
            continue
        source = entry.source or ""
        if source.startswith("{") and source.endswith("}"):
            module.inline = True
            module.size = len(source.encode("utf-8"))
            analysis.modules.append(module)
            continue
        resolution = resolve(source, cwd, search_paths, target_dirs)
        module.via = resolution.via
        if resolution.found and resolution.path:
            module.host = os.path.abspath(resolution.path)
            module.size = _size_of(module.host)
            module.elf = elfmod.read_elf(module.host) if not resolution.is_dir else None
            if resolution.is_dir:
                module.size = _directory_size(module.host)
        else:
            analysis.issues.append(
                Issue(
                    entry.line,
                    "error",
                    "missing-file",
                    _missing_message(entry, source, resolution, sysroot, processor, processor_base),
                )
            )
        if entry.kind == "link":
            analysis.links.append(entry)
        analysis.modules.append(module)
        previous = by_target.get(target)
        if previous is not None:
            if not (entry.attrs.flag("dupignore") or previous.entry.attrs.flag("dupignore")):
                analysis.issues.append(
                    Issue(
                        entry.line,
                        "error",
                        "duplicate-target",
                        f"'{target}' is already added on line {previous.entry.line}; "
                        "mkifs rejects the duplicate unless +dupignore is set",
                    )
                )
        else:
            by_target[target] = module

    for entry in buildfile.entries:
        if entry.kind == "link":
            analysis.links.append(entry)

    # ---- what the startup script actually starts --------------------------
    analysis.started_with_lines = _started_commands(buildfile)
    analysis.started = [command for _line, command in analysis.started_with_lines]
    image_names = {os.path.basename(module.target) for module in analysis.modules}
    image_names |= {os.path.basename(link.target or "") for link in analysis.links if link.target}
    started_names = {os.path.basename(command.split()[0]) for command in analysis.started if command.split()}

    for line, command in analysis.started_with_lines:
        tokens = command.split()
        if not tokens:
            continue
        first = tokens[0].strip('"')
        if first in SHELL_KEYWORDS or first.startswith("$") or "=" in first:
            continue
        name = os.path.basename(first)
        if name not in image_names:
            analysis.issues.append(
                Issue(
                    line,
                    "error",
                    "start-missing",
                    f"the startup script starts '{name}', but no file with that name is in the image",
                )
            )

    # ---- architecture, autolink, shared library closure -------------------
    expected_machine = elfmod.qnx_machine(cpu) if cpu else None
    provided: Set[str] = set()
    for module in analysis.modules:
        provided.add(os.path.basename(module.target))
        if module.elf and module.elf.soname:
            provided.add(module.elf.soname)
    for link in analysis.links:
        if link.target:
            provided.add(os.path.basename(link.target))
        if link.source:
            provided.add(os.path.basename(link.source))

    for module in analysis.modules:
        info = module.elf
        if info is None:
            continue
        if expected_machine is not None and info.machine != expected_machine:
            analysis.issues.append(
                Issue(
                    module.entry.line,
                    "warning",
                    "arch-mismatch",
                    f"'{module.name}' is a {info.machine_name} ELF but the image targets {cpu} "
                    f"(mkifs does not check this; the target will fail to load it)",
                )
            )
        for needed in info.needed:
            if needed in provided:
                continue
            hints = library_hint(needed, sysroot, processor, processor_base)
            hint_text = f" (found on host: {hints[0]})" if hints else ""
            if module.entry.attrs.flag("optional"):
                level = "warning"
            else:
                level = "error"
            analysis.issues.append(
                Issue(
                    module.entry.line,
                    level,
                    "missing-shared-lib",
                    f"'{module.name}' needs {needed}, which is not in the image"
                    f"{hint_text}; mkifs autoso=list reports this, autoso=add would add it",
                )
            )

    # ---- bootstrap sanity --------------------------------------------------
    boot_entries = [entry for entry in analysis.modules if entry.entry.block == ".bootstrap"]
    if not boot_entries:
        analysis.issues.append(
            Issue(0, "warning", "no-bootstrap", "no .bootstrap section found; the image is not bootable")
        )
    else:
        first_names = [module.name for module in boot_entries]
        if not any(name.startswith("startup-") for name in first_names):
            analysis.issues.append(
                Issue(0, "warning", "no-startup", "the .bootstrap section does not include a startup-* binary")
            )

    ld_paths = _ld_library_path(buildfile)
    root_shared = [
        module
        for module in analysis.modules
        if module.elf and module.elf.soname and "/" not in module.target
    ]
    if root_shared and ld_paths and "/proc/boot" not in ld_paths:
        analysis.issues.append(
            Issue(
                root_shared[0].entry.line,
                "warning",
                "loader-path",
                "shared objects live at the image root, which the target mounts at /proc/boot, "
                "but LD_LIBRARY_PATH does not contain /proc/boot",
            )
        )

    # ---- binaries that are never started ----------------------------------
    if started_names:
        for module in analysis.modules:
            if not module.elf or module.elf.etype != elfmod.ET_EXEC:
                continue
            if module.entry.block == ".bootstrap":
                continue
            if module.name not in started_names:
                analysis.issues.append(
                    Issue(
                        module.entry.line,
                        "info",
                        "unused-binary",
                        f"'{module.name}' is in the image but is never started by the script",
                    )
                )

    # ---- size budget -------------------------------------------------------
    if max_size is not None and analysis.total_bytes > max_size:
        analysis.issues.append(
            Issue(
                0,
                "error",
                "size-budget",
                f"image is {analysis.total_bytes:,} bytes, over the {max_size:,} byte budget",
            )
        )

    analysis.issues.sort(key=lambda issue: (issue.line, issue.code))
    return analysis


def _size_of(path: str) -> int:
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


def _directory_size(path: str) -> int:
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            total += _size_of(os.path.join(root, name))
    return total


def _missing_message(
    entry: Entry,
    source: str,
    resolution: Resolution,
    sysroot: Optional[str],
    processor: Optional[str],
    processor_base: Optional[str],
) -> str:
    if not source:
        return "entry has no file specification"
    hint_dirs = default_target_dirs(sysroot, processor, processor_base) if sysroot else []
    sysroot_abs = os.path.abspath(sysroot) if sysroot else None
    tried = []
    for path in resolution.tried:
        absolute = os.path.abspath(path)
        if sysroot_abs and absolute.startswith(sysroot_abs):
            tried.append("$QNX_TARGET/" + os.path.relpath(absolute, sysroot_abs))
        else:
            tried.append(path)
    suggestions = _absent_hint(source, hint_dirs)
    parts = [f"'{source}' was not found on the host"]
    if tried:
        parts.append("tried: " + ", ".join(tried[:4]) + (" …" if len(tried) > 4 else ""))
    if sysroot is None:
        parts.append("no --sysroot given, so $QNX_TARGET paths were not searched")
    if suggestions:
        parts.append("did you mean: " + ", ".join(suggestions))
    return "; ".join(parts)


def _started_commands(buildfile: Buildfile) -> List[Tuple[int, str]]:
    commands: List[Tuple[int, str]] = []
    for entry in buildfile.entries:
        if entry.kind != "script" or entry.inline_text is not None:
            continue
        if entry.block != ".script":
            continue
        line = entry.spec.strip()
        if not line or line.startswith("#"):
            continue
        line = line.rstrip("&").strip()
        if not line:
            continue
        commands.append((entry.line, line))
    return commands


def _ld_library_path(buildfile: Buildfile) -> str:
    for entry in buildfile.entries:
        if entry.kind != "env":
            continue
        for token in entry.spec.split():
            if token.startswith("LD_LIBRARY_PATH="):
                return token.split("=", 1)[1]
    return ""
