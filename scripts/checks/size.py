# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Size limits for every file of code we own, and for every Python function, with a baseline that only shrinks.

Files (lines, blank and comment lines included): code 250; a presentation component (`.tsx`, or a `.ts` under
`presentation/`) 150; a test file 300; a fixture (under `fixtures/`, or a `fixtures.*` / `support.py` file) 200.
Python functions (lines without blanks, comments and the docstring): 40, a test function (`test_*` in a test file) 30;
blocks nested at most 3 deep (`elif` adds no level, as in ESLint's max-depth). ESLint holds the TypeScript functions,
Ruff the complexity and the parameters; a Python file that does not parse fails here with the parser's error.
Left out by path: vendored and generated code, the design system's drop, `*.d.ts`, lock files, migrations.

What was over a limit when the limits came is in `size-baseline.json` with its number then (empty now). A
baselined file or function may not grow; when it shrinks, its number in the baseline must come down to the new
one (a baseline above the actual fails), and an entry that meets the limit must go: the baseline only ratchets.

    uv run python scripts/checks/size.py              every file git tracks or would track (the stage `size`)
    uv run python scripts/checks/size.py PATH ...     only these files, with no baseline
"""

from __future__ import annotations

import ast
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from pydantic import TypeAdapter
from repo import ROOT, report, repository_files, text_of

CODE = frozenset({".py", ".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".sh"})
FIXTURE_DATA = frozenset({".json", ".toml"})
EXCLUDED_PARTS = frozenset({"vendor", "node_modules", "dist", "design-system", "migrations", "mutants", "reports"})
EXCLUDED_SUFFIXES = (".d.ts", ".d.mts", ".d.cts")
BASELINE = Path(__file__).with_name("size-baseline.json")
FILE_LIMITS = {"code": 250, "presentation": 150, "test": 300, "fixture": 200}
FUNCTION_LINES = 40
TEST_LINES = 30
DEPTH = 3
BLOCKS = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.AsyncWith, ast.Try, ast.TryStar, ast.Match)
FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)


class Baseline(TypedDict):
    """The baseline file: a note for people, and the numbers by key."""

    note: str
    entries: dict[str, int]


BASELINE_FILE = TypeAdapter(Baseline)


@dataclass(frozen=True)
class Measure:
    """One measured thing: its key in the baseline, the number, the limit and what is counted."""

    key: str
    value: int
    limit: int
    what: str


def kind(relative: str) -> str | None:
    """Which file limit applies to this path, or None when the file is not ours to measure."""
    parts = relative.split("/")
    name = parts[-1]
    suffix = Path(name).suffix
    fixture = "fixtures" in parts[:-1] or name.startswith("fixtures.") or name == "support.py"
    if EXCLUDED_PARTS & set(parts[:-1]) or name.endswith(EXCLUDED_SUFFIXES):
        return None
    if fixture and (suffix in CODE or suffix in FIXTURE_DATA):
        return "fixture"
    if suffix not in CODE:
        return None
    if {"tests", "test"} & set(parts[:-1]) or name.startswith("test_") or ".test." in name:
        return "test"
    if suffix == ".tsx" or ("presentation" in parts and suffix == ".ts"):
        return "presentation"
    return "code"


def counted_lines(fn: ast.FunctionDef | ast.AsyncFunctionDef, lines: list[str]) -> int:
    """The function's lines without blank lines, comment lines and its docstring."""
    first, last = fn.lineno, fn.end_lineno or fn.lineno
    skipped: set[int] = set()
    doc = fn.body[0] if fn.body else None
    if isinstance(doc, ast.Expr) and isinstance(doc.value, ast.Constant) and isinstance(doc.value.value, str):
        skipped = set(range(doc.lineno, (doc.end_lineno or doc.lineno) + 1))
    body = (lines[n - 1].strip() for n in range(first, last + 1) if n not in skipped)
    return sum(1 for line in body if line and not line.startswith("#"))


def children(node: ast.AST) -> list[tuple[ast.AST, bool]]:
    """A block's direct statements, each with whether it is an `elif` (an If alone in an If's else)."""
    only_else = node.orelse[0] if isinstance(node, ast.If) and len(node.orelse) == 1 else None
    elif_ = only_else if isinstance(only_else, ast.If) else None
    return [(child, child is elif_) for child in ast.iter_child_nodes(node)]


def depth(node: ast.AST, level: int = 0) -> int:
    """The deepest nesting of blocks under `node`, nested functions and classes left to their own measure."""
    deepest = level
    for child, is_elif in children(node):
        if isinstance(child, (*FUNCTIONS, ast.ClassDef, ast.Lambda)):
            continue
        inner = level + (1 if isinstance(child, BLOCKS) and not is_elif else 0)
        deepest = max(deepest, depth(child, inner))
    return deepest


def qualified(tree: ast.Module) -> list[tuple[str, ast.FunctionDef | ast.AsyncFunctionDef]]:
    """Every function and method of a module with its dotted name (`Class.method`, `outer.inner`)."""
    found: list[tuple[str, ast.FunctionDef | ast.AsyncFunctionDef]] = []

    def visit(node: ast.AST, prefix: str) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (*FUNCTIONS, ast.ClassDef)):
                name = f"{prefix}{child.name}"
                if isinstance(child, FUNCTIONS):
                    found.append((name, child))
                visit(child, f"{name}.")

    visit(tree, "")
    return found


