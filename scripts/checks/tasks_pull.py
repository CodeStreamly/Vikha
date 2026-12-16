"""Pull the task board into `Docs/Tasks/`: the one way the local copy of the tasks changes.

The tasks live on GitHub (`tasks_board.py`); this writes each one as `Docs/Tasks/<folder>/<number> <title>.md`, the
folder its status (Backlog, In Progress, Done), and removes from those folders every file the board no longer has.
An agent never writes there (`.claude/settings.json`: the sandbox and a deny rule); this script runs outside the
sandbox by its exact command. It downloads the whole board each time (a page per hundred issues): GraphQL answers
have no ETag, and GitHub's reference does not say that a project's `updatedAt` moves when a card does, so nothing
cheaper can tell that the board did not change. A file is written only when its text changed. A failed request
leaves the copy as it was and says why.

    .venv/bin/python scripts/checks/tasks_pull.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import board_cards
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
    """The task file: its fields as front matter, then the title and the issue's body."""
    fields = [
        f"number: {task.number}",
        f"milestone: {task.milestone}" if task.milestone else "milestone: none",
        "needs: [" + ", ".join(str(n) for n in task.needs) + "]",
        f"epic: {task.epic}" if task.epic is not None else "epic: none",
        "labels: [" + ", ".join(task.labels) + "]",
        f"created: {task.created}",
    ]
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
        if not path.exists() or path.read_text(encoding="utf-8") != content:
            path.write_text(content, encoding="utf-8")
            written += 1
    return written, removed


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
    tasks = read(run)
    if isinstance(tasks, Unparsed):
        print(f"tasks pull: {tasks.reason}; the copy is left as it was", file=sys.stderr)
        return 1
    written, removed = write(root, tasks)
    counts = ", ".join(f"{sum(t.folder == name for t in tasks)} {name}" for name in FOLDERS)
    print(f"tasks pull: {len(tasks)} tasks ({counts}); {written} files written, {removed} removed")
    return 0


def main(argv: list[str]) -> int:
    if argv:
        print(__doc__, file=sys.stderr)
        return 2
    return pull()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
