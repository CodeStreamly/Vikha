# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A commit names its card: by the shape alone where the cards are not known, by the file of the cards where they are."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import card_refs
import commit_message as cm
import pytest
from card_fakes import make_cards
from gitrepo import new_repo, run_git, write_file
from parsing import Json
from repo import ROOT

FILE_TEXT = (
    '{"asOf": "2026-12-31T13:40:00+00:00", "cards": '
    '[{"key": "VH-24", "status": "To Do", "isOpen": true, "labels": ["GitHub #240"]}]}'
)
FINISHED = f"is finished: name the open card this is part of, or bring that one back and {card_refs.RUN}"


@pytest.mark.parametrize(
    "message",
    [
        "feat(VH-52): the tasks come from Vikha\n\nRefs VH-52",
        "fix(VH-52): payments keep their date\n\nCloses VH-52",
        "perf: a faster chart\n\nFixes VH-12",
        "feat(#52): from an outside person\n\nRefs #52",
        "feat(VH-8)!: sign-in\n\nRefs VH-8\n\nBREAKING CHANGE: set the client id.",
    ],
)
def test_without_the_cards_both_kinds_of_reference_pass_on_their_shape(message: str) -> None:
    assert cm.verdict(message, None) is None


@pytest.mark.parametrize("scope", ["VH-", "VH-5x", "vh_52", "VH52"])
def test_a_scope_that_is_no_whole_key_is_refused(scope: str) -> None:
    expected = f"the scope `{scope}` is neither a task's card (VH-52) nor one lowercase word"
    assert cm.problems(f"chore({scope}): x") == [expected]


@pytest.mark.parametrize(
    "message",
    [
        "fix(VH-52): payments keep their date",
        "fix(VH-52)!: payments keep their date\n\nThe body only.",
        "feat(VH-52): sign-in\n\nRefs VH-",
        "feat(VH-52): sign-in\n\nRefs VH-52 and more",
    ],
)
def test_a_commit_of_a_card_without_its_footer_is_told_what_to_add(message: str) -> None:
    reason = cm.verdict(message, None) or ""
    assert "add a footer line `Refs VH-<n>` (the work goes on) or `Closes VH-<n>`" in reason
    assert "for an issue on GitHub whose card you cannot see, `Refs #<n>`" in reason  # an outside contributor's way


@pytest.mark.parametrize("marker", ["BREAKING CHANGE", "BREAKING-CHANGE"])
def test_a_card_named_after_the_upgrade_note_is_refused(marker: str) -> None:
    message = f"feat(VH-8)!: sign-in\n\n{marker}: set the client id.\n\nCloses VH-8"
    assert "`Closes VH-8` stands after `BREAKING CHANGE:`" in (cm.verdict(message, None) or "")


def test_an_issue_after_the_upgrade_note_is_a_footer_release_please_knows() -> None:
    assert cm.verdict("feat(#8)!: sign-in\n\nBREAKING CHANGE: set the client id.\nCloses #8", None) is None


@pytest.mark.parametrize(
    "message",
    [
        "feat(VH-24): sign-in\n\nRefs VH-24",
        "fix(VH-24): a date\n\nCloses VH-24\nCloses #999",
        "fix(#999): an outside report\n\nRefs VH-24",
        "fix(chart): a date",
        "docs(#999): an outside person's words\n\nCloses #999",
        "docs: the text may say #240 and VH-999 in a sentence\n\nSee #240.",
        "Merge branch 'worktree-24'",
    ],
)
def test_a_commit_that_names_a_card_there_is_passes(message: str) -> None:
    assert cm.verdict(message, None, make_cards()) is None


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("chore(VH-999): x", "VH-999 is not among the cards: " + card_refs.RUN),
        ("docs: x\n\nRefs VH-999", "VH-999 is not among the cards: " + card_refs.RUN),
        ("fix(VH-999): x\n\nRefs VH-999", "VH-999 is not among the cards: " + card_refs.RUN),
        ("chore(VH-12): x", f"VH-12 {FINISHED}"),
        ("fix: x\n\nRefs VH-24\nCloses VH-13", f"VH-13 {FINISHED}"),
        ("feat(#240): x\n\nRefs VH-24", "#240 is the card VH-24: write VH-24"),
        ("fix(VH-24): x\n\nCloses #240", "#240 is the card VH-24: write VH-24"),
        ("feat: x\n\nRefs #999", "#999 has no card: name the card itself (`Refs VH-<n>`)"),
        ("fix(#999): x\n\nCloses #999", "#999 has no card: name the card itself (`Refs VH-<n>`)"),
    ],
)
def test_a_commit_that_names_no_card_there_is_is_refused_once_with_the_way_out(message: str, expected: str) -> None:
    reason = cm.verdict(message, None, make_cards()) or ""
    assert reason.startswith(f"commit message: {expected}. Write ")


