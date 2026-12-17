# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A breaking commit brings its upgrade file (deploy/upgrades/<version>.json, #217): the steps a copy must take."""

from __future__ import annotations

from pathlib import Path

import breaking
import commit_message as cm
import pytest
from gitrepo import new_repo, run_git
from test_commit_message import a_new_setting, created_diff, diff_of, payload

BREAKING = "feat(#217)!: settings move\n\nBREAKING CHANGE: set ACME_KEY first.\nRefs #217"
A_SETTING = diff_of("apps/gantt/.env.example", ["ACME_KEY="])
UPGRADE_FILE = created_diff("deploy/upgrades/0.10.0.json", ['{"version": "0.10.0"}'])
HINT = "add the steps a copy must take to its upgrade file deploy/upgrades/<the version it ships in>.json"


@pytest.mark.parametrize(
    ("diff", "expected"),
    [
        (UPGRADE_FILE, True),
        (diff_of("deploy/upgrades/0.10.0.json", ['    "id": "rename-acme",']), True),  # a second breaking commit
        (diff_of("deploy/upgrades/0.10.0.json", [], ['    "id": "rename-acme",']), False),  # only takes a step out
        (created_diff("deploy/upgrades/notes.md", ["# Notes"]), False),
        (created_diff("deploy/upgrades/old/0.10.0.json", ["{}"]), False),
        (created_diff("docs/deploy/upgrades/0.10.0.json", ["{}"]), False),
        ("", False),
    ],
)
def test_an_upgrade_file_counts_when_the_diff_adds_to_one(diff: str, expected: bool) -> None:
    assert breaking.adds_upgrade_file(diff) is expected


@pytest.mark.parametrize("message", [BREAKING, "feat(#217)!: settings move\n\nRefs #217"])
def test_a_breaking_commit_without_an_upgrade_file_is_refused(message: str) -> None:
    reason = cm.verdict(message, A_SETTING)
    assert reason is not None
    assert HINT in reason
    assert cm.verdict(message, A_SETTING + UPGRADE_FILE) is None


def test_a_commit_found_breaking_but_not_marked_is_told_both() -> None:
    reason = cm.verdict("feat(#217): settings move\n\nRefs #217", A_SETTING)
    assert reason is not None
    assert "`BREAKING CHANGE: <what someone who hosts Vikha must do>`" in reason
    assert HINT in reason


def test_a_commit_marked_breaking_with_nothing_found_in_the_diff_still_needs_its_file() -> None:
    reason = cm.verdict(BREAKING, diff_of("README.md", ["A line."]))
    assert reason is not None
    assert HINT in reason


def test_a_message_judged_without_a_diff_needs_no_upgrade_file() -> None:
    assert cm.verdict(BREAKING, None) is None  # a pull request's title, a commit that starts the history again
    assert cm.main(["title", "feat(#217)!: settings move"]) == 0


def test_the_hooks_find_the_upgrade_file_in_the_working_tree_and_the_staged_diff(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    a_new_setting(repo)
    stdin = payload("git commit -m 'feat(#217)!: settings move' -m 'BREAKING CHANGE: set SECOND.' -m 'Refs #217'", repo)
    assert cm.hook(stdin, repo) is not None
    (repo / "deploy/upgrades").mkdir(parents=True)
    (repo / "deploy/upgrades/0.10.0.json").write_text('{"version": "0.10.0"}\n')
    assert cm.hook(stdin, repo) is None
    run_git(repo, "add", ".env.example")
    message = tmp_path / "MSG"
    message.write_text(BREAKING)
    assert cm.commit_msg(message, repo) == 1
    run_git(repo, "add", "deploy/upgrades/0.10.0.json")
    assert cm.commit_msg(message, repo) == 0
