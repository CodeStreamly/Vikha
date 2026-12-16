# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What every test of the checks starts from, whatever session runs them."""

from __future__ import annotations

import os
import tempfile

import pytest


def pytest_configure() -> None:
    """Give this run a temporary root of its own (`PYTEST_DEBUG_TEMPROOT`, read when the first folder is made).

    pytest's numbered folders are shared and pruned to the last three runs at each start, so two runs at once (the
    gate and an agent's run) delete each other's `tmp_path`; pytest's docs: a unique base folder per concurrent run.
    """
    os.environ["PYTEST_DEBUG_TEMPROOT"] = tempfile.mkdtemp(prefix="vikha-checks-")


@pytest.fixture(autouse=True)
def no_shared_task_list(monkeypatch: pytest.MonkeyPatch) -> None:
    """A run from a Claude Code session inherits its `CLAUDE_CODE_TASK_LIST_ID`: the live shared list is no case."""
    monkeypatch.delenv("CLAUDE_CODE_TASK_LIST_ID", raising=False)
