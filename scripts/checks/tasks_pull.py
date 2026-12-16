# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Pull the task board into `Docs/Tasks/`: the one way the local copy of the tasks changes.

The tasks live on GitHub (`tasks_board.py`); this writes each one as `Docs/Tasks/<folder>/<number> <title>.md`, the
folder its status (Backlog, In Progress, Done), and removes from those folders every file the board no longer has.
An agent never writes there (`.claude/settings.json`: the sandbox and a deny rule); this script runs outside the
sandbox by its exact command. It downloads the whole board each time (a page per hundred issues): GraphQL answers
have no ETag, and GitHub's reference does not say that a project's `updatedAt` moves when a card does, so nothing
cheaper can tell that the board did not change. A file is written only when its text changed. A failed request
leaves the copy as it was and says why.

    .venv/bin/python scripts/checks/tasks_pull.py             pull the board
    .venv/bin/python scripts/checks/tasks_pull.py start <n>   move issue <n>'s card to In Progress, then pull
"""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import board_cards
import board_move
import tasks_board
from parsing import Unparsed
from repo import ROOT
from tasks_board import Runner, Task

TASKS = Path("Docs/Tasks")
FOLDERS = ("Backlog", "In Progress", "Done")


def file_name(task: Task) -> str:
    """`<number> <title>.md`, with no character a file name cannot hold."""
    title = task.title.replace("/", "-").replace(":", " -").strip() or "untitled"
    return f"{task.number} {title}.md"


def text(task: Task) -> str:
    """The task file: its fields as front matter, then the title and the issue's body. A task not started yet carries
    no body, only how to start it: what a task asks is read once its card is In Progress, so no work begins on a task
    the board still shows as waiting (the fields are enough to pick one: workflow.md → Tasks)."""
    fields = [
        f"number: {task.number}",
        f"milestone: {task.milestone}" if task.milestone else "milestone: none",
        "needs: [" + ", ".join(str(n) for n in task.needs) + "]",
        f"epic: {task.epic}" if task.epic is not None else "epic: none",
        "labels: [" + ", ".join(task.labels) + "]",
        f"created: {task.created}",
    ]
    if task.folder == "Backlog":
        body = f"\n\nIts text comes with `.venv/bin/python scripts/checks/tasks_pull.py start {task.number}`."
    else:
        body = f"\n\n{task.body}" if task.body else ""
    return "\n".join(["---", *fields, "---", "", f"# {task.title}"]) + body + "\n"


def write(root: Path, tasks: list[Task]) -> tuple[int, int]:
    """Write the tasks into their folders and remove what the board no longer has; the files written and removed."""
    wanted = {root / TASKS / task.folder / file_name(task): text(task) for task in tasks}
    removed = 0
    for name in FOLDERS:
        place = root / TASKS / name
        place.mkdir(parents=True, exist_ok=True)
        for old in place.glob("*.md"):
            if old not in wanted:
                old.unlink()
                removed += 1
    written = 0
    for path, content in wanted.items():
        if not same(path, content):
            replace(path, content)
            written += 1
    return written, removed


def same(path: Path, content: str) -> bool:
    """Does the file already hold this text, as a file of its own (no symbolic or hard link)?"""
    if path.is_symlink() or not path.is_file() or path.stat().st_nlink != 1:
        return False
    return path.read_text(encoding="utf-8") == content


def replace(path: Path, content: str) -> None:
    """Write a new file beside the old one and put it in its place: nothing is written through a link."""
    handle, fresh = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(handle, "w", encoding="utf-8") as file:
        file.write(content)
    Path(fresh).replace(path)


def linked(root: Path) -> Path | None:
    """A folder on the way to the copy that is a symbolic link, if any: this runs outside the sandbox, so a link put
    there from inside it would carry the writes and deletes somewhere else."""
    ways = [root / "Docs", root / TASKS, *(root / TASKS / name for name in FOLDERS)]
    return next((way for way in ways if way.is_symlink()), None)


def read(run: Runner | None) -> list[Task] | Unparsed:
    """The board's tasks, through `run` or, by default, `gh` on the board's own token."""
    runner = tasks_board.board_gh() if run is None else run
    if isinstance(runner, Unparsed):
        return runner
    found = tasks_board.nodes(runner)
    if isinstance(found, Unparsed):
        return found
    status = board_cards.statuses(runner)
    if isinstance(status, Unparsed):
        return status
    return tasks_board.tasks(found, status)


def pull(root: Path = ROOT, run: Runner | None = None) -> int:
    """Pull the board into the copy; 0 when the copy is the board's, 1 with the reason when it could not be read."""
    link = linked(root)
    tasks = read(run) if link is None else Unparsed(f"{link.relative_to(root)} is a symbolic link")
    if isinstance(tasks, Unparsed):
        print(f"tasks pull: {tasks.reason}; the copy is left as it was", file=sys.stderr)
        return 1
    written, removed = write(root, tasks)
    counts = ", ".join(f"{sum(t.folder == name for t in tasks)} {name}" for name in FOLDERS)
    print(f"tasks pull: {len(tasks)} tasks ({counts}); {written} files written, {removed} removed")
    return 0


def start(number: int, root: Path = ROOT, run: Runner | None = None) -> int:
    """Move issue `number`'s card to In Progress, then pull; 1 with the reason when the card did not move."""
    runner = tasks_board.board_gh() if run is None else run
    if isinstance(runner, Unparsed):
        return not_moved(runner)
    refused = board_move.move(number, "In Progress", runner)
    if refused is not None:
        return not_moved(refused)
    print(f"tasks start: #{number} is In Progress")
    return pull(root, runner)


def not_moved(reason: Unparsed) -> int:
    """Say why the card did not move; 1."""
    print(f"tasks start: {reason.reason}; the card did not move", file=sys.stderr)
    return 1


def main(argv: list[str]) -> int:
    match argv:
        case []:
            return pull()
        case ["start", number] if number.isdigit():
            return start(int(number))
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
