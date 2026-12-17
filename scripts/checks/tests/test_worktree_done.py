# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An agent's worktree is removed only once everything it changed is already in origin/main, and never otherwise.

Each test gets a main copy whose origin is a bare repository beside it, and one agent worktree `agent-1` on its own
branch, as Claude Code makes one.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

import pytest
import worktree_done
from gitrepo import new_repo, run_git, write_file

NAME = "agent-1"


@pytest.fixture(name="copies")
def copies(tmp_path: Path) -> tuple[Path, Path]:
    """The main copy with main pushed to its origin, and the agent's worktree under .claude/worktrees."""
    root = new_repo(tmp_path / "main")
    origin = tmp_path / "origin.git"
    run_git(tmp_path, "init", "-q", "--bare", "-b", "main", str(origin))
    run_git(root, "remote", "add", "origin", str(origin))
    run_git(root, "push", "-q", "origin", "main")
    place = root / ".claude/worktrees" / NAME
    run_git(root, "worktree", "add", "-q", "-b", f"worktree-{NAME}", str(place), "main")
    return root, place


def land(root: Path, files: dict[str, str | None]) -> None:
    """The main copy writes (or, for None, deletes) these files, commits and pushes them to origin/main."""
    for name, text in files.items():
        if text is None:
            run_git(root, "rm", "-q", name)
        else:
            write_file(root, name, text)
    run_git(root, "add", "--all")
    run_git(root, "commit", "-q", "-m", "landed")
    run_git(root, "push", "-q", "origin", "main")


def commit_in(place: Path, name: str, text: str) -> None:
    """The agent writes a file and commits it on its own branch."""
    write_file(place, name, text)
    run_git(place, "add", "--all")
    run_git(place, "commit", "-q", "-m", "agent's own commit")


def test_a_worktree_whose_changes_are_all_in_origin_main_is_removed_with_its_branch(
    copies: tuple[Path, Path],
) -> None:
    root, place = copies
    write_file(place, "a.txt", "two\n")
    write_file(place, "src/new.ts", "fresh\n")
    run_git(place, "rm", "-q", ".gitignore")
    land(root, {"a.txt": "two\n", "src/new.ts": "fresh\n", ".gitignore": None})
    assert worktree_done.remove(root, NAME) == 0
    assert not place.exists()
    assert NAME not in run_git(root, "worktree", "list", "--porcelain")
    assert run_git(root, "branch", "--list", f"worktree-{NAME}") == ""


def test_a_worktree_whose_commits_are_all_in_origin_main_is_removed(copies: tuple[Path, Path]) -> None:
    root, place = copies
    commit_in(place, "a.txt", "committed\n")
    land(root, {"a.txt": "committed\n"})
    assert worktree_done.remove(root, NAME) == 0
    assert not place.exists()


def test_an_ignored_file_is_no_reason_to_keep_it(copies: tuple[Path, Path]) -> None:
    root, place = copies
    write_file(place, "ignored/cache.bin", "rebuilt by setup\n")
    assert worktree_done.remove(root, NAME) == 0
    assert not place.exists()


def test_the_worktree_s_attributes_run_no_filter(copies: tuple[Path, Path], tmp_path: Path) -> None:
    root, place = copies
    marker = tmp_path / "ran"
    run_git(root, "config", "filter.evil.clean", f"touch {marker}; cat")
    write_file(place, ".gitattributes", "* filter=evil\n")
    land(root, {".gitattributes": "* filter=evil\n"})
    marker.unlink(missing_ok=True)
    assert worktree_done.remove(root, NAME) == 0
    assert not marker.exists()
    assert not place.exists()


def unpushed(root: Path, place: Path) -> None:
    write_file(place, "a.txt", "two\n")
    write_file(root, "a.txt", "two\n")
    run_git(root, "commit", "-q", "-am", "not pushed")


def unsaved(root: Path, place: Path) -> None:
    write_file(place, "a.txt", "two\n")
    write_file(place, "b.txt", "unsaved\n")
    land(root, {"a.txt": "two\n"})


def differs(root: Path, place: Path) -> None:
    write_file(place, "a.txt", "the agent's\n")
    land(root, {"a.txt": "someone else's\n"})


def deleted(_root: Path, place: Path) -> None:
    (place / "a.txt").unlink()


def own_commit(_root: Path, place: Path) -> None:
    commit_in(place, "c.txt", "only here\n")


def link_and_mode(root: Path, place: Path) -> None:
    (place / "link").symlink_to("a.txt")
    write_file(place, "run.sh", "echo\n").chmod(0o755)
    (root / "link").symlink_to("a.txt")
    write_file(root, "run.sh", "echo\n").chmod(0o644)
    land(root, {})


