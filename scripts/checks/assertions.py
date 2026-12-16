# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every Python test asserts something.

A test that asserts nothing stays green however wrong the code is, so a green run would prove nothing.
A test function asserts when its body has an `assert`, a `pytest.raises` / `pytest.warns` block, or a
call to a helper whose name starts with `assert` or `expect` (such a helper does the check). Run from the
repository root: `uv run python scripts/checks/assertions.py`.
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

from repo import ROOT, report

TEST_DIRS = ("scripts/checks/tests",)
RAISES = {"raises", "warns"}


def _called_name(node: ast.Call) -> str:
    func = node.func
    if isinstance(func, ast.Name):
        return func.id
    if isinstance(func, ast.Attribute):
        return func.attr
    return ""


def asserts(fn: ast.FunctionDef | ast.AsyncFunctionDef) -> bool:
    """True when the body checks something: assert, pytest.raises/warns, or an assert*/expect* helper."""
    for node in ast.walk(fn):
        if isinstance(node, ast.Assert):
            return True
        if isinstance(node, ast.Call):
            name = _called_name(node)
            if name in RAISES or name.startswith(("assert", "expect")):
                return True
    return False


def silent_tests(path: Path) -> list[str]:
    """`file:line name` of each test function in the file that asserts nothing."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    return [
        f"{path.relative_to(ROOT)}:{node.lineno} {node.name}"
        for node in ast.walk(tree)
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef)
        and node.name.startswith("test")
        and not asserts(node)
    ]


def main() -> int:
    files = sorted(p for d in TEST_DIRS for p in (ROOT / d).rglob("test_*.py"))
    if not files:
        print("No test files found: the check is pointed at the wrong folders", file=sys.stderr)
        return 1
    found = [line for f in files for line in silent_tests(f)]
    return report(
        [f"{line}: the test asserts nothing" for line in found],
        f"{len(files)} test files, {len(found)} tests without an assertion",
    )


if __name__ == "__main__":
    sys.exit(main())
