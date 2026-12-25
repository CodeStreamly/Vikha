# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests know of a folder of scripts: which of its modules run when some of them are started."""

from __future__ import annotations

import ast
from collections.abc import Iterable
from pathlib import Path


def imported(source: str) -> set[str]:
    """The top-level names a module's text imports, wherever in it the import stands."""
    names: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.add(node.module)
    return {name.partition(".")[0] for name in names}


def modules_run(folder: Path, starts: Iterable[str]) -> list[str]:
    """The modules of `folder` that run when `starts` do: themselves and all they import, at any depth, sorted; a
    name that is no file there (the standard library, an installed package) is left out."""
    found: set[str] = set()
    waiting = set(starts)
    while waiting:
        name = waiting.pop()
        path = folder / f"{name}.py"
        if path.is_file():
            found.add(name)
            waiting |= imported(path.read_text(encoding="utf-8")) - found
    return sorted(found)
