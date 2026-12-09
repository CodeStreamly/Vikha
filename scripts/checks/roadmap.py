"""The roadmap in README.md, drawn from the task files, so it is always the tasks' own state.

Every task in `Docs/Tasks/Backlog/` and `Docs/Tasks/Done/` names its `milestone` and what it `needs` in its front
matter (`Docs/Tasks/README.md`). From them this check draws, between `<!-- roadmap:start -->` and
`<!-- roadmap:end -->` in README.md: a Mermaid flowchart (one subgraph per milestone, in order; an edge from each
task a task needs; done, next and later in colours that read on GitHub's light and dark themes), then a table per
milestone.

    uv run python scripts/checks/roadmap.py          the quality stage `roadmap`: fails when README.md differs from
                                                     what the tasks give, a task has no milestone or an unknown one,
                                                     or a `needs` id does not exist or forms a cycle
    uv run python scripts/checks/roadmap.py write    draw it again into README.md

A task is **done** in `Done/`, **next** when everything it needs is done, **later** otherwise.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path

from repo import ROOT, report

MILESTONES: tuple[str, ...] = (
    "Foundation",
    "Money and load",
    "Workspace and access",
    "Tasks",
    "Project management",
    "Agent",
    "Team and knowledge",
)
START = "<!-- roadmap:start -->"
END = "<!-- roadmap:end -->"
TASKS = Path("Docs/Tasks")
README = Path("README.md")
FILE_NAME = re.compile(r"^(VK-(\d+)) (.+)\.md$")
KEY = re.compile(r"[a-z]+")
ID = re.compile(r"^VK-\d+$")
WRITE_HINT = "run `uv run python scripts/checks/roadmap.py write`"
# Fill, border and text per status: strong fills with white text read the same on a light and a dark page.
STYLES: dict[str, str] = {
    "done": "fill:#1a7f37,stroke:#116329,color:#ffffff",
    "next": "fill:#0969da,stroke:#0550ae,color:#ffffff",
    "later": "fill:#6e7781,stroke:#57606a,color:#ffffff",
}


@dataclass(frozen=True)
class Task:
    """One task file, as the roadmap needs it."""

    id: str
    number: int
    title: str
    milestone: str
    needs: tuple[str, ...]
    done: bool
    source: str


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


def id_list(value: str) -> tuple[str, ...] | None:
    """`[VK-1, VK-2]` as its ids; None when it is not such a list."""
    if not (value.startswith("[") and value.endswith("]")):
        return None
    ids = tuple(part.strip() for part in value[1:-1].split(",") if part.strip())
    return ids if all(ID.match(i) for i in ids) else None


def read_task(path: Path, root: Path, *, done: bool) -> Task | str:
    """The task in `path`, or what is wrong with it."""
    source = path.relative_to(root).as_posix()
    name = FILE_NAME.match(path.name)
    if name is None:
        return f"{source}: the file name is not `VK-<n> <title>.md`"
    fields = front_matter(path.read_text(encoding="utf-8"))
    problems = []
    if fields.get("id") != name.group(1):
        problems.append(f"`id` is not {name.group(1)}, as the file name says")
    milestone = fields.get("milestone", "")
    if milestone not in MILESTONES:
        known = ", ".join(MILESTONES)
        problems.append(f"`milestone: {milestone}` is not one of {known}" if milestone else "no `milestone`")
    needs = id_list(fields.get("needs", ""))
    if needs is None:
        problems.append("`needs` is not a list of task ids such as [VK-1, VK-2]")
    if problems:
        return f"{source}: " + "; ".join(problems)
    return Task(name.group(1), int(name.group(2)), name.group(3), milestone, needs or (), done, source)


def load(root: Path) -> tuple[list[Task], list[str]]:
    """Every task in Backlog and Done, ordered by number, and every problem found in them."""
    tasks: list[Task] = []
    problems: list[str] = []
    for folder, done in (("Backlog", False), ("Done", True)):
        for path in sorted((root / TASKS / folder).glob("*.md")):
            found = read_task(path, root, done=done)
            if isinstance(found, Task):
                tasks.append(found)
            else:
                problems.append(found)
    tasks.sort(key=lambda t: t.number)
    return tasks, problems + links(tasks)


def links(tasks: list[Task]) -> list[str]:
    """What is wrong between the tasks: a repeated id, a `needs` id that does not exist, a cycle."""
    by_id: dict[str, Task] = {}
    problems: list[str] = []
    for task in tasks:
        if task.id in by_id:
            problems.append(f"{task.source}: {task.id} is also {by_id[task.id].source}")
        by_id[task.id] = task
    problems += [
        f"{task.source}: needs {need}, which is no task" for task in tasks for need in task.needs if need not in by_id
    ]
    cycle = find_cycle(by_id)
    if cycle:
        problems.append("`needs` form a cycle: " + " -> ".join(cycle))
    return problems


def find_cycle(by_id: dict[str, Task]) -> list[str]:
    """One cycle of `needs` as the ids along it (the first again at the end), or an empty list."""
    finished: set[str] = set()

    def visit(task_id: str, path: list[str]) -> list[str]:
        if task_id in path:
            return [*path[path.index(task_id) :], task_id]
        if task_id in finished or task_id not in by_id:
            return []
        for need in by_id[task_id].needs:
            if cycle := visit(need, [*path, task_id]):
                return cycle
        finished.add(task_id)
        return []

    for task_id in by_id:
        if cycle := visit(task_id, []):
            return cycle
    return []


def status(task: Task, done: set[str]) -> str:
    """done, next (everything it needs is done) or later."""
    if task.done:
        return "done"
    return "next" if all(need in done for need in task.needs) else "later"


def node(task: Task) -> str:
    """The task's node id in the flowchart."""
    return task.id.replace("-", "")


