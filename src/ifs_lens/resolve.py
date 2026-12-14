"""Host-file resolution, following the search order documented for ``mkifs``.

``mkifs`` looks for a buildfile entry in this order (QNX SDP 8.0 Utilities
Reference, mkifs):

* an absolute host path is used as it is;
* a relative path that contains a directory separator is tried against the
  current working directory first;
* then against every directory of the ``search`` attribute, in order;
* then against the default paths inside ``$QNX_TARGET`` (or a ``-r rootdir``),
  which are, in order::

      $PROCESSOR/sbin
      $PROCESSOR/usr/sbin
      $PROCESSOR/boot/sys
      $PROCESSOR_BASE/boot/sys
      $PROCESSOR/bin
      $PROCESSOR/usr/bin
      $PROCESSOR/lib
      $PROCESSOR/lib/dll
      $PROCESSOR/usr/lib

The tool reproduces that order so it can report *where* mkifs would take a file
from, and, when a file is missing, the exact list of places that were tried.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import List, Optional, Sequence

DEFAULT_TARGET_SUBDIRS = [
    "{processor}/sbin",
    "{processor}/usr/sbin",
    "{processor}/boot/sys",
    "{processor_base}/boot/sys",
    "{processor}/bin",
    "{processor}/usr/bin",
    "{processor}/lib",
    "{processor}/lib/dll",
    "{processor}/usr/lib",
]


@dataclass
class Resolution:
    found: bool
    path: Optional[str] = None
    via: Optional[str] = None  # absolute | cwd | search | qnx_target | rootdir
    tried: List[str] = field(default_factory=list)
    is_dir: bool = False

    def as_dict(self) -> dict:
        return {
            "found": self.found,
            "path": self.path,
            "via": self.via,
            "tried": self.tried,
            "is_dir": self.is_dir,
        }


def default_target_dirs(
    sysroot: Optional[str],
    processor: Optional[str],
    processor_base: Optional[str],
) -> List[str]:
    if not sysroot:
        return []
    processor = processor or ""
    processor_base = processor_base or (processor.split("-")[0] if processor else "")
    directories: List[str] = []
    seen = set()
    for template in DEFAULT_TARGET_SUBDIRS:
        if "{processor_base}" in template and not processor_base:
            continue
        if "{processor}" in template and not processor:
            continue
        relative = template.format(processor=processor, processor_base=processor_base)
        if "{processor" in relative:
            continue
        path = os.path.join(sysroot, *relative.split("/"))
        if path in seen:
            continue
        seen.add(path)
        directories.append(path)
    return directories


def resolve(
    source: str,
    cwd: str,
    search_paths: Sequence[str] = (),
    target_dirs: Sequence[str] = (),
) -> Resolution:
    """Resolve one buildfile file specification to a host path."""

    source = source.strip().strip('"')
    tried: List[str] = []
    if not source:
        return Resolution(False, tried=tried)
    if os.path.isabs(source):
        tried.append(source)
        if os.path.exists(source):
            return Resolution(True, source, "absolute", tried, os.path.isdir(source))
        return Resolution(False, tried=tried)
    if "/" in source or "\\" in source:
        candidate = os.path.join(cwd, source)
        tried.append(candidate)
        if os.path.exists(candidate):
            return Resolution(True, candidate, "cwd", tried, os.path.isdir(candidate))
    for directory in search_paths:
        candidate = os.path.join(directory, source)
        tried.append(candidate)
        if os.path.exists(candidate):
            return Resolution(True, candidate, "search", tried, os.path.isdir(candidate))
    for directory in target_dirs:
        candidate = os.path.join(directory, source)
        tried.append(candidate)
        if os.path.exists(candidate):
            return Resolution(True, candidate, "qnx_target", tried, os.path.isdir(candidate))
    return Resolution(False, tried=tried)


def expand_search_attr(value: str) -> List[str]:
    """Split a ``search=`` value (colon separated) into directories."""

    parts = [part for part in value.split(":") if part]
    return parts


def library_hint(name: str, sysroot: Optional[str], processor: Optional[str],
                 processor_base: Optional[str]) -> List[str]:
    """Where a missing shared object would live inside a QNX SDP install."""

    if not sysroot:
        return []
    names = [name]
    if ".so" in name:
        # autolink installs ``libfoo.so.1`` from a host file that may be ``libfoo.so``
        stem = name.split(".so")[0] + ".so"
        if stem not in names:
            names.append(stem)
    candidates: List[str] = []
    for directory in default_target_dirs(sysroot, processor, processor_base):
        for candidate_name in names:
            path = os.path.join(directory, candidate_name)
            if os.path.exists(path) and path not in candidates:
                candidates.append(path)
    return candidates
