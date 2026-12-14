"""Parser for QNX system image buildfiles (the input format of ``mkifs``).

The grammar implemented here follows the QNX SDP 8.0 Utilities Reference for
``mkifs`` (https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkifs.html):

* a line is ``[attributes] file_specification`` and both halves are optional;
* an attribute line on its own applies to every following file, attributes on a
  line with a file apply only to that file;
* boolean attributes are written ``+name`` / ``-name``, value attributes
  ``name=value``, and a leading ``?`` makes the attribute conditional;
* a file specification is one of ``path``, ``target=host`` or an inline file
  ``target={ ... }``;
* ``#`` starts a comment (it must follow a space), and a trailing backslash
  continues the line outside inline files.

The parser is deliberately tolerant: it records what it could not understand as
a parse issue instead of raising, because an analyzer is most useful on the
buildfile that a developer is currently fighting with.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Tuple

# Attributes documented in the QNX SDP 8.0 mkifs reference, split by kind.
BOOLEAN_ATTRS = {
    "autolink",
    "big_pages",
    "bigendian",
    "dupignore",
    "followlink",
    "include",
    "keeplinked",
    "optional",
    "page_align",
    "raw",
    "script",
}
VALUE_ATTRS = {
    "autoso",
    "cd",
    "chain",
    "cksum",
    "compress",
    "dperms",
    "drop",
    "filter",
    "gid",
    "image",
    "keepsection",
    "linker",
    "module",
    "mount",
    "mtime",
    "pagesizes",
    "perms",
    "phys_align",
    "physical",
    "prefix",
    "ram",
    "search",
    "sha256",
    "sha512",
    "type",
    "uid",
    "virtual",
}
KNOWN_ATTRS = BOOLEAN_ATTRS | VALUE_ATTRS

# Attributes that are boolean in some buildfiles and take a value in others.
BOOL_OR_VALUE = {"compress", "ifs_csa"}

BLOCK_OPEN = re.compile(r"^(?P<spec>.*?)=\s*\{\s*$")
ATTR_LINE = re.compile(r"^\s*\[(?P<attrs>.*)\]\s*(?P<rest>.*)$")
ENV_LINE = re.compile(r"^[A-Z_][A-Z0-9_]*=")


@dataclass
class Issue:
    """Something worth telling the user about, tied to a buildfile line."""

    line: int
    level: str  # "error" | "warning" | "info"
    code: str
    message: str

    def as_dict(self) -> dict:
        return {
            "line": self.line,
            "level": self.level,
            "code": self.code,
            "message": self.message,
        }


@dataclass
class Attrs:
    boolean: Dict[str, bool] = field(default_factory=dict)
    values: Dict[str, str] = field(default_factory=dict)
    conditional: Dict[str, bool] = field(default_factory=dict)

    def merged(self, other: "Attrs") -> "Attrs":
        out = Attrs(dict(self.boolean), dict(self.values), dict(self.conditional))
        out.boolean.update(other.boolean)
        out.values.update(other.values)
        out.conditional.update(other.conditional)
        return out

    def flag(self, name: str, default: bool = False) -> bool:
        return self.boolean.get(name, default)


@dataclass
class Entry:
    """One file (or script line, or environment line) in a buildfile."""

    line: int
    kind: str  # file | link | dir | inline | bootfile | script | env
    spec: str
    attrs: Attrs = field(default_factory=Attrs)
    target: Optional[str] = None
    source: Optional[str] = None
    args: str = ""
    block: Optional[str] = None
    inline_text: Optional[str] = None

    def as_dict(self) -> dict:
        return {
            "line": self.line,
            "kind": self.kind,
            "target": self.target,
            "source": self.source,
            "args": self.args,
            "block": self.block,
            "attrs": {
                "boolean": self.attrs.boolean,
                "values": self.attrs.values,
            },
            "inline_bytes": len(self.inline_text.encode("utf-8")) if self.inline_text is not None else None,
        }


@dataclass
class Buildfile:
    path: str
    entries: List[Entry]
    issues: List[Issue]
    variables: Dict[str, str]

    def files(self) -> Iterable[Entry]:
        for entry in self.entries:
            if entry.kind in ("file", "bootfile", "inline"):
                yield entry

    def as_dict(self) -> dict:
        return {
            "path": self.path,
            "entries": [entry.as_dict() for entry in self.entries],
            "issues": [issue.as_dict() for issue in self.issues],
            "variables": self.variables,
        }


def split_tokens(text: str) -> List[str]:
    """Split on whitespace, treating a double-quoted run as one token."""

    tokens: List[str] = []
    current: List[str] = []
    quoted = False
    for char in text:
        if char == '"':
            quoted = not quoted
            current.append(char)
            continue
        if char.isspace() and not quoted:
            if current:
                tokens.append("".join(current))
                current = []
            continue
        current.append(char)
    if current:
        tokens.append("".join(current))
    return tokens


def strip_comment(line: str) -> str:
    """Cut a ``#`` comment that follows whitespace, outside double quotes."""

    quoted = False
    for index, char in enumerate(line):
        if char == '"':
            quoted = not quoted
            continue
        if char == "#" and not quoted and (index == 0 or line[index - 1] in " \t"):
            return line[:index]
    return line


