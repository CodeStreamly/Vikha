"""What every test of the checks starts from, whatever session runs them."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def no_shared_task_list(monkeypatch: pytest.MonkeyPatch) -> None:
    """A run from a Claude Code session inherits its `CLAUDE_CODE_TASK_LIST_ID`: the live shared list is no case."""
    monkeypatch.delenv("CLAUDE_CODE_TASK_LIST_ID", raising=False)