def test_the_cards_that_cannot_be_read_stop_only_a_commit_that_names_one() -> None:
    unread = card_refs.read("{")
    assert "Docs/Tasks/cards.json is not JSON" in (cm.verdict("chore(VH-24): x", None, unread) or "")
    assert cm.verdict("docs: a readme", None, unread) is None


def test_the_answer_ends_with_what_the_scope_is_and_where_the_rule_stands() -> None:
    assert (cm.told(["x"]) or "").endswith("the scope is the task's card). See .claude/rules/versioning/.")


def committed(root: Path, message: str) -> subprocess.CompletedProcess[str]:
    """A commit of everything in `root` through git's own hook, which runs this repository's check there."""
    hooks = root.parent / "hooks"
    script = f'#!/bin/sh\nexec "{ROOT}/.venv/bin/python" "{ROOT}/scripts/checks/commit_message.py" msg "$1"\n'
    write_file(hooks, "commit-msg", script).chmod(0o755)
    call = ["git", "-c", f"core.hooksPath={hooks}", "-c", "user.name=Test", "-c", "user.email=t@example.invalid"]
    return subprocess.run(
        [*call, "commit", "-q", "--allow-empty", "-m", message], cwd=root, capture_output=True, text=True, check=False
    )


def test_git_s_hook_judges_by_the_cards_of_the_copy_the_commit_is_made_in(tmp_path: Path) -> None:
    root = new_repo(tmp_path / "repo")
    assert committed(root, "chore(VH-999): no site, no judging").returncode == 0
    run_git(root, "config", "vikha.site", "https://vikha.example")
    assert f"no {card_refs.FILE}: {card_refs.RUN}" in committed(root, "chore(VH-24): x").stderr
    write_file(root, card_refs.FILE, FILE_TEXT)
    assert committed(root, "chore(VH-24): x").returncode == 0
    assert "VH-999 is not among the cards" in committed(root, "chore(VH-999): x").stderr


def test_the_agent_s_hook_judges_by_the_cards_of_its_repository(tmp_path: Path) -> None:
    root = new_repo(tmp_path / "repo").resolve()
    run_git(root, "config", "vikha.site", "https://vikha.example")
    write_file(root, card_refs.FILE, FILE_TEXT)
    call: Json = {"tool_name": "Bash", "tool_input": {"command": 'git commit -m "chore(VH-999): x"'}, "cwd": str(root)}
    assert "VH-999 is not among the cards" in (cm.hook(json.dumps(call), root) or "")


def test_a_range_and_a_title_are_judged_by_their_shape_alone(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = new_repo(tmp_path / "repo")
    run_git(root, "config", "vikha.site", "https://vikha.example")
    base = run_git(root, "rev-parse", "HEAD")
    run_git(root, "commit", "-q", "--allow-empty", "-m", "fix(#240): made before the move\n\nCloses #240")
    monkeypatch.chdir(root)
    assert [cm.main(["range", base, "HEAD"]), cm.main(["title", "fix(VH-999): a title"])] == [0, 0]
