"""The shared modules every app may use in its pure layers do no I/O (import-linter holds the same rule)."""

import ast
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "src" / "vikhacommon"
IO = {"requests", "icalendar", "os", "vikhacommon.http", "vikhacommon.ics"}


def imports(path: Path) -> set[str]:
    tree = ast.parse(path.read_text())
    names = {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    return names | {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module}


@pytest.mark.parametrize("module", ["timeoff.py", "jira.py"])
def test_pure_module_imports_no_io(module: str) -> None:
    assert not imports(SRC / module) & IO
