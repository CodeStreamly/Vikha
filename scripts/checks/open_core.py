# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The open core runs without ee/: no AGPL file refers to it, and ee/ holds no code until a build proves it (#127).

Vikha is open core (`.claude/rules/product.md`): the AGPL-3.0 code must build, pass its tests and run with `ee/`
deleted. What would break with it gone is a reference to it, so every code and configuration file outside `ee/` is
read for one: an import or a path that lands in the root's `ee/` (`../../ee/x`, `./ee/x`, `ee/x`, `$ROOT/ee/x`),
the package `@vikha/ee`, a Python `import ee` / `from ee`. Prose (Markdown) may name the folder; lock files are
the package manager's. `ee/` itself may hold its licence only: the first file of code there fails the stage until
it also builds and tests a copy of the tree without `ee/` (#127). Run as the quality stage `open-core`.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from parsing import groups
from repo import ROOT, report, repository_files, text_of

EE = "ee"
CODE = frozenset({".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".py", ".json", ".jsonc", ".yaml", ".yml"})
CODE_TOO = frozenset({".toml", ".sh", ".bash"})
LOCKS = frozenset({"pnpm-lock.yaml", "package-lock.json", "uv.lock"})
OWN = frozenset(  # the checks that name ee/ to find it: this one, and the licence lines' (ee/ is commercial)
    f"scripts/checks/{name}"
    for name in ("open_core.py", "tests/test_open_core.py", "licence_headers.py", "tests/test_licence_headers.py")
)
LICENCE_ONLY = frozenset({"ee/LICENSE.md"})
# A path into ee/: what comes before it is nothing, ./, ../ repeated, / or a variable; before that, no path character.
PATH = re.compile(r"(?<![\w.@/$-])(\./|(?:\.\./)+|/|\$\{?\w+\}?/)?ee/")
PACKAGE = re.compile(r"@vikha/ee(?![\w-])")
PYTHON = re.compile(r"^\s*(?:from|import)\s+ee(?:\.|\s|$)")
WHY = "refers to ee/, which the open core must run without"


def is_code(relative: str) -> bool:
    """A code or configuration file of the open core, which must not refer to ee/."""
    path = Path(relative)
    if relative.startswith(f"{EE}/") or relative in OWN or path.name in LOCKS:
        return False
    return path.suffix in CODE | CODE_TOO or path.name.startswith("Dockerfile")


def lands_in_ee(prefix: str, folder: Path, root: Path) -> bool:
    """Whether a path into an `ee/` with this prefix, written in `folder`, is the root's `ee/`."""
    if prefix.startswith("."):
        return (folder / prefix / EE).resolve() == (root / EE).resolve()
    return True  # bare, absolute or after a variable: read from the root, as scripts, Dockerfiles and configs are


def refers_to_ee(line: str, folder: Path, root: Path) -> bool:
    """Whether one line imports, depends on or points into ee/."""
    if PACKAGE.search(line) or PYTHON.match(line):
        return True
    return any(lands_in_ee(prefix, folder, root) for (prefix,) in groups(PATH, line))


def findings(path: Path, root: Path = ROOT) -> list[str]:
    """Each line of an open-core file that refers to ee/."""
    relative = path.relative_to(root).as_posix()
    text = text_of(path) if is_code(relative) else None
    if text is None:
        return []
    lines = enumerate(text.splitlines(), 1)
    return [f"{relative}:{row}: {WHY}" for row, line in lines if refers_to_ee(line, path.parent, root)]


def ee_code(root: Path = ROOT) -> list[str]:
    """Each file in ee/ beyond its licence: code there needs the stage to build and test the tree without it."""
    folder = root / EE
    files = sorted(p.relative_to(root).as_posix() for p in folder.rglob("*") if p.is_file()) if folder.is_dir() else []
    return [
        f"{name}: ee/ holds code: the stage must also build and test the tree without ee/ (#127)"
        for name in files
        if name not in LICENCE_ONLY
    ]


def main(root: Path = ROOT) -> int:
    """The stage."""
    files = repository_files()
    found = [line for path in files for line in findings(path, root)] + ee_code(root)
    return report(found, f"{len(files)} files, {len(found)} references to ee/ from the open core")


if __name__ == "__main__":
    sys.exit(main())
