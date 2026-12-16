# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit gate across a repository's copies: a call is judged in the copy it runs in, and a push may send a
tree a green run checked in another copy of the same repository."""

from __future__ import annotations

from pathlib import Path

import commit_gate as gate
from gitrepo import new_repo, run_git
from test_commit_gate import payload


def main_and_worktree(tmp_path: Path) -> tuple[Path, Path]:
    """A repository and one worktree of it, on the branch `side`."""
    main = new_repo(tmp_path / "main")
    run_git(main, "worktree", "add", "-q", "-b", "side", str(tmp_path / "wt"))
    return main, (tmp_path / "wt").resolve()


def test_a_commit_written_after_a_heredoc_in_a_green_worktree_passes(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    (worktree / "a.txt").write_text("two\n")
    assert gate.record(worktree) == 0  # the main copy has no green run: only the worktree's counts for its commit
    line = f"cd {worktree} && cat > {tmp_path}/msg.txt <<'EOF'\nfix: x\nEOF\ngit commit -aF {tmp_path}/msg.txt"
    assert gate.hook(payload(line, worktree), main) is None
    assert gate.hook(payload(f"cd {worktree} && git commit -aF {tmp_path}/msg.txt", worktree), main) is None


def test_a_commit_in_a_worktree_is_judged_by_that_worktree(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    gate.record(main)
    reason = gate.hook(payload("git commit -am x", worktree), main)  # the worktree itself never ran green
    assert reason == (
        "commit gate (commit): no full green run of `bash scripts/quality.sh` is recorded; run it (every stage, "
        "no filter) first."
    )
    gate.record(worktree)
    (worktree / "a.txt").write_text("changed after the run\n")
    reason = gate.hook(payload("git commit -am x", worktree), main)
    assert reason is not None
    assert reason.startswith("commit gate (commit): the files changed since")


def test_a_call_after_a_cd_in_a_subshell_is_judged_in_both_copies(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    gate.record(worktree)
    assert gate.hook(payload(f"(cd {worktree}); git commit -am x", main), main) is not None  # main never ran green
    gate.record(main)
    assert gate.hook(payload(f"(cd {worktree}); git commit -am x", main), main) is None


def test_only_the_main_copy_pushes_a_tree_a_worktree_checked_after_a_fast_forward(tmp_path: Path) -> None:
    main, worktree = main_and_worktree(tmp_path)
    (worktree / "a.txt").write_text("two\n")
    gate.record(worktree)
    run_git(worktree, "commit", "-qam", "two")
    assert gate.hook(payload("git push origin main", worktree), main) == ONLY_MAIN  # green, yet a worktree
    assert gate.hook(payload(f"cd {worktree} && git push origin main", main), main) == ONLY_MAIN
    assert gate.hook(payload("git push origin main", main), main) is not None  # main's HEAD is still the old tree
    run_git(main, "merge", "-q", "--ff-only", "side")
    assert gate.hook(payload("git push origin main", main), main) is None
    shared = Path(run_git(main, "rev-parse", "--path-format=absolute", "--git-common-dir")) / "quality-green"
    assert shared.read_text().split() == [gate.head_tree(main)]


def test_the_shared_record_keeps_the_newest_trees_once(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    first = gate.worktree_tree(repo)
    gate.record(repo)
    (repo / "a.txt").write_text("two\n")
    gate.record(repo)
    gate.record(repo)
    second = gate.worktree_tree(repo)
    assert gate.shared_trees(repo)[1] == [second, first]


ONLY_MAIN = "commit gate (push): a push runs only from the main copy, never from a worktree or another clone."


def test_a_clone_outside_the_repository_never_pushes(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    gate.record(main)
    run_git(tmp_path, "clone", "-q", str(main), "clone")
    assert gate.hook(payload("git push origin main", tmp_path / "clone"), main) == ONLY_MAIN
    assert gate.hook(payload("git push origin main", (tmp_path / "clone").resolve()), main) == ONLY_MAIN
    assert gate.hook(payload("git push origin main", tmp_path), main) == ONLY_MAIN  # no repository at all
    assert gate.hook(payload("git push origin main", main), main) is None


def test_another_repository_and_its_worktree_are_not_this_gates(tmp_path: Path) -> None:
    main = new_repo(tmp_path / "main")
    other, other_worktree = main_and_worktree(tmp_path / "other")
    assert gate.hook(payload("git commit -m x", other), main) is None
    assert gate.hook(payload("git commit -m x", other_worktree), main) is None
