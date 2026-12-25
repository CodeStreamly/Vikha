# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Pull the task board into `Docs/Tasks/`: the one way the local copy of the tasks changes.

The tasks live on GitHub (`tasks_board.py`); this writes each one as `Docs/Tasks/<folder>/<number> <title>.md`, the
folder its status (Backlog, In Progress, Blocked, Paused, Done), and removes from those folders every file the board
no longer has. A pull also keeps Blocked true (`board_blocked.py`): a card with an open blocker leaves Todo, and comes
back once its blockers are done. An agent never writes there (`.claude/settings.json`: the sandbox and a deny rule);
this script runs outside the sandbox by its exact command. It downloads the whole board each time (a page per hundred
issues): GraphQL answers have no ETag, and GitHub's reference does not say that a project's `updatedAt` moves when a
card does, so nothing cheaper can tell that the board did not change. A file is written only when its text changed.
A failed request leaves the copy as it was and says why. A pull ends by naming what came since the last one: the
cards the design made ready and the issues with a new comment (`pull_news.py`), then the open tasks that are not in
the shape of their kind or lack a label, a milestone or an epic (`task_shape.py`); it keeps those for the gate's stage
`named-tasks` (`named_tasks.py`).

    .venv/bin/python scripts/checks/tasks_pull.py             pull the board
    .venv/bin/python scripts/checks/tasks_pull.py start <n>   move issue <n>'s card to In Progress, then pull
    .venv/bin/python scripts/checks/tasks_pull.py pause <n>   to Paused: put aside on purpose (say why on the issue)
    .venv/bin/python scripts/checks/tasks_pull.py design <n>  to Elicited: the designer draws it (the Design view)
"""

from __future__ import annotations

import os
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

import board_blocked
import board_cards
import board_closed
import board_move
import named_tasks
import pull_news
import released
import task_shape
import tasks_board
from parsing import Unparsed
from repo import ROOT
from tasks_board import Runner, Task

TASKS = Path("Docs/Tasks")
FOLDERS = ("Design", "Backlog", "In Progress", "Blocked", "Paused", "Done")
WAITING = ("Backlog", "Blocked", "Paused")  # folders of tasks nobody works on, whose text start brings
# a verb of the command, the Status it sets
MOVES = {"start": "In Progress", "pause": "Paused", "design": "Elicited"}


def file_name(task: Task) -> str:
    """`<number> <title>.md`, with no character a file name cannot hold."""
    title = task.title.replace("/", "-").replace(":", " -").strip() or "untitled"
    return f"{task.number} {title}.md"


def text(task: Task) -> str:
    """The task file: its fields as front matter, then the title, the issue's body and the team's comments. A task not
    started yet carries only how to start it: what a task asks is read once its card is In Progress, so no work begins
    on a task the board still shows as waiting (the fields are enough to pick one: workflow/tasks.md)."""
    fields = [
        f"number: {task.number}",
        f"milestone: {task.milestone}" if task.milestone else "milestone: none",
        "needs: [" + ", ".join(str(n) for n in task.needs) + "]",
        f"epic: {task.epic}" if task.epic is not None else "epic: none",
        "labels: [" + ", ".join(task.labels) + "]",
        f"created: {task.created}",
    ]
    if task.folder in WAITING:
        body = f"\n\nIts text comes with `.venv/bin/python scripts/checks/tasks_pull.py start {task.number}`."
    else:
        said = [f"## Comment of {comment.day}\n\n{comment.body}" for comment in task.said]
        body = "".join(f"\n\n{part}" for part in [task.body, *said] if part)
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


def own(path: Path) -> bool:
    """Is it a file of its own: no symbolic link and no hard link to another name?"""
    return not path.is_symlink() and path.is_file() and path.stat().st_nlink == 1


def same(path: Path, content: str) -> bool:
    """Does the file already hold this text, as a file of its own?"""
    return own(path) and path.read_text(encoding="utf-8") == content


def told(root: Path, tasks: list[Task]) -> list[str]:
    """What came since the last pull (`pull_news.py`), as the lines to say; then what this pull saw is kept for the
    next one, with the tasks it names for the gate (`named_tasks.py`). The record is read only as a file of its own and
    written the way the copy's files are."""
    place = root / pull_news.SEEN
    last = place.read_bytes() if own(place) else None
    before = Unparsed(pull_news.FIRST) if last is None else pull_news.seen(last)
    lacking = task_shape.lacking(tasks, task_shape.forms())
    replace(place, pull_news.kept(tasks, named_tasks.kept(lacking, last)))
    return pull_news.news(tasks, before)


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


