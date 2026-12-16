"""The roadmap's text: a Mermaid flowchart (one subgraph per milestone, in order, then the tasks not placed in one; an
edge from each task a task needs; done, in progress, next and later in colours that read on GitHub's light and dark
themes), its key, then a table per milestone. `roadmap.py` reads the tasks and checks README.md against this."""

from __future__ import annotations

from dataclasses import dataclass

MILESTONES: tuple[str, ...] = (
    "Foundation",
    "Money and load",
    "Workspace and access",
    "Tasks",
    "Project management",
    "Agent",
    "Team and knowledge",
)
UNPLACED = "Not placed in a milestone yet"
# Fill, border and text per status: strong fills with white text read the same on a light and a dark page.
STYLES: dict[str, str] = {
    "done": "fill:#1a7f37,stroke:#116329,color:#ffffff",
    "doing": "fill:#9a6700,stroke:#7d4e00,color:#ffffff",
    "next": "fill:#0969da,stroke:#0550ae,color:#ffffff",
    "later": "fill:#6e7781,stroke:#57606a,color:#ffffff",
}
KEY = (
    "Green: done. Amber: in progress. Blue: next, everything it needs is done. Grey: later. "
    "An arrow points from a task to one that needs it. Each task is the issue of that number."
)


@dataclass(frozen=True)
class Task:
    """One task file, as the roadmap needs it."""

    number: int
    title: str
    milestone: str  # one of MILESTONES, or "" when the board gives none
    needs: tuple[int, ...]
    folder: str
    source: str


def status(task: Task, done: set[int]) -> str:
    """done, doing, next (everything it needs is done) or later."""
    if task.folder == "Done":
        return "done"
    if task.folder == "In Progress":
        return "doing"
    return "next" if all(need in done for need in task.needs) else "later"


def label(task: Task) -> str:
    """The node's text, quoted for Mermaid."""
    return '"' + f"#{task.number} {task.title}".replace('"', "#quot;") + '"'


def table(rows: list[tuple[str, str]]) -> list[str]:
    """A Markdown table of task and status, padded the way Prettier pads one, so formatting leaves it alone."""
    header = ("Task", "Status")
    widths = [max(3, *(len(row[i]) for row in [header, *rows])) for i in range(2)]

    def line(cells: tuple[str, str]) -> str:
        return "| " + " | ".join(cell.ljust(width) for cell, width in zip(cells, widths, strict=True)) + " |"

    return [line(header), "| " + " | ".join("-" * width for width in widths) + " |", *map(line, rows)]


def render(tasks: list[Task]) -> str:
    """The roadmap as it goes between the markers: the flowchart, its key, a table per milestone."""
    done = {task.number for task in tasks if task.folder == "Done"}
    chart = ["```mermaid", "flowchart LR"]
    chart += [f"  classDef {name} {style}" for name, style in STYLES.items()]
    sections: list[str] = []
    groups = [(f"{n}. {m}", m) for n, m in enumerate(MILESTONES, 1)]
    if any(not task.milestone for task in tasks):
        groups.append((UNPLACED, ""))
    for number, (title, milestone) in enumerate(groups, 1):
        members = [task for task in tasks if task.milestone == milestone]
        chart.append(f'  subgraph M{number}["{title}"]')
        chart += [f"    T{task.number}[{label(task)}]:::{status(task, done)}" for task in members]
        chart.append("  end")
        rows = [(f"#{task.number} {task.title}", status(task, done)) for task in members]
        sections += ["", f"### {title}", "", *table(rows)]
    chart += [f"  T{need} --> T{task.number}" for task in tasks for need in task.needs]
    chart.append("```")
    return "\n".join(["", *chart, "", KEY, *sections, ""])
