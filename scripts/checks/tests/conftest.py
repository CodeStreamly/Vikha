# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What every test of the checks starts from, whatever session runs them."""

from __future__ import annotations

import os
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest
from gitrepo import own_git_first
from nights import Evening, machine_in
from turn_queue import Queue, kept

RUNS_AND_WAITS = ((1, "runs"), (2, "waits"))


def pytest_configure() -> None:
    """Put git's own folder first on PATH, which the run's workers get with the rest of its environment, and give this
    run a temporary root of its own (`PYTEST_DEBUG_TEMPROOT`, read when the first folder is made).

    pytest's numbered folders are shared and pruned to the last three runs at each start, so two runs at once (the
    gate and an agent's run) delete each other's `tmp_path`; pytest's docs: a unique base folder per concurrent run.
    """
    os.environ["PATH"] = own_git_first(os.environ["PATH"])
    os.environ["PYTEST_DEBUG_TEMPROOT"] = tempfile.mkdtemp(prefix="vikha-checks-")


@pytest.fixture(name="machine")
def machine_of_an_evening(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> Evening:
    """The main copy, an agent's worktree and their origin, for the tests of what the night branches hold."""
    made = machine_in(tmp_path, monkeypatch)
    return Evening(made.root, made.place, made.origin, capsys)


@pytest.fixture(name="queue")
def empty_queue(tmp_path: Path) -> Iterator[Queue]:
    """An empty queue of heavy runs; at the end the holder is let go and what still runs is stopped."""
    made = Queue(tmp_path)
    yield made
    made.end()


@pytest.fixture(name="awaited")
def a_long_run_that_waits(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """The queue of a mutation run that has the turn, with another long run that waits for it."""
    monkeypatch.setenv("HEAVY_TURN", str(tmp_path / "heavy.turn"))
    tickets = tmp_path / "heavy.turn.d"
    files = [kept(tickets / f"00000{at}", f"app: a run, {state} since 10:00".encode()) for at, state in RUNS_AND_WAITS]
    yield
    for file in files:
        os.close(file)


@pytest.fixture(autouse=True)
def no_shared_task_list(monkeypatch: pytest.MonkeyPatch) -> None:
    """A run from a Claude Code session inherits its `CLAUDE_CODE_TASK_LIST_ID`: the live shared list is no case."""
    monkeypatch.delenv("CLAUDE_CODE_TASK_LIST_ID", raising=False)