def label(task: Task) -> str:
    """The node's text, quoted for Mermaid."""
    return '"' + f"{task.id} {task.title}".replace('"', "#quot;") + '"'


def table(rows: list[tuple[str, str]]) -> list[str]:
    """A Markdown table of task and status, padded the way Prettier pads one, so formatting leaves it alone."""
    header = ("Task", "Status")
    widths = [max(3, *(len(row[i]) for row in [header, *rows])) for i in range(2)]

    def line(cells: tuple[str, str]) -> str:
        return "| " + " | ".join(cell.ljust(width) for cell, width in zip(cells, widths, strict=True)) + " |"

    return [line(header), "| " + " | ".join("-" * width for width in widths) + " |", *map(line, rows)]


def render(tasks: list[Task]) -> str:
    """The roadmap as it goes between the markers: the flowchart, its key, a table per milestone."""
    done = {task.id for task in tasks if task.done}
    chart = ["```mermaid", "flowchart LR"]
    chart += [f"  classDef {name} {style}" for name, style in STYLES.items()]
    sections: list[str] = []
    for number, milestone in enumerate(MILESTONES, 1):
        members = [task for task in tasks if task.milestone == milestone]
        chart.append(f'  subgraph M{number}["{number}. {milestone}"]')
        chart += [f"    {node(task)}[{label(task)}]:::{status(task, done)}" for task in members]
        chart.append("  end")
        rows = [(f"{task.id} {task.title}", status(task, done)) for task in members]
        sections += ["", f"### {number}. {milestone}", "", *table(rows)]
    chart += [f"  {need.replace('-', '')} --> {node(task)}" for task in tasks for need in task.needs]
    chart.append("```")
    key = (
        "Green: done. Blue: next, everything it needs is done. Grey: later. "
        "An arrow points from a task to one that needs it."
    )
    return "\n".join(["", *chart, "", key, *sections, ""])


def replaced(readme: str, roadmap: str) -> str | None:
    """README.md's text with `roadmap` between the markers; None when the markers are missing or out of order."""
    start, end = readme.find(START), readme.find(END)
    if start < 0 or end < start:
        return None
    return readme[: start + len(START)] + "\n" + roadmap + "\n" + readme[end:]


def check(root: Path = ROOT) -> int:
    """The quality stage: the tasks are sound and README.md shows them as they are."""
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
