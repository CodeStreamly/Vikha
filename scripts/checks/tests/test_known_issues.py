# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every known-issue mark names its open card: a mark with none, a finished one, one there is not or a hole is found."""

from __future__ import annotations

from pathlib import Path

import card_refs
import known_issues
import pytest
import repo
from card_fakes import make_cards
from parsing import Unparsed

TSDOC = "/**\n * Adds.\n *\n * @knownIssue scope - the window offers an overhead the server does not keep\n * yet{tail}\n */\n"
PYTHON = '"""A check.\n\n@knownIssue A function the project defines reads as a read{tail}\n"""\n'
COMMENT = "x = 1\n# @knownIssue: an escaped backquote is judged too{tail}\n# and refused\ny = 2\n"
FINISHED = "is finished: fix the code and drop the mark, or name the open card"
UNNAMED = "names no card: write the open card it waits on, (VH-<n>)"
HOLE = "security: a hole is told only on its card, never in the code (agents/defects.md)"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (
            TSDOC.format(tail=" (#24)"),
            [(4, "scope - the window offers an overhead the server does not keep yet (#24)")],
        ),
        (PYTHON.format(tail=" (#313)"), [(3, "A function the project defines reads as a read (#313)")]),
        (COMMENT.format(tail=" (#314)"), [(2, ": an escaped backquote is judged too (#314) and refused")]),
        ("const s = '/**\\n * @knownIssue slow\\n */';\n", []),
        ("/** Adds. */\nconst a = 1;\n", []),
    ],
)
def test_a_mark_is_read_with_the_lines_that_carry_it_on(text: str, expected: list[tuple[int, str]]) -> None:
    assert known_issues.marks(text) == expected


def test_a_mark_ends_at_the_next_tag() -> None:
    text = "/**\n * @knownIssue design - drawn by the page (#269)\n * @invariant mounts once\n */\n"
    assert known_issues.marks(text) == [(2, "design - drawn by the page (#269)")]


@pytest.mark.parametrize(
    ("mark", "expected"),
    [
        ("scope - kept for later (VH-24)", None),
        ("design - built by VH-26 once drawn", None),
        ("scope - kept for later (#240)", None),
        ("scope - kept for later", UNNAMED),
        ("scope - kept for later (VH-12)", f"VH-12 {FINISHED}"),
        ("scope - kept for later (#130)", f"#130 {FINISHED}"),
        ("scope - kept for later (VH-999)", f"VH-999 is not among the cards: {card_refs.RUN}"),
        ("scope - kept for later (#999)", "#999 has no card: name the card itself"),
        ("scope - two (VH-24, VH-11)", f"VH-11 {FINISHED}"),
        ("security - a grant reads the whole workspace (VH-24)", HOLE),
        (": Security - told anyway (VH-24)", HOLE),
        ("securityless - a word that only starts so (VH-24)", None),
    ],
)
def test_a_mark_needs_an_open_card_and_no_hole(mark: str, expected: str | None) -> None:
    assert known_issues.problem(mark, make_cards()) == expected


@pytest.mark.parametrize(
    ("mark", "expected"),
    [("scope - later (VH-999, #7)", None), ("scope - later", UNNAMED), ("security - told (VH-24)", HOLE)],
)
def test_where_the_cards_are_not_known_a_mark_is_judged_by_its_shape(mark: str, expected: str | None) -> None:
    assert known_issues.problem(mark, None) == expected


def test_a_file_reports_each_mark_without_an_open_card_by_line(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text(TSDOC.format(tail="") + TSDOC.format(tail=" (VH-24)"), encoding="utf-8")
    found = known_issues.findings(tmp_path / "a.ts", tmp_path, make_cards())
    assert found == [f"a.ts:4: @knownIssue {UNNAMED}"]


def test_only_code_files_outside_the_design_drop_are_read(tmp_path: Path) -> None:
    drop = tmp_path / "apps/gantt/design-system"
    drop.mkdir(parents=True)
    (drop / "bundle.js").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (drop / "index.d.ts").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (tmp_path / "notes.md").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (tmp_path / "b.py").write_bytes(b"\xff\xfe\x00")
    found = [known_issues.findings(tmp_path / name, tmp_path, None) for name in ("notes.md", "b.py")]
    assert [*found, known_issues.findings(drop / "index.d.ts", tmp_path, None)] == [[], [], []]


MARKED = "/** @knownIssue defect - a task is found by a key it never had (VH-24) */\n"
BARE = "a test expected to fail stands right under the @knownIssue of its open card"


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (f"{MARKED}test.fails('a', () => undefined);\n", []),
        (f"{TSDOC.format(tail=' (VH-24)')}  it.expectFailure('a', () => undefined);\n", []),
        ("# @knownIssue defect - a day is lost (VH-24)\n@pytest.mark.xfail(strict=True)\n", []),
        ("test.fails('a', () => undefined);\n", [1]),
        (f"{MARKED}test('b', () => undefined);\ntest.fails('a', () => undefined);\n", [3]),
        ("/** Adds. */\nit.fails('a', () => undefined);\n", [2]),
        ("test('a', { fails: true }, () => undefined);\n", [1]),
        ("test('a', { timeout: 5, expectFailure: 'later' }, () => undefined);\n", [1]),
        ("test(\n  'a',\n  {\n    fails: true,\n  },\n", [4]),
        ("@pytest.mark.xfail(strict=True)\ndef test_a() -> None:\n", [1]),
        ("test('a save that fails: told', () => undefined);\n", []),
    ],
)
def test_a_test_expected_to_fail_stands_under_its_mark(text: str, expected: list[int]) -> None:
    assert known_issues.unmarked(text) == expected


def test_a_file_of_tests_reports_one_expected_to_fail_with_no_mark(tmp_path: Path) -> None:
    for name in ("a.test.ts", "test_a.py", "a.ts"):
        (tmp_path / name).write_text("test.fails('a', () => undefined);\n", encoding="utf-8")
    found = [
        known_issues.findings(tmp_path / name, tmp_path, make_cards()) for name in ("a.test.ts", "test_a.py", "a.ts")
    ]
    assert found == [[f"a.test.ts:1: {BARE}"], [f"test_a.py:1: {BARE}"], []]


def one_finding(path: Path, _root: Path, _cards: card_refs.Cards | None) -> list[str]:
    """A finding on every file."""
    return [f"{path.name}:1: bad"]


def test_the_check_fails_with_the_reason_the_cards_cannot_be_read(capsys: pytest.CaptureFixture[str]) -> None:
    assert known_issues.check(Unparsed("no cards")) == 1
    assert capsys.readouterr() == ("", "no cards\n")


def test_the_whole_tree_has_a_card_on_every_mark(capsys: pytest.CaptureFixture[str]) -> None:
    assert known_issues.check(None) == 0
    unjudged, summary = capsys.readouterr().out.splitlines()
    assert unjudged == card_refs.UNJUDGED
    assert summary.endswith(" files, 0 known-issue marks without an open card")


def test_a_finding_fails_the_scan(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(repo, "repository_files", lambda: [repo.ROOT / "scripts/checks/shell_quotes.py"] * 60)
    monkeypatch.setattr(known_issues, "findings", one_finding)
    assert known_issues.check(make_cards()) == 1
    assert capsys.readouterr().out == "60 files, 60 known-issue marks without an open card\n"