def expand_variables(value: str, variables: Dict[str, str]) -> Tuple[str, List[str]]:
    """Expand ``$VAR`` and ``${VAR}``; return the value and any missing names."""

    missing: List[str] = []

    def replace_braced(match: "re.Match[str]") -> str:
        name = match.group(1)
        if name in variables:
            return variables[name]
        missing.append(name)
        return match.group(0)

    def replace_bare(match: "re.Match[str]") -> str:
        name = match.group(1)
        if name in variables:
            return variables[name]
        missing.append(name)
        return match.group(0)

    value = re.sub(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}", replace_braced, value)
    value = re.sub(r"\$([A-Za-z_][A-Za-z0-9_]*)", replace_bare, value)
    return value, missing


def parse_attrs(inner: str) -> Tuple[Attrs, List[str]]:
    attrs = Attrs()
    unknown: List[str] = []
    for token in split_tokens(inner):
        conditional = token.startswith("?")
        if conditional:
            token = token[1:]
        if not token:
            continue
        if token[0] in "+-":
            name = token[1:]
            attrs.boolean[name] = token[0] == "+"
            if name not in KNOWN_ATTRS and name not in BOOL_OR_VALUE:
                unknown.append(name)
            if conditional:
                attrs.conditional[name] = True
            continue
        if "=" in token:
            name, value = token.split("=", 1)
        else:
            name, value = token, ""
        attrs.values[name] = value
        if name not in KNOWN_ATTRS and name not in BOOL_OR_VALUE:
            unknown.append(name)
        if conditional:
            attrs.conditional[name] = True
    return attrs, unknown


def split_spec(spec: str) -> Tuple[Optional[str], str]:
    """Return ``(left, right)`` for ``left=right``; left is ``None`` otherwise."""

    quoted = False
    for index, char in enumerate(spec):
        if char == '"':
            quoted = not quoted
            continue
        if char == "=" and not quoted:
            return spec[:index].strip(), spec[index + 1 :].strip()
    return None, spec.strip()


def join_target(prefix: Optional[str], name: str) -> str:
    if not prefix:
        return name
    return prefix.rstrip("/") + "/" + name.lstrip("/")


def classify(attrs: Attrs, spec: str) -> str:
    file_type = attrs.values.get("type", "")
    if file_type == "link":
        return "link"
    if file_type == "dir":
        return "dir"
    if attrs.flag("script"):
        return "script"
    if "virtual" in attrs.values:
        return "bootfile"
    if "module" in attrs.values:
        return "file"
    return "file"


