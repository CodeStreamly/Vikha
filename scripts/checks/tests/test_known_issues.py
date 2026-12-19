# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every known-issue mark names its open issue: a mark with none, a closed one, one the board lacks or a hole is found."""

from __future__ import annotations

import subprocess
from pathlib import Path

import known_issues
import pytest
import repo

TSDOC = "/**\n * Adds.\n *\n * @knownIssue scope - the window offers an overhead the server does not keep\n * yet{tail}\n */\n"
PYTHON = '"""A check.\n\n@knownIssue A function the project defines reads as a read{tail}\n"""\n'
COMMENT = "x = 1\n# @knownIssue: an escaped backquote is judged too{tail}\n# and refused\ny = 2\n"
CLOSED_ISSUE = "#11 is closed: fix the code and drop the mark, or name the open issue"
HOLE = "security: a hole is told only in its private advisory, never in the code (agents/defects.md)"


def copy_with(root: Path, tasks: dict[str, list[int]]) -> Path:
    """A task copy under `root`: one file per issue in its status's folder."""
    for status, numbers in tasks.items():
        folder = root / "Docs/Tasks" / status
        folder.mkdir(parents=True, exist_ok=True)
        for number in numbers:
            (folder / f"{number} A task.md").write_text("---\n---\n", encoding="utf-8")
    return root / "Docs/Tasks"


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


def test_the_task_copy_gives_each_issue_its_folder(tmp_path: Path) -> None:
    copy = copy_with(tmp_path, {"Backlog": [24], "In Progress": [303], "Done": [11]})
    assert known_issues.copy_states(copy) == {24: "Backlog", 303: "In Progress", 11: "Done"}


def test_no_task_copy_gives_nothing(tmp_path: Path) -> None:
    assert known_issues.copy_states(tmp_path / "Docs/Tasks") is None


@pytest.mark.parametrize(
    ("mark", "expected"),
    [
        ("scope - kept for later (#24)", None),
        ("design - built by #269 once drawn", None),
        ("scope - kept for later", "names no issue: write the open issue it waits on, (#n)"),
        ("scope - kept for later (#11)", CLOSED_ISSUE),
        ("scope - kept for later (#999)", "#999 is not on the board: name an open issue"),
        ("scope - two (#24, #11)", CLOSED_ISSUE),
        ("security - a grant reads the whole workspace (#24)", HOLE),
        (": Security - told anyway (#24)", HOLE),
        ("securityless - a word that only starts so (#24)", None),
    ],
)
def test_a_mark_needs_an_open_issue_and_no_hole(mark: str, expected: str | None) -> None:
    states = {24: "Backlog", 269: "Blocked", 11: "Done"}
    assert known_issues.problem(mark, states) == expected


def test_a_file_reports_each_mark_without_an_open_issue_by_line(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text(TSDOC.format(tail="") + TSDOC.format(tail=" (#24)"), encoding="utf-8")
    found = known_issues.findings(tmp_path / "a.ts", tmp_path, {24: "Backlog"})
    assert found == ["a.ts:4: @knownIssue names no issue: write the open issue it waits on, (#n)"]


def test_only_code_files_outside_the_design_drop_are_read(tmp_path: Path) -> None:
    drop = tmp_path / "apps/gantt/design-system"
    drop.mkdir(parents=True)
    (drop / "bundle.js").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (drop / "index.d.ts").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (tmp_path / "notes.md").write_text(TSDOC.format(tail=""), encoding="utf-8")
    (tmp_path / "b.py").write_bytes(b"\xff\xfe\x00")
    found = [known_issues.findings(tmp_path / name, tmp_path, {}) for name in ("notes.md", "b.py")]
    assert [*found, known_issues.findings(drop / "index.d.ts", tmp_path, {})] == [[], [], []]


def test_without_the_copy_github_gives_the_states(monkeypatch: pytest.MonkeyPatch) -> None:
    answer = '[{"number": 24, "state": "OPEN"}, {"number": 11, "state": "CLOSED"}, "noise", {"number": "7"}]'

    def gh(command: list[str], **_: object) -> subprocess.CompletedProcess[str]:
        assert command[:3] == ["gh", "issue", "list"]
        return subprocess.CompletedProcess(command, 0, stdout=answer, stderr="")

    monkeypatch.setattr(subprocess, "run", gh)
    assert known_issues.github_states() == {24: "open", 11: "Done"}


@pytest.mark.parametrize(("code", "stdout"), [(1, ""), (0, '{"not": "a list"}')])
def test_github_failing_gives_nothing(monkeypatch: pytest.MonkeyPatch, code: int, stdout: str) -> None:
    def gh(command: list[str], **_: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(command, code, stdout=stdout, stderr="no token")

    monkeypatch.setattr(subprocess, "run", gh)
    assert known_issues.github_states() is None


def no_copy(_: Path) -> dict[int, str] | None:
    """A task copy that is absent."""
    return None


def empty_copy(_: Path) -> dict[int, str] | None:
    """A task copy that holds no issue."""
    return {}


def no_github() -> dict[int, str] | None:
    """GitHub that cannot be asked."""
    return None


def one_finding(path: Path, _root: Path, _states: dict[int, str]) -> list[str]:
    """A finding on every file."""
    return [f"{path.name}:1: bad"]


def test_the_check_fails_when_no_states_can_be_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(known_issues, "copy_states", no_copy)
    monkeypatch.setattr(known_issues, "github_states", no_github)
    assert known_issues.check() == 1


def test_the_whole_tree_has_every_mark_on_an_open_issue(capsys: pytest.CaptureFixture[str]) -> None:
    assert known_issues.check() == 0
    assert "known-issue marks without an open issue" in capsys.readouterr().out


def test_a_finding_fails_the_scan(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(known_issues, "copy_states", empty_copy)
    monkeypatch.setattr(repo, "repository_files", lambda: [repo.ROOT / "scripts/checks/shell_quotes.py"] * 60)
    monkeypatch.setattr(known_issues, "findings", one_finding)
    assert known_issues.check() == 1
