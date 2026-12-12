"""The config guard in a worktree: only the main copy's approvals count, never a worktree's own file."""

from __future__ import annotations

from pathlib import Path

import config_guard as guard
from hookcalls import edit, reason_of
from test_config_guard import FROM_BB, approve


def test_a_worktrees_own_approvals_do_not_count(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    worktree = root / ".claude" / "worktrees" / "task"
    first = FROM_BB[0]
    (worktree / first.file).parent.mkdir(parents=True, exist_ok=True)
    (worktree / first.file).write_text(first.before, encoding="utf-8")
    change = edit(str(worktree / first.file), first.before, first.after)
    entry = '{"file": "eslint.config.mjs", "change": "%s", "reason": "replaced", "date": "2026-12-12"}'
    approve(root, "")
    approve(worktree, entry % "a rule severity lowered ('error' entries 1 -> 0)")  # a file the branch could carry
    assert "Stop and ask him" in reason_of(guard.decide(change, root))
