# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""git's pre-push hook: a push sends only commits whose tree a full green run checked, however git was started; a
push to a night branch sends work no run checked, once `night_scan.py` finds nothing in it that may not be public."""

from __future__ import annotations

from pathlib import Path

import commit_gate
import push_gate
import pytest
from gitrepo import new_repo, run_git
from nights import TOKEN, ZERO, branch_of, make_machine

NIGHT = "refs/heads/night/2026-12-24/wip"
UNCHECKED = "its tree is no tree a full green run of `bash scripts/quality.sh` checked in any copy; run it first"


def line(repo: Path, ref: str = "refs/heads/main") -> str:
    """The line git hands pre-push for pushing `ref` to the same name on the remote."""
    return f"{ref} {run_git(repo, 'rev-parse', 'HEAD')} {ref} {ZERO}\n"


def test_a_push_of_a_tree_no_green_run_checked_is_refused(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert push_gate.refused(repo, line(repo)) == [f"refs/heads/main: {UNCHECKED}"]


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


def test_work_no_run_checked_may_go_to_a_night_branch(tmp_path: Path) -> None:
    root, _ = make_machine(tmp_path)
    sha = branch_of(root, "wip", {"notes.txt": "half done\n"})
    assert push_gate.refused(root, f"{sha} {sha} {NIGHT} {ZERO}\n") == []


def test_ac3_main_and_every_other_branch_still_need_a_green_run_whatever_the_local_ref_is_called(
    tmp_path: Path,
) -> None:
    root, _ = make_machine(tmp_path)
    sha = branch_of(root, "wip", {"notes.txt": "half done\n"})
    refs = [
        f"refs/heads/wip {sha} refs/heads/main {ZERO}",
        f"refs/heads/wip {sha} refs/heads/wip {ZERO}",
        f"{NIGHT} {sha} refs/heads/main {ZERO}",
        f"{NIGHT} {sha} refs/heads/night/wip {ZERO}",
        f":/x {sha} {NIGHT} {ZERO} {sha} refs/heads/main {ZERO}",
    ]
    assert push_gate.refused(root, "\n".join(refs)) == [
        f"refs/heads/wip: {UNCHECKED}",
        f"refs/heads/wip: {UNCHECKED}",
        f"{NIGHT}: {UNCHECKED}",
        f"{NIGHT}: {UNCHECKED}",
        f":/x {sha} {NIGHT} {ZERO}: {UNCHECKED}",
    ]


def test_ac2_a_push_that_would_rewrite_a_night_branch_is_refused(tmp_path: Path) -> None:
    root, _ = make_machine(tmp_path)
    before = branch_of(root, "before", {"notes.txt": "one\n"})
    after = branch_of(root, "after", {"notes.txt": "two\n"})
    assert push_gate.refused(root, f"{after} {after} {NIGHT} {before}\n") == [
        f"{NIGHT}: a night branch is only added to, never rewritten"
    ]


def test_a_refused_push_says_why_and_only_main_is_told_to_run_the_gate(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, _ = make_machine(tmp_path)
    sha = branch_of(root, "wip", {"notes.txt": f"{TOKEN}\n"})
    refs = f"wip {sha} {NIGHT} {ZERO}\nwip {sha} refs/heads/main {ZERO}\n"
    assert push_gate.main(root, refs) == 1
    assert capsys.readouterr().err.splitlines() == [
        f"pre-push: {NIGHT}: {sha[:9]} notes.txt: GitHub token (1x)",
        f"pre-push: wip: {UNCHECKED}",
    ]
