"""The roadmap in README.md, drawn from the local copy of the task board, so it is always the tasks' own state.

`tasks_pull.py` writes each task on the board as `Docs/Tasks/<folder>/<number> <title>.md`, the folder its status
(Backlog, In Progress, Done), with its `milestone` and what it `needs` in its front matter. From them this check
draws the roadmap (`roadmap_chart.py`) between `<!-- roadmap:start -->` and `<!-- roadmap:end -->` in README.md. A
task is **done** in `Done/`, **in progress** in `In Progress/`, **next** when everything it needs is done, **later**
otherwise.

    uv run python scripts/checks/roadmap.py          the quality stage `roadmap`: fails when README.md differs from
                                                     what the tasks give, a task's file is out of shape or names an
                                                     unknown milestone, or a `needs` number is no task or forms a cycle
    uv run python scripts/checks/roadmap.py write    draw it again into README.md
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from repo import ROOT, report
from roadmap_chart import MILESTONES, Task, render

START = "<!-- roadmap:start -->"
END = "<!-- roadmap:end -->"
TASKS = Path("Docs/Tasks")
FOLDERS = ("Backlog", "In Progress", "Done")
README = Path("README.md")
FILE_NAME = re.compile(r"^(\d+) (.+)\.md$")
KEY = re.compile(r"[a-z]+")
NUMBER = re.compile(r"^\d+$")
WRITE_HINT = "run `uv run python scripts/checks/roadmap.py write`"


def front_matter(text: str) -> dict[str, str]:
    """The `key: value` lines between the opening `---` and the next one; empty when the file has none."""
    lines = text.splitlines()
    if not lines or lines[0] != "---" or "---" not in lines[1:]:
        return {}
    fields: dict[str, str] = {}
    for line in lines[1 : lines.index("---", 1)]:
        key, colon, value = line.partition(":")
        if colon and KEY.fullmatch(key):
            fields[key] = value.strip()
    return fields


def number_list(value: str) -> tuple[int, ...] | None:
    """`[18, 4]` as its numbers; None when it is not such a list."""
    if not (value.startswith("[") and value.endswith("]")):
        return None
    parts = [part.strip() for part in value[1:-1].split(",") if part.strip()]
    return tuple(int(part) for part in parts) if all(NUMBER.match(part) for part in parts) else None


def read_task(path: Path, root: Path, folder: str) -> Task | str:
    """The task in `path`, or what is wrong with it."""
    source = path.relative_to(root).as_posix()
    name = FILE_NAME.match(path.name)
    if name is None:
        return f"{source}: the file name is not `<number> <title>.md`"
    fields = front_matter(path.read_text(encoding="utf-8"))
    problems = []
    if fields.get("number") != name.group(1):
        problems.append(f"`number` is not {name.group(1)}, as the file name says")
    milestone = fields.get("milestone", "")
    if milestone not in (*MILESTONES, "none"):
        known = ", ".join(MILESTONES)
        problems.append(f"`milestone: {milestone}` is not one of {known} or none" if milestone else "no `milestone`")
    needs = number_list(fields.get("needs", ""))
    if needs is None:
        problems.append("`needs` is not a list of issue numbers such as [18, 4]")
    if problems:
        return f"{source}: " + "; ".join(problems)
    placed = "" if milestone == "none" else milestone
    return Task(int(name.group(1)), name.group(2), placed, needs or (), folder, source)


def load(root: Path) -> tuple[list[Task], list[str]]:
    """Every task in the status folders, ordered by number, and every problem found in them."""
    tasks: list[Task] = []
    problems: list[str] = []
    for folder in FOLDERS:
        for path in sorted((root / TASKS / folder).glob("*.md")):
            found = read_task(path, root, folder)
            if isinstance(found, Task):
                tasks.append(found)
            else:
                problems.append(found)
    tasks.sort(key=lambda t: t.number)
    return tasks, problems + links(tasks)


def links(tasks: list[Task]) -> list[str]:
    """What is wrong between the tasks: a repeated number, a `needs` number that is no task, a cycle."""
    by_number: dict[int, Task] = {}
    problems: list[str] = []
    for task in tasks:
        if task.number in by_number:
            problems.append(f"{task.source}: #{task.number} is also {by_number[task.number].source}")
        by_number[task.number] = task
    problems += [
        f"{task.source}: needs #{need}, which is no task"
        for task in tasks
        for need in task.needs
        if need not in by_number
    ]
    cycle = find_cycle(by_number)
    if cycle:
        problems.append("`needs` form a cycle: " + " -> ".join(f"#{n}" for n in cycle))
    return problems


def find_cycle(by_number: dict[int, Task]) -> list[int]:
    """One cycle of `needs` as the numbers along it (the first again at the end), or an empty list."""
    finished: set[int] = set()

    def visit(number: int, path: list[int]) -> list[int]:
        if number in path:
            return [*path[path.index(number) :], number]
        if number in finished or number not in by_number:
            return []
        for need in by_number[number].needs:
            if cycle := visit(need, [*path, number]):
                return cycle
        finished.add(number)
        return []

    for number in by_number:
        if cycle := visit(number, []):
            return cycle
    return []


def replaced(readme: str, roadmap: str) -> str | None:
    """README.md's text with `roadmap` between the markers; None when the markers are missing or out of order."""
    start, end = readme.find(START), readme.find(END)
    if start < 0 or end < start:
        return None
    return readme[: start + len(START)] + "\n" + roadmap + "\n" + readme[end:]


def check(root: Path = ROOT) -> int:
    """The quality stage: the tasks are sound and README.md shows them as they are. A copy that was never pulled here
    (git does not track it: a fresh clone, a worktree) has nothing to compare."""
    if not any((root / TASKS / folder).is_dir() for folder in FOLDERS):
        return report([], f"no copy of the task board in {TASKS}/ here (run tasks_pull.py): nothing to compare")
    tasks, problems = load(root)
    if problems:
        return report(problems, f"{len(problems)} problems in the tasks")
    readme = (root / README).read_text(encoding="utf-8")
    expected = replaced(readme, render(tasks))
    if expected is None:
        return report([f"README.md has no `{START}` ... `{END}` block"], "no roadmap in README.md")
    if expected != readme:
        return report([f"README.md's roadmap differs from the tasks: {WRITE_HINT}"], "the roadmap is out of date")
    return report([], f"{len(tasks)} tasks, the roadmap is current")


def write(root: Path = ROOT) -> int:
    """Draw the roadmap into README.md again; refuse while the tasks have problems."""
    tasks, problems = load(root)
    if problems:
        return report(problems, f"{len(problems)} problems in the tasks; README.md left as it was")
    path = root / README
    expected = replaced(path.read_text(encoding="utf-8"), render(tasks))
    if expected is None:
        return report([f"README.md has no `{START}` ... `{END}` block"], "add the markers where the roadmap goes")
    path.write_text(expected, encoding="utf-8")
    return report([], f"{len(tasks)} tasks drawn into README.md")


def main(argv: list[str]) -> int:
    if argv[1:] == ["write"]:
        return write()
    return check()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