def read(run: Runner | None, root: Path) -> list[Task] | Unparsed:
    """The board's tasks, through `run` or, by default, `gh` on the board's own token, after the closed ones' cards
    are settled (`board_closed.py`, with the versions of `root`'s release tags) and Blocked is made true."""
    runner = tasks_board.board_gh() if run is None else run
    if isinstance(runner, Unparsed):
        return runner
    found = tasks_board.nodes(runner)
    if isinstance(found, Unparsed):
        return found
    status = board_cards.statuses(runner)
    if isinstance(status, Unparsed):
        return status
    known = board_closed.Known(status, released.releases(root))
    unsettled = board_closed.settle(found, known, lambda number, values: board_move.update(number, values, runner))
    if unsettled is not None:
        return unsettled
    return board_blocked.regroup(
        tasks_board.tasks(found, status), lambda number, to: board_move.move(number, to, runner)
    )


def pull(root: Path = ROOT, run: Runner | None = None) -> int:
    """Pull the board into the copy; 0 when the copy is the board's, 1 with the reason when it could not be read."""
    link = linked(root)
    tasks = read(run, root) if link is None else Unparsed(f"{link.relative_to(root)} is a symbolic link")
    if isinstance(tasks, Unparsed):
        print(f"tasks pull: {tasks.reason}; the copy is left as it was", file=sys.stderr)
        return 1
    written, removed = write(root, tasks)
    counts = ", ".join(f"{sum(t.folder == name for t in tasks)} {name}" for name in FOLDERS)
    print(f"tasks pull: {len(tasks)} tasks ({counts}); {written} files written, {removed} removed")
    for line in [*told(root, tasks), *task_shape.named(tasks, task_shape.forms())]:
        print(f"tasks pull: {line}")
    return 0


def start(number: int, root: Path = ROOT, run: Runner | None = None) -> int:
    """Move issue `number`'s card to In Progress, then pull; 1 with the reason when the card did not move."""
    return move(Request(number, "start"), root, run)


def refusal(run: Runner, request: Request) -> Unparsed | None:
    """Why the card may not go where the verb sends it, else None: a Paused task's last comment says why
    (`Paused: <why>`). Starting and sending to the designer ask nothing."""
    if request.verb != "pause":
        return None
    found = tasks_board.nodes(run)
    if isinstance(found, Unparsed):
        return found
    number = request.number
    node = next((node for node in found if node["number"] == number), None)
    if node is None:
        return Unparsed(f"the board has no issue #{number}")
    last = [comment["body"] for comment in node["comments"]["nodes"]]
    if not (last and last[-1].startswith("Paused: ")):
        why = f"gh issue comment {number} --body 'Paused: <why>' first"
        return Unparsed(f"#{number}'s last comment says no reason: {why}")
    return None


@dataclass(frozen=True)
class Request:
    """What the command asks: the issue and the verb (`MOVES`) that names the Status its card goes to."""

    number: int
    verb: str


def move(request: Request, root: Path = ROOT, run: Runner | None = None) -> int:
    """Move the issue's card to the Status its verb sets, then pull; 1 with the reason when the card did not move."""
    number, verb = request.number, request.verb
    runner = tasks_board.board_gh() if run is None else run
    if isinstance(runner, Unparsed):
        return not_moved(verb, runner)
    refused = refusal(runner, request) or board_move.move(number, MOVES[verb], runner)
    if refused is not None:
        return not_moved(verb, refused)
    print(f"tasks {verb}: #{number} is {MOVES[verb]}")
    return pull(root, runner)


def not_moved(verb: str, reason: Unparsed) -> int:
    """Say why the card did not move; 1."""
    print(f"tasks {verb}: {reason.reason}; the card did not move", file=sys.stderr)
    return 1


def main(argv: list[str]) -> int:
    match argv:
        case []:
            return pull()
        case [verb, number] if verb in MOVES and number.isdigit():
            return move(Request(int(number), verb))
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