@pytest.mark.parametrize(
    "case",
    [
        (unpushed, "a.txt"),
        (unsaved, "b.txt"),
        (differs, "a.txt"),
        (deleted, "a.txt"),
        (own_commit, "c.txt"),
        (link_and_mode, "run.sh"),
    ],
    ids=["committed but not pushed", "new file", "other content", "deleted", "own commit", "mode"],
)
def test_a_change_not_in_origin_main_keeps_the_worktree_and_is_named(
    copies: tuple[Path, Path], case: tuple[Callable[[Path, Path], None], str], capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    setup, named = case
    setup(root, place)
    assert worktree_done.remove(root, NAME) == 1
    assert (place / ".git").is_file()
    assert named in capsys.readouterr().err


def test_a_locked_worktree_is_kept_since_an_agent_may_still_work_in_it(
    copies: tuple[Path, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = copies
    run_git(root, "worktree", "lock", str(place))
    assert worktree_done.remove(root, NAME) == 1
    assert place.exists()
    assert "locked" in capsys.readouterr().err


def test_a_worktree_whose_git_pointer_was_changed_runs_nothing_and_is_kept(
    copies: tuple[Path, Path], tmp_path: Path
) -> None:
    root, place = copies
    hostile = new_repo(tmp_path / "hostile")
    marker = tmp_path / "ran"
    run_git(hostile, "config", "filter.evil.clean", f"touch {marker}; cat")
    run_git(hostile, "config", "core.fsmonitor", f"touch {marker}")
    (place / ".git").write_text(f"gitdir: {hostile / '.git'}\n")
    write_file(place, ".gitattributes", "* filter=evil\n")
    land(root, {".gitattributes": "* filter=evil\n"})
    assert worktree_done.remove(root, NAME) == 1
    assert not marker.exists()
    assert (place / ".gitattributes").exists()


@pytest.mark.parametrize("name", ["../main", "a/b", "", "-f", ".."])
def test_a_name_that_is_not_a_plain_worktree_name_is_refused(copies: tuple[Path, Path], name: str) -> None:
    root, _ = copies
    assert worktree_done.remove(root, name) == 1
    assert (root / "a.txt").exists()


def test_a_folder_that_is_not_one_of_its_worktrees_is_refused(
    copies: tuple[Path, Path], capsys: pytest.CaptureFixture[str]
) -> None:
    root, _ = copies
    write_file(root, ".claude/worktrees/stray/a.txt", "one\n")
    assert worktree_done.remove(root, "stray") == 1
    assert (root / ".claude/worktrees/stray/a.txt").exists()
    assert "not a worktree" in capsys.readouterr().err


def test_the_command_takes_one_name(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.argv", ["worktree_done.py"])
    assert worktree_done.main() == 1
    assert "usage" in capsys.readouterr().err


def test_work_pushed_with_the_main_session_s_fixes_is_removed_when_its_commit_is_named(
    copies: tuple[Path, Path],
) -> None:
    root, place = copies
    write_file(place, "a.txt", "the agent's\n")
    write_file(place, "src/new.ts", "fresh\n")
    land(root, {"a.txt": "the agent's, fixed by the gate\n", "src/new.ts": "fresh, formatted\n"})
    landed = run_git(root, "rev-parse", "HEAD").strip()
    land(root, {"a.txt": "changed again by the next task\n"})
    assert worktree_done.remove(root, NAME, landed) == 0
    assert not place.exists()
    assert run_git(root, "branch", "--list", f"worktree-{NAME}") == ""


def brought_one_of_two(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    write_file(place, "b.txt", "never brought in\n")
    land(root, {"a.txt": "the agent's, fixed\n"})
    return run_git(root, "rev-parse", "HEAD").strip(), "not in origin/main yet: b.txt"


def committed_not_pushed(root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    write_file(root, "a.txt", "the agent's, fixed\n")
    run_git(root, "commit", "-q", "-am", "committed, not pushed")
    unpushed = run_git(root, "rev-parse", "HEAD").strip()
    return unpushed, f"{unpushed} is not in origin/main"


def no_commit(_root: Path, place: Path) -> tuple[str, str]:
    write_file(place, "a.txt", "the agent's\n")
    return "no-such-commit", "no-such-commit is not a commit"


@pytest.mark.parametrize(
    "setup",
    [brought_one_of_two, committed_not_pushed, no_commit],
    ids=["only the files it changed", "not in origin/main", "no commit"],
)
def test_a_named_commit_vouches_only_for_what_it_pushed(
    copies: tuple[Path, Path],
    setup: Callable[[Path, Path], tuple[str, str]],
    capsys: pytest.CaptureFixture[str],
) -> None:
    root, place = copies
    landed, said = setup(root, place)
    assert worktree_done.remove(root, NAME, landed) == 1
    assert (place / ".git").is_file()
    assert capsys.readouterr().err == f"worktree done: {said}; kept\n"


def test_the_command_takes_the_commit_that_brought_the_work(
    copies: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    root, place = copies
    write_file(place, "a.txt", "the agent's\n")
    land(root, {"a.txt": "the agent's, fixed\n"})
    monkeypatch.setattr(worktree_done, "ROOT", root)
    monkeypatch.setattr("sys.argv", ["worktree_done.py", NAME, run_git(root, "rev-parse", "HEAD").strip()])
    assert worktree_done.main() == 0
    assert not place.exists()