def python_measures(relative: str, text: str) -> list[Measure]:
    """The lines and the nesting depth of every function of a Python file; a test function has its own limit."""
    tree = ast.parse(text, relative)
    lines = text.splitlines()
    in_tests = kind(relative) == "test"
    measures: list[Measure] = []
    for name, fn in qualified(tree):
        key = f"{relative}::{name}"
        limit = TEST_LINES if in_tests and fn.name.startswith("test_") else FUNCTION_LINES
        measures.append(Measure(f"{key}:lines", counted_lines(fn, lines), limit, "function lines"))
        measures.append(Measure(f"{key}:depth", depth(fn), DEPTH, "nested blocks"))
    return measures


def measures_of(path: Path, relative: str) -> list[Measure]:
    """Everything measured in one file: its length, and in Python each function."""
    limit_kind = kind(relative)
    text = text_of(path) if limit_kind is not None else None
    if limit_kind is None or text is None:
        return []
    found = [Measure(relative, len(text.splitlines()), FILE_LIMITS[limit_kind], f"lines ({limit_kind} file)")]
    if path.suffix == ".py":
        found += python_measures(relative, text)
    return found


def judge(measure: Measure, baseline: dict[str, int]) -> str | None:
    """What is wrong with one measure against the limit and the baseline, or None."""
    base = baseline.get(measure.key)
    over = measure.value > measure.limit
    if base is None:
        return f"{measure.key}: {measure.value} {measure.what}, the limit is {measure.limit}" if over else None
    if not over:
        return f"{measure.key}: meets the limit now ({measure.value} <= {measure.limit}); remove it from the baseline"
    if measure.value > base:
        return f"{measure.key}: grew to {measure.value} {measure.what}; the baseline allows {base}"
    if measure.value < base:
        return f"{measure.key}: shrank to {measure.value}; lower its baseline from {base} to {measure.value}"
    return None


def read_baseline(path: Path = BASELINE) -> dict[str, int]:
    """The baselined numbers by key; the note beside them is for people."""
    return BASELINE_FILE.validate_json(path.read_text(encoding="utf-8"), strict=True)["entries"]


def findings(files: list[tuple[Path, str]], baseline: dict[str, int]) -> list[str]:
    """Every limit broken in these files, and every baseline entry that no longer matches what it names."""
    measures = [m for path, relative in files for m in measures_of(path, relative)]
    found = [line for m in measures if (line := judge(m, baseline)) is not None]
    seen = {m.key for m in measures}
    found += [f"{key}: in the baseline but no longer in the code; remove it" for key in baseline if key not in seen]
    return found


def main(argv: list[str]) -> int:
    paths = [Path(arg).resolve() for arg in argv[1:]]
    if paths:
        files = [(path, path.as_posix()) for path in paths]
        return report(findings(files, {}), f"{len(files)} files measured")
    every = [(path, path.relative_to(ROOT).as_posix()) for path in repository_files()]
    return report(findings(every, read_baseline()), f"{len(every)} files measured against the size limits")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
