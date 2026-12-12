"""Claude Code's config folders, the one the environment names first, and what a child run must not inherit."""

from __future__ import annotations

from pathlib import Path

import claude_config


def test_the_config_folder_named_by_the_environment_comes_first() -> None:
    home = Path.home() / ".claude"
    assert claude_config.config_dirs({"CLAUDE_CONFIG_DIR": "~/.claude-work"}) == (Path.home() / ".claude-work", home)
    assert claude_config.config_dirs({}) == (home,)
    assert claude_config.config_dirs({"CLAUDE_CONFIG_DIR": str(home)}) == (home,)


def test_a_child_run_drops_the_nesting_mark_and_the_shared_task_list() -> None:
    assert sorted(claude_config.CHILD_DROPS) == ["CLAUDECODE", "CLAUDE_CODE_TASK_LIST_ID"]
