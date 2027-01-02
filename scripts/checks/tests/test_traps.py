# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Trap tests of the page's gates: run on code that breaks a rule, the real ones must fail on it.

Each test feeds a violation to the gate exactly as `scripts/quality.sh` runs it (ESLint with the page's configuration,
type-coverage) and asserts the gate refuses it, by the rule's own id. A configuration weakened so that the violation
passes turns these red. Both read only files their tsconfig includes, so each violation is a file in the page's folders
for a moment: these tests run with nothing beside them (`test_traps_alone.py`). The rest are in `test_traps_python.py`.
"""

from __future__ import annotations

import os
import subprocess
from typing import TypedDict

from hookcalls import PAGE, page_file
from pydantic import TypeAdapter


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
