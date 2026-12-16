# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every package the catalogs pin has a research record in Docs/Stack.md, and every record names a pinned package."""

from __future__ import annotations

import dependencies
import pytest

WORKSPACE = 'packages:\n  - apps/*\n\ncatalog:\n  "@acme/lint": 1.0.0\n  zod: 4.6.7\n\noverrides:\n  "x": 1\n'
PYPROJECT = '[tool.uv]\nconstraint-dependencies = [\n    "ruff==0.14.7",\n    "Py_Test==9.2.0",\n]\n'
HEAD = (
    "# The stack\n\n## Dependencies (read 2026-12-16)\n\n"
    "| Package | What it does for us | Weighed against | Alive | Licence |\n| --- | --- | --- | --- | --- |\n"
)


def row(name: str, weighed: str = "biome", alive: str = "1.0.0, 2026-12-01; 40 a year; 9 open issues") -> str:
    return f"| `{name}` | lints | {weighed} | {alive} | MIT |\n"


def stack(*rows: str, after: str = "\n## Next\n\n| `kept` | not a record |\n") -> str:
    return HEAD + "".join(rows) + after


def test_the_pinned_packages_are_read_from_both_catalogs() -> None:
    assert dependencies.pinned(WORKSPACE, PYPROJECT) == ["@acme/lint", "py-test", "ruff", "zod"]


def test_the_records_are_read_from_the_dependencies_section_only() -> None:
    assert sorted(dependencies.recorded(stack(row("zod"), row("ruff")))) == ["ruff", "zod"]


def test_a_stack_without_the_section_has_no_records() -> None:
    assert dependencies.recorded("# The stack\n\n| `zod` | x | y | z | MIT |\n") == {}


def test_every_pinned_package_with_a_full_record_passes() -> None:
    text = stack(row("@acme/lint"), row("py-test"), row("ruff"), row("zod"))
    assert dependencies.problems(dependencies.pinned(WORKSPACE, PYPROJECT), dependencies.recorded(text)) == []


def test_a_pinned_package_without_a_record_is_refused() -> None:
    assert dependencies.problems(["zod", "hono"], dependencies.recorded(stack(row("zod")))) == [
        (
            "hono: no research record in Docs/Stack.md → Dependencies (what it does for us, what it was weighed "
            "against, whether it is alive, its licence, read on a date)"
        ),
    ]


def test_a_record_of_a_package_nothing_pins_is_refused() -> None:
    assert dependencies.problems(["zod"], dependencies.recorded(stack(row("zod"), row("left-pad")))) == [
        "left-pad: recorded in Docs/Stack.md → Dependencies, but no catalog pins it",
    ]


def test_a_package_recorded_twice_is_refused() -> None:
    assert dependencies.problems(["zod"], dependencies.recorded(stack(row("zod"), row("zod")))) == [
        "zod: recorded 2 times in Docs/Stack.md → Dependencies",
    ]


@pytest.mark.parametrize(
    ("record", "missing"),
    [
        (row("zod", weighed=" "), "what it was weighed against"),
        (row("zod", alive=" "), "whether it is alive"),
        ("| `zod` | lints | biome | alive |\n", "its licence"),
    ],
)
def test_a_record_with_an_empty_part_is_refused(record: str, missing: str) -> None:
    assert dependencies.problems(["zod"], dependencies.recorded(stack(record))) == [
        f"zod: the record in Docs/Stack.md → Dependencies does not say {missing}",
    ]


def test_a_section_without_the_date_it_was_read_is_refused() -> None:
    text = stack(row("zod")).replace(" (read 2026-12-16)", "")
    assert dependencies.section_problems(text) == [
        "Docs/Stack.md: the section is `## Dependencies (read YYYY-MM-DD)`, the day the records were researched",
    ]


def test_a_package_below_its_latest_without_a_reason_is_refused() -> None:
    record = row("zod", alive="4.6.7, latest 5.0.0 (2026-12-01); no advisory")
    assert dependencies.problems(["zod"], dependencies.recorded(stack(record))) == [
        "zod: pinned below its latest, and the record in Docs/Stack.md → Dependencies does not say what holds it",
    ]


def test_a_package_below_its_latest_with_a_reason_passes() -> None:
    record = "| `zod` | lints | biome | 4.6.7, latest 5.0.0 (2026-12-01) | MIT | a major; tried with #9 |\n"
    assert dependencies.problems(["zod"], dependencies.recorded(stack(record))) == []


def test_a_package_at_its_latest_needs_no_reason() -> None:
    assert dependencies.problems(["zod"], dependencies.recorded(stack(row("zod")))) == []


def test_a_record_aligned_by_prettier_is_read() -> None:
    text = stack("| `zod`        | lints   | biome | 1.0.0, 2026-12-01 | MIT   |\n")
    assert dependencies.problems(["zod"], dependencies.recorded(text)) == []


def test_a_section_with_its_date_passes() -> None:
    assert dependencies.section_problems(stack(row("zod"))) == []
