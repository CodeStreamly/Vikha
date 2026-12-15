"""Which files a copy writes, for the shell guard (`shell_targets.changed_words`).

A plain `cp a b .` writes `./a` and `./b`, never the folder as a whole, so copying a file into a folder that holds
protected files is no write of them (VK-63 point 15), but only when every option is a plain one (SIMPLE_OPTIONS):
any other option, long or abbreviated (`-r`, `--pa`, `-b`, `--suffix`), and GNU's `-t <folder>`, make every
argument count as written. A source whose name the hook cannot read (a brace, an expansion, a glob, a quote) makes
the folder count as written whole. Other copiers (`install`, `ln`, `rsync`, `ditto`, `scp`) keep their
last argument as the place written.

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import posixpath
import re

FLAT_COPIERS = frozenset({"cp", "gcp"})
# the only options a plain cp may carry for its names to be narrowed; a backup suffix (`-b`, `SIMPLE_BACKUP_SUFFIX`,
# `VERSION_CONTROL`) takes effect only with `-b` or `--backup`, which are not among them
SIMPLE_OPTIONS = re.compile(r"^-[finpvlsLHP]+$")
TARGET_FIRST = re.compile(r"^-[A-Za-z]*t|^--target")
UNREAD_NAME = re.compile(r"""[{}$`*?\[\]'"\\]""")  # a brace, an expansion, a glob or a quote: the name is unknown


def copied_to(head: str, args: list[str], options: list[str]) -> list[str]:
    """The places a copier writes: each source's name in the folder a plain `cp` copies into when the last argument
    is surely a folder (`.`, `..`, a trailing `/`), else the last argument, else (`-t`) every argument."""
    if any(TARGET_FIRST.match(option) or option.startswith("--parents") for option in options):
        return args  # the folder first, or the source's own folders kept under it: every argument may be written
    if head in FLAT_COPIERS and not all(SIMPLE_OPTIONS.match(option) for option in options):
        return args  # `--pa` (`--parents`), `-b` with a suffix, `--backup`, `-r`...: any argument may be written
    unread = any(UNREAD_NAME.search(source) for source in args[:-1])  # `{a,guarded.py}`, `*.py`, `$f`: any name
    if head not in FLAT_COPIERS or len(args) < 2 or unread:
        return args[-1:]
    folder = args[-1]
    if folder not in {".", ".."} and not folder.endswith("/"):
        return args[-1:]  # a file, or a folder the hook does not know for one: judged as written whole
    return [f"{folder.rstrip('/') or '/'}/{posixpath.basename(source.rstrip('/'))}" for source in args[:-1]]
