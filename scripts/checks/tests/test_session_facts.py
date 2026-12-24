# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every session starts with the repository's state read now, not what a summary remembers of it (#345)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
import session_facts
from gitrepo import new_repo, run_git, write_file
from parsing import Json
from programs import another_repository, held_inside, main_and_worktree
from transcripts import added_context

NOW = datetime(2026, 12, 20, 9, 30, 5, tzinfo=UTC)


def facts_at_start(project: str, source: str, cwd: str = "") -> str:
    """The context the hook adds for a SessionStart event, "" when it adds none."""
    start: Json = {"hook_event_name": "SessionStart", "source": source, "cwd": cwd}
    return added_context(session_facts.main(json.dumps(start), project, NOW))


def ahead_of_origin(repo: Path) -> tuple[str, str]:
    """`origin/main` at the first commit and one commit after it; the short hashes of both."""
    run_git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    (repo / "c.txt").write_text("three\n")
    run_git(repo, "add", "c.txt")
    run_git(repo, "commit", "-q", "-m", "second: one more")
    return run_git(repo, "log", "-1", "--format=%h", "HEAD~1"), run_git(repo, "log", "-1", "--format=%h")


@pytest.mark.parametrize("source", ["startup", "resume", "clear", "compact"])
def test_ac3_every_session_start_gets_the_branch_head_changes_and_commits_ahead(tmp_path: Path, source: str) -> None:
    repo = new_repo(tmp_path / "repo")
    _, second = ahead_of_origin(repo)
    (repo / "a.txt").write_text("two\n")
    (repo / "b.txt").write_text("new\n")
    assert facts_at_start(str(repo), source) == (
        f"Facts of the repository, read at 2026-12-20 09:30 UTC as this session started ({source}):\n"
        f"- Branch main, HEAD {second} second: one more.\n"
        "- Changed and not committed (2):\n   M a.txt\n  ?? b.txt\n"
        f"- Commits not on origin/main as of the last fetch (1):\n  {second} second: one more"
    )


def test_ac3_a_clean_tree_level_with_origin_says_so(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    first = run_git(repo, "log", "-1", "--format=%h")
    run_git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    assert facts_at_start("", "startup", str(repo)) == (
        "Facts of the repository, read at 2026-12-20 09:30 UTC as this session started (startup):\n"
        f"- Branch main, HEAD {first} first.\n"
        "- Nothing changed and not committed.\n"
        "- No commits beyond origin/main as of the last fetch."
    )


def test_ac3_the_lists_are_capped_and_a_detached_head_without_origin_is_named(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    first = run_git(repo, "log", "-1", "--format=%h")
    run_git(repo, "checkout", "-q", "--detach")
    for number in range(23):
        (repo / f"f{number:02}.txt").write_text("x\n")
    text = facts_at_start(str(repo), "resume")
    assert text.splitlines()[1:4] == [
        f"- Detached HEAD {first} first.",
        "- Changed and not committed (23):",
        "  ?? f00.txt",
    ]
    assert text.splitlines()[-2:] == ["  ?? f19.txt", "  ... and 3 more"]


def test_ac4_outside_a_repository_or_on_a_broken_event_nothing_is_added(tmp_path: Path) -> None:
    assert facts_at_start(str(tmp_path), "startup") == ""
    assert facts_at_start("", "startup") == ""
    assert session_facts.main("not json", str(tmp_path), NOW) == ""
    assert session_facts.main("[]", str(tmp_path), NOW) == ""


def test_ac4_an_event_that_is_not_a_session_start_adds_nothing(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    tool_call: Json = {"hook_event_name": "PreToolUse", "tool_name": "Read", "cwd": str(repo)}
    assert session_facts.main(json.dumps(tool_call), str(repo), NOW) == ""


def test_ac4_git_that_cannot_run_answers_with_its_reason(tmp_path: Path) -> None:
    answered, said = session_facts.git(tmp_path / "gone", "status")
    assert answered is False
    assert said.startswith("git did not run: ")


def test_the_changes_are_read_without_looking_into_another_repository_the_copy_holds(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    ran = held_inside(repo, tmp_path)
    assert (session_facts.changes(repo), ran.exists()) == ("?? .gitmodules", False)


def test_a_worktree_whose_git_file_names_another_git_folder_has_no_facts(tmp_path: Path) -> None:
    _, worktree = main_and_worktree(tmp_path)
    other, ran = another_repository(tmp_path)
    write_file(worktree, ".git", f"gitdir: {other}/.git\n")
    assert (session_facts.changes(worktree), ran.exists()) == ("", False)
    said = "git did not run: git made no copy of a repository there"
    assert session_facts.git(worktree, "status") == (False, said)
