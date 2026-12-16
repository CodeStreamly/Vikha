# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""No swallowed errors in Python: every `except` hands the error on.

An `except` handler passes when its body

- raises (a bare `raise`, or a new error, best `from` the caught one);
- binds the exception (`except E as exc`) and puts it into what the handler produces: a `return`, `yield` or
  `raise` value, or an argument of a call (the error reporter's `report(exc, ...)`, an answer that carries it).

Anything else drops the error on the floor: `pass`, `...`, `continue`, `return None`, a fallback value that does not
say what failed, a handler that binds the error and never reads it. `contextlib.suppress` is refused as well. A narrow
parse fallback (`except ValueError: return None`) becomes an explicit failure: a result that carries the error, or a
raise. TypeScript has the same contract in the ESLint rule `vikha/no-swallowed-error`.

    uv run python scripts/checks/swallowed.py              every Python file git tracks or would track
    uv run python scripts/checks/swallowed.py PATH ...     only these files
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

from repo import ROOT, report, repository_files, text_of

EXCLUDED_PARTS = frozenset({"vendor", "node_modules", "mutants", ".venv"})
CARRIERS = (ast.Return, ast.Yield, ast.YieldFrom, ast.Call)


def reads(node: ast.AST, name: str) -> bool:
    """Does `node` read the variable `name` anywhere inside it?"""
    return any(isinstance(n, ast.Name) and n.id == name and isinstance(n.ctx, ast.Load) for n in ast.walk(node))


def carried(node: ast.AST, name: str) -> bool:
    """Is the bound error part of a returned or yielded value, or an argument of a call? (A raise passes anyway.)"""
    if isinstance(node, ast.Call):
        return any(reads(arg, name) for arg in [*node.args, *(k.value for k in node.keywords)])
    value = node.value if isinstance(node, (ast.Return, ast.Yield, ast.YieldFrom)) else None
    return value is not None and reads(value, name)


def hands_on(handler: ast.ExceptHandler) -> bool:
    """Does the handler raise, or carry the error it caught into what it produces?"""
    inside = [n for statement in handler.body for n in ast.walk(statement)]
    if any(isinstance(n, ast.Raise) for n in inside):
        return True
    name = handler.name
    return name is not None and any(isinstance(n, CARRIERS) and carried(n, name) for n in inside)


def suppresses(node: ast.AST) -> bool:
    """A call of `contextlib.suppress` (or of a name imported from it)."""
    if not isinstance(node, ast.Call):
        return False
    func = node.func
    return (isinstance(func, ast.Name) and func.id == "suppress") or (
        isinstance(func, ast.Attribute) and func.attr == "suppress"
    )


def source_findings(relative: str, text: str) -> list[str]:
    """Every handler of one Python source that swallows the error it caught."""
    try:
        tree = ast.parse(text)
    except SyntaxError as error:
        return [f"{relative}:{error.lineno}: does not parse: {error.msg}"]
    found: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ExceptHandler) and not hands_on(node):
            caught = ast.unparse(node.type) if node.type is not None else "everything"
            found.append(
                f"{relative}:{node.lineno}: `except {caught}` swallows the error: raise, report it, "
                "or carry it in the result (scripts/checks/swallowed.py)"
            )
        elif suppresses(node):
            found.append(f"{relative}:{getattr(node, 'lineno', 0)}: contextlib.suppress swallows the error")
    return found


def file_findings(path: Path, relative: str) -> list[str]:
    """The findings of one file, or none when it is not Python we own."""
    if path.suffix != ".py" or EXCLUDED_PARTS & set(relative.split("/")):
        return []
    text = text_of(path)
    return source_findings(relative, text) if text is not None else []


def main(argv: list[str]) -> int:
    paths = [Path(arg).resolve() for arg in argv[1:]]
    files = [(p, p.as_posix()) for p in paths] or [(p, p.relative_to(ROOT).as_posix()) for p in repository_files()]
    found = [line for path, relative in files for line in file_findings(path, relative)]
    return report(found, f"{len(files)} files, {len(found)} swallowed errors")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