class _Parser:
    def __init__(self, text: str, path: str, variables: Dict[str, str]):
        self.text = text
        self.path = path
        self.variables = variables
        self.entries: List[Entry] = []
        self.issues: List[Issue] = []

    def _expand_attrs(self, attrs: Attrs, number: int) -> Attrs:
        """Expand variables in attribute values, the way mkifs does."""

        if not attrs.values:
            return attrs
        expanded = Attrs(dict(attrs.boolean), {}, dict(attrs.conditional))
        for name, value in attrs.values.items():
            new_value, missing = expand_variables(value, self.variables)
            for variable in sorted(set(missing)):
                self.issues.append(
                    Issue(number, "warning", "undefined-variable", f"variable '{variable}' is not defined")
                )
            expanded.values[name] = new_value
        return expanded

    def parse(self) -> Buildfile:
        lines = self.text.splitlines()
        persistent = Attrs()
        persistent_prefix: Optional[str] = None
        index = 0
        while index < len(lines):
            raw = lines[index]
            number = index + 1
            index += 1
            line = strip_comment(raw).rstrip()
            if not line.strip():
                continue
            # A block is opened by ``name = {`` and closed by a lone ``}``.
            attrs = Attrs()
            rest = line.strip()
            match = ATTR_LINE.match(line)
            unknown_attrs: List[str] = []
            if match:
                attrs, unknown_attrs = parse_attrs(match.group("attrs"))
                for name in unknown_attrs:
                    self.issues.append(
                        Issue(
                            number,
                            "warning",
                            "unknown-attribute",
                            f"attribute '{name}' is not in the QNX 8.0 mkifs attribute list",
                        )
                    )
                rest = match.group("rest").strip()
            attrs = self._expand_attrs(attrs, number)
            if not rest:
                persistent = persistent.merged(attrs)
                if "prefix" in attrs.values:
                    persistent_prefix = attrs.values["prefix"]
                continue
            block_match = BLOCK_OPEN.match(rest)
            if block_match:
                spec = block_match.group("spec").strip()
                merged = persistent.merged(attrs)
                body: List[str] = []
                while index < len(lines):
                    candidate = lines[index]
                    index += 1
                    if candidate.strip() == "}":
                        break
                    body.append(candidate)
                else:
                    self.issues.append(
                        Issue(number, "error", "unterminated-block", f"block '{spec}' is never closed")
                    )
                entry = self._make_entry(number, merged, spec, persistent_prefix, block=True)
                entry.inline_text = "\n".join(body)
                entry.block = spec
                entry.target = spec
                entry.source = None
                entry.kind = "script" if merged.flag("script") else ("bootfile" if "virtual" in merged.values else "inline")
                self.entries.append(entry)
                self._parse_block_body(body, start_line=number, block=spec)
                continue
            merged = persistent.merged(attrs)
            entry = self._make_entry(number, merged, rest, persistent_prefix, block=False)
            self.entries.append(entry)
        return Buildfile(self.path, self.entries, self.issues, self.variables)

    def _parse_block_body(self, body: List[str], start_line: int, block: str) -> None:
        """Parse the lines inside ``.bootstrap`` / ``.script`` blocks."""

        persistent = Attrs()
        for offset, raw in enumerate(body):
            number = start_line + offset + 1
            line = strip_comment(raw).rstrip()
            if not line.strip():
                continue
            if line.strip() in ("{", "}"):
                continue
            attrs = Attrs()
            rest = line.strip()
            match = ATTR_LINE.match(line)
            if match:
                attrs, _unknown = parse_attrs(match.group("attrs"))
                attrs = self._expand_attrs(attrs, number)
                rest = match.group("rest").strip()
                if not rest:
                    persistent = persistent.merged(attrs)
                    continue
            merged = persistent.merged(attrs)
            if ENV_LINE.match(rest):
                self.entries.append(
                    Entry(number, "env", rest, merged, target=None, source=None, block=block)
                )
                continue
            tokens = split_tokens(rest)
            spec = tokens[0]
            args = rest[len(spec) :].strip()
            value, missing = expand_variables(spec, self.variables)
            for name in sorted(set(missing)):
                self.issues.append(
                    Issue(number, "warning", "undefined-variable", f"variable '{name}' is not defined")
                )
            kind = "script" if block and block.endswith(".script") else "file"
            entry = Entry(
                line=number,
                kind=kind,
                spec=rest,
                attrs=merged,
                target=None,
                source=value,
                args=args,
                block=block,
            )
            if kind == "file":
                entry.target = join_target(merged.values.get("prefix"), os.path.basename(value.rstrip("/")))
            self.entries.append(entry)

    def _make_entry(
        self,
        number: int,
        attrs: Attrs,
        rest: str,
        persistent_prefix: Optional[str],
        block: bool,
    ) -> Entry:
        left, right = split_spec(rest)
        kind = classify(attrs, rest)
        prefix = attrs.values.get("prefix", persistent_prefix)
        if kind == "link":
            target, source = left, right
            return Entry(number, "link", rest, attrs, target=target, source=source)
        if left is not None:
            target = left
            source = right
        else:
            source = right
            target = join_target(prefix, os.path.basename(source.rstrip("/")))
        if kind == "dir":
            target = left if left is not None else source
            source = None
        expanded, missing = expand_variables(source or "", self.variables)
        for name in sorted(set(missing)):
            self.issues.append(
                Issue(number, "warning", "undefined-variable", f"variable '{name}' is not defined")
            )
        return Entry(number, kind, rest, attrs, target=target, source=expanded)


def default_variables(qnx_target: Optional[str] = None, processor: Optional[str] = None) -> Dict[str, str]:
    """Variables mkifs expands, seeded from the environment and CLI flags."""

    variables = {
        "QNX_TARGET": qnx_target or os.environ.get("QNX_TARGET", ""),
        "QNX_HOST": os.environ.get("QNX_HOST", ""),
        "PROCESSOR": processor or os.environ.get("PROCESSOR", ""),
        "MKIFS_PATH": os.environ.get("MKIFS_PATH", ""),
    }
    if variables["PROCESSOR"]:
        base = variables["PROCESSOR"].split("-")[0]
        variables.setdefault("PROCESSOR_BASE", os.environ.get("PROCESSOR_BASE", base))
    elif "PROCESSOR_BASE" in os.environ:
        variables["PROCESSOR_BASE"] = os.environ["PROCESSOR_BASE"]
    else:
        variables["PROCESSOR_BASE"] = ""
    return {key: value for key, value in variables.items() if value}


def parse_text(text: str, path: str = "<buildfile>", variables: Optional[Dict[str, str]] = None) -> Buildfile:
    return _Parser(text, path, variables or {}).parse()


def parse_file(path: str, variables: Optional[Dict[str, str]] = None) -> Buildfile:
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        text = handle.read()
    return parse_text(text, path, variables)
