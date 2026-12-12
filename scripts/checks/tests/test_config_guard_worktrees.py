"""The config guard in a worktree: a change there counts the approvals of that worktree, not the main copy's."""

from __future__ import annotations

from pathlib import Path

import config_guard as guard
from hookcalls import edit, reason_of
from test_config_guard import FROM_BB, approve, changed


def test_a_change_in_a_worktree_counts_the_approvals_of_that_worktree(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    worktree = root / ".claude" / "worktrees" / "task"
    first = FROM_BB[0]
    (worktree / first.file).parent.mkdir(parents=True, exist_ok=True)
    (worktree / first.file).write_text(first.before, encoding="utf-8")
    change = edit(str(worktree / first.file), first.before, first.after)
    assert "Stop and ask him" in reason_of(guard.decide(change, root))  # approved nowhere yet
    entry = '{"file": "eslint.config.mjs", "change": "%s", "reason": "replaced", "date": "2026-12-12"}'
    approve(worktree, entry % "a rule severity lowered ('error' entries 1 -> 0)")  # merged with the worktree
    assert guard.decide(change, root) is None
    assert "Stop and ask him" in reason_of(changed(root, first))  # the main copy's own file has no such entry
