# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The size limits: files and Python functions over a limit fail, and the baseline only ratchets down."""

from __future__ import annotations

from pathlib import Path

import pytest
import size

FUNCTION = "def f():\n" + "    x = 1\n" * 41
KINDS: dict[str, str | None] = {
    "apps/gantt/gantt/domain/plan.py": "code",
    "apps/gantt/web/src/presentation/page.ts": "presentation",
    "apps/gantt/web/src/presentation/Chart.tsx": "presentation",
    "apps/gantt/web/src/App.tsx": "presentation",
    "apps/gantt/tests/unit/test_plan.py": "test",
    "apps/gantt/web/src/plan.test.ts": "test",
    "apps/gantt/tests/fixtures/jira.json": "fixture",
    "apps/gantt/web/test/fixtures.ts": "fixture",
    "apps/gantt/tests/support.py": "fixture",
    "apps/gantt/web/vendor/echarts.mjs": None,
    "plugins/vikha-time/vendor/claude-code.d.ts": None,
    "apps/gantt/web/src/globals.d.ts": None,
    "apps/gantt/gantt/infrastructure/migrations/0001_settings.sql": None,
    "pnpm-lock.yaml": None,
    "README.md": None,
}
NESTED = (
    "def f(a):\n    if a:\n        for b in a:\n            while b:\n                if b:\n                    pass\n"
)


def measured(tmp_path: Path, relative: str, text: str) -> list[size.Measure]:
    path = tmp_path / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return size.measures_of(path, relative)


def test_each_file_gets_its_limit() -> None:
    assert {relative: size.kind(relative) for relative in KINDS} == KINDS


def test_a_long_file_and_a_long_function_are_over(tmp_path: Path) -> None:
    measures = measured(tmp_path, "apps/a.py", FUNCTION + "\n" * 210)
    found = size.findings([(tmp_path / "apps/a.py", "apps/a.py")], {})
    assert [m.key for m in measures] == ["apps/a.py", "apps/a.py::f:lines", "apps/a.py::f:depth"]
    assert found == [
        "apps/a.py: 252 lines (code file), the limit is 250",
        "apps/a.py::f:lines: 42 function lines, the limit is 40",
    ]


def test_blank_lines_comments_and_the_docstring_are_not_counted(tmp_path: Path) -> None:
    text = 'def f():\n    """Doc\n    more.\n    """\n\n    # note\n' + "    x = 1\n" * 39
    assert measured(tmp_path, "apps/a.py", text)[1].value == 40


def test_a_test_function_has_thirty_lines(tmp_path: Path) -> None:
    measures = measured(tmp_path, "apps/tests/test_a.py", "def test_a():\n" + "    x = 1\n" * 30)
    assert (measures[1].value, measures[1].limit) == (31, 30)


def test_nesting_is_counted_like_eslint(tmp_path: Path) -> None:
    elifs = "def g(a):\n    if a:\n        pass\n    elif a:\n        if a:\n            pass\n"
    deep = measured(tmp_path, "apps/a.py", NESTED + "    def inner():\n        pass\n    class C:\n        pass\n")
    assert deep[2].value == 4
    assert measured(tmp_path, "apps/b.py", elifs)[2].value == 2
    assert measured(tmp_path, "apps/c.py", "try:\n    pass\nexcept E:\n    pass\n") == [
        size.Measure("apps/c.py", 4, 250, "lines (code file)")
    ]


@pytest.mark.parametrize(
    ("value", "baseline", "expected"),
    [
        (260, {"a.py": 260}, None),
        (270, {"a.py": 260}, "a.py: grew to 270 lines (code file); the baseline allows 260"),
        (255, {"a.py": 260}, "a.py: shrank to 255; lower its baseline from 260 to 255"),
        (240, {"a.py": 260}, "a.py: meets the limit now (240 <= 250); remove it from the baseline"),
        (240, {}, None),
    ],
)
def test_the_baseline_only_ratchets_down(value: int, baseline: dict[str, int], expected: str | None) -> None:
    assert size.judge(size.Measure("a.py", value, 250, "lines (code file)"), baseline) == expected


def test_a_baseline_entry_for_code_that_is_gone_fails() -> None:
    assert size.findings([], {"gone.py": 300}) == ["gone.py: in the baseline but no longer in the code; remove it"]


def test_the_repository_baseline_reads_and_the_main_modes_run(tmp_path: Path) -> None:
    assert all(value > 0 for value in size.read_baseline().values())
    (tmp_path / "small.py").write_text("x = 1\n", encoding="utf-8")
    assert size.main(["size.py", str(tmp_path / "small.py")]) == 0
    assert size.main(["size.py"]) == 0
