# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""git's pre-push hook: a push sends only commits whose tree a full green run checked, however git was started."""

from __future__ import annotations

from pathlib import Path

import commit_gate
import push_gate
from gitrepo import new_repo, run_git

ZERO = "0" * 40


def line(repo: Path, ref: str = "refs/heads/main") -> str:
    """The line git hands pre-push for pushing `ref` to the same name on the remote."""
    return f"{ref} {run_git(repo, 'rev-parse', 'HEAD')} {ref} {ZERO}\n"


def test_a_push_of_a_tree_no_green_run_checked_is_refused(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert push_gate.refused(repo, line(repo)) == [
        "refs/heads/main: its tree is no tree a full green run of `bash scripts/quality.sh` checked in any copy"
    ]


def test_a_push_of_the_green_tree_passes(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert commit_gate.record(repo) == 0
    assert push_gate.refused(repo, line(repo)) == []


def test_a_commit_made_after_the_green_run_is_refused(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert commit_gate.record(repo) == 0
    (repo / "a.txt").write_text("changed after the run\n")
    run_git(repo, "commit", "-qam", "unchecked")
    assert len(push_gate.refused(repo, line(repo))) == 1


def test_deleting_a_remote_branch_sends_no_tree_and_passes(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert push_gate.refused(repo, f"(delete) {ZERO} refs/heads/old {ZERO}\n") == []


def test_the_hook_reads_stdin_and_exits_one_when_refused(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert push_gate.main(repo, line(repo)) == 1
    commit_gate.record(repo)
    assert push_gate.main(repo, line(repo)) == 0
