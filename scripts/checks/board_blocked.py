# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Keep the board's Blocked column true: a task is Blocked exactly while an issue it needs (its `blocked by` links) is
not done, so Todo holds only what can be taken now.

Each pull moves a waiting card from Todo to Blocked and back once every issue it needs is done
(`.claude/rules/workflow.md` → Tasks). A task In Progress or Paused is left where a person put it.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace

from parsing import Unparsed
from tasks_board import Task

Move = Callable[[int, str], Unparsed | None]  # set issue n's card to a Status; None when it is set, else why not
TARGETS = {"Backlog": ("Blocked", "Blocked"), "Blocked": ("Todo", "Backlog")}  # folder: (the Status it goes to, folder)


def regroup(tasks: list[Task], move: Move) -> list[Task] | Unparsed:
    """The tasks with each waiting card moved where its blockers put it; why not when the board refused a move."""
    done = {task.number for task in tasks if task.folder == "Done"}
    regrouped: list[Task] = []
    for task in tasks:
        status, folder = TARGETS.get(task.folder, ("", task.folder))
        waits = any(number not in done for number in task.needs)
        if not status or waits != (task.folder == "Backlog"):
            regrouped.append(task)
            continue
        refused = move(task.number, status)
        if refused is not None:
            return Unparsed(f"#{task.number} is not {status}: {refused.reason}")
        regrouped.append(replace(task, folder=folder))
    return regrouped
