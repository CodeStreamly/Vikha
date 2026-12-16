# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Trap tests: the real gates, run on code that breaks a rule, must fail on it.

Each test feeds a violation to the gate exactly as `scripts/quality.sh` runs it (ESLint with the page's
configuration, mypy and Ruff with the repository's, type-coverage, the size and swallowed-error checks) and asserts
the gate refuses it, by the rule's own id. A configuration weakened so that the violation passes turns these red.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from typing import TypedDict

from hookcalls import PAGE, page_file
from pydantic import TypeAdapter
from repo import ROOT

VENV = ROOT / ".venv/bin"


class Message(TypedDict):
    ruleId: str | None


class Result(TypedDict):
    messages: list[Message]


REPORT = TypeAdapter(list[Result])
LONG_FUNCTION = "/** A probe. */\nexport function long(): number {\n" + "  let n = 0;\n" * 41 + "  return 0;\n}\n"
LONG_TEST = (
    "/** A probe. */\nimport assert from 'node:assert/strict';\nimport { test } from 'node:test';\n\n"
    "void test('a long test', () => {\n" + "  assert.equal(1, 1);\n" * 31 + "});\n"
)
COMPLEX = (
    "/** A probe. */\nexport function branchy(a: number, b: number, c: number, d: number): number {\n"
    + "".join(f"  if (a === {i}) {{\n    return {i};\n  }}\n" for i in range(9))
    + "  return b + c + d;\n}\n"
)


def eslint(code: str, folder: str = "test") -> set[str]:
    """The rule ids ESLint reports for a file in a folder of the page."""
    with page_file(code, folder) as path:
        done = subprocess.run(
            [str(PAGE / "node_modules/.bin/eslint"), "--format", "json", str(path.relative_to(PAGE))],
            cwd=PAGE,
            capture_output=True,
            text=True,
            check=False,
        )
    return {str(m["ruleId"]) for result in REPORT.validate_json(done.stdout) for m in result["messages"]}


def gate(command: list[str], code: str, tmp_path: Path) -> subprocess.CompletedProcess[str]:
    """Run a repository gate on a Python file holding `code`."""
    probe = tmp_path / "probe.py"
    probe.write_text(code, encoding="utf-8")
    return subprocess.run([*command, str(probe)], cwd=ROOT, capture_output=True, text=True, check=False)


def test_eslint_refuses_any_in_every_form() -> None:
    found = eslint("/** A probe. */\nexport const probe: any = JSON.parse('1') as any;\n")
    assert "@typescript-eslint/no-explicit-any" in found


def test_eslint_refuses_a_swallowed_error() -> None:
    found = eslint(
        "/** A probe. */\nexport function f(): void {\n  try {\n    f();\n  } catch {\n    return;\n  }\n}\n"
    )
    assert "vikha/no-swallowed-error" in found


def test_eslint_refuses_a_long_and_a_complex_function_and_a_long_test() -> None:
    assert "max-lines-per-function" in eslint(LONG_FUNCTION, "src/domain")
    assert {"complexity", "max-params"} <= eslint(COMPLEX, "src/domain")
    assert "vikha/max-test-lines" in eslint(LONG_TEST)


def test_type_coverage_refuses_a_hidden_any() -> None:
    with page_file("/** A probe. */\nexport const hidden = JSON.parse('1');\n"):
        done = subprocess.run(
            ["pnpm", "run", "type-coverage"],
            cwd=PAGE,
            capture_output=True,
            text=True,
            check=False,
        )
    assert done.returncode != 0
    assert f"trapProbe{os.getpid()}.ts" in done.stdout + done.stderr


def test_mypy_refuses_any(tmp_path: Path) -> None:
    done = gate(
        [str(VENV / "mypy"), "--config-file", "pyproject.toml"], "from typing import Any\nx: Any = 1\n", tmp_path
    )
    assert done.returncode == 1
    assert 'Explicit "Any" is not allowed' in done.stdout


def test_ruff_refuses_except_pass_and_long_parameter_lists(tmp_path: Path) -> None:
    code = '"""Probe."""\n\n\ndef f(a: int, b: int, c: int, d: int) -> None:\n    try:\n        print(a, b, c, d)\n'
    done = gate(
        [str(VENV / "ruff"), "check", "--config", "pyproject.toml"], code + "    except:\n        pass\n", tmp_path
    )
    assert done.returncode == 1
    assert {"E722", "S110", "PLR0913"} <= {word for word in done.stdout.split() if word[:1].isupper()}


def test_the_size_and_swallowed_checks_refuse_their_violations(tmp_path: Path) -> None:
    oversized = "x = 1\n" * 251 + "try:\n    x = 2\nexcept ValueError:\n    pass\n"
    size = gate([sys.executable, "scripts/checks/size.py"], oversized, tmp_path)
    swallowed = gate([sys.executable, "scripts/checks/swallowed.py"], oversized, tmp_path)
    assert (size.returncode, swallowed.returncode) == (1, 1)
    assert "255 lines (code file), the limit is 250" in size.stderr
    assert "swallows the error" in swallowed.stderr
