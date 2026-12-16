"""The roadmap: drawn from the local copy of the task board into README.md, and refused when the tasks or the README
are wrong."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import pytest
import roadmap
from repo import ROOT

README = "# Project\n\n## Roadmap\n\n<!-- roadmap:start -->\nold\n<!-- roadmap:end -->\n\n## License\n"


@dataclass(frozen=True)
class Task:
    name: str
    folder: str = "Backlog"
    needs: str = "[]"
    milestone: str = "Foundation"


def task(root: Path, spec: Task) -> None:
    path = root / "Docs/Tasks" / spec.folder / f"{spec.name}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = ["---", f"number: {spec.name.split(' ')[0]}", f"needs: {spec.needs}"]
    if spec.milestone:
        lines.append(f"milestone: {spec.milestone}")
    path.write_text("\n".join([*lines, "created: 2026-12-08", "---", "", f"# {spec.name}", ""]), encoding="utf-8")


def tree(tmp_path: Path) -> Path:
    """Three tasks: #4 done, #5 needs it (next), #7 needs #5 (later)."""
    (tmp_path / "Docs/Tasks/Backlog").mkdir(parents=True)
    (tmp_path / "README.md").write_text(README, encoding="utf-8")
    task(tmp_path, Task("4 Local database", folder="Done"))
    task(tmp_path, Task("5 Settings", needs="[4]", milestone="Workspace and access"))
    task(tmp_path, Task('7 The "board" page', needs="[5, 4]", milestone="Tasks"))
    return tmp_path


def test_write_draws_the_flowchart_and_the_tables(tmp_path: Path) -> None:
    root = tree(tmp_path)
    assert roadmap.write(root) == 0
    text = (root / "README.md").read_text(encoding="utf-8")
    assert text.startswith("# Project\n\n## Roadmap\n\n<!-- roadmap:start -->\n\n```mermaid\nflowchart LR\n")
    assert '| #7 The "board" page | later  |\n\n### 5. Project management\n' in text
    assert text.endswith("| ---- | ------ |\n\n<!-- roadmap:end -->\n\n## License\n")
    assert '  subgraph M1["1. Foundation"]\n    T4["#4 Local database"]:::done\n  end\n' in text
    assert '    T5["#5 Settings"]:::next\n' in text
    assert '    T7["#7 The #quot;board#quot; page"]:::later\n' in text
    assert '  subgraph M6["6. Agent"]\n  end\n' in text
    assert "  T4 --> T5\n  T5 --> T7\n  T4 --> T7\n```\n" in text
    assert "  classDef doing fill:#9a6700,stroke:#7d4e00,color:#ffffff\n" in text
    assert (
        "### 3. Workspace and access\n\n| Task        | Status |\n| ----------- | ------ |\n"
        "| #5 Settings | next   |\n\n### 4. Tasks\n"
    ) in text
    assert "### 6. Agent\n\n| Task | Status |\n| ---- | ------ |\n\n### 7. Team and knowledge\n" in text
    assert "Not placed" not in text
    assert "old" not in text


def test_a_task_in_progress_and_one_without_a_milestone_are_drawn(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("9 Being built", folder="In Progress", needs="[7]"))
    task(root, Task("12 Fresh idea", milestone="none"))
    assert roadmap.write(root) == 0
    text = (root / "README.md").read_text(encoding="utf-8")
    assert '    T9["#9 Being built"]:::doing\n' in text
    assert '  subgraph M8["Not placed in a milestone yet"]\n    T12["#12 Fresh idea"]:::next\n  end\n' in text
    assert "### Not placed in a milestone yet\n\n| Task           | Status |\n" in text


def test_the_check_passes_once_written_and_fails_after_a_change(tmp_path: Path) -> None:
    root = tree(tmp_path)
    assert roadmap.check(root) == 1
    roadmap.write(root)
    assert roadmap.check(root) == 0
    task(root, Task("8 Recurring tasks", needs="[7]", milestone="Tasks"))
    assert roadmap.check(root) == 1


def test_the_tasks_are_ordered_by_number_not_by_name(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("10 Later one", needs="[7]"))
    tasks, problems = roadmap.load(root)
    assert problems == []
    assert [t.number for t in tasks] == [4, 5, 7, 10]


@pytest.mark.parametrize(
    "case",
    [
        ("[]", "", "Docs/Tasks/Backlog/11 Odd.md: no `milestone`"),
        (
            "[]",
            "Someday",
            "`milestone: Someday` is not one of Foundation, Money and load, Workspace and access, Tasks, Project "
            "management, Agent, Team and knowledge or none",
        ),
        ("4", "Tasks", "`needs` is not a list of issue numbers such as [18, 4]"),
        ("[4, five]", "Tasks", "`needs` is not a list"),
        ("[99]", "Tasks", "Docs/Tasks/Backlog/11 Odd.md: needs #99, which is no task"),
    ],
)
def test_a_wrong_task_is_named(tmp_path: Path, case: tuple[str, str, str]) -> None:
    needs, milestone, expected = case
    root = tree(tmp_path)
    task(root, Task("11 Odd", needs=needs, milestone=milestone))
    _, problems = roadmap.load(root)
    assert len(problems) == 1
    assert expected in problems[0]


def test_a_cycle_of_needs_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("4 Local database", folder="Done", needs="[7]"))
    _, problems = roadmap.load(root)
    assert problems == ["`needs` form a cycle: #4 -> #7 -> #5 -> #4"]


def test_a_task_needing_itself_is_a_cycle(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("5 Settings", needs="[5]", milestone="Tasks"))
    assert roadmap.load(root)[1] == ["`needs` form a cycle: #5 -> #5"]


def test_a_file_name_number_or_front_matter_out_of_shape_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    (root / "Docs/Tasks/Backlog/notes.md").write_text("x", encoding="utf-8")
    (root / "Docs/Tasks/Backlog/16 No front matter.md").write_text("# 16\n", encoding="utf-8")
    (root / "Docs/Tasks/Backlog/17 Wrong number.md").write_text(
        "---\nnumber: 18\nfree text, not a field\nneeds: []\nmilestone: Tasks\n---\n", encoding="utf-8"
    )
    (root / "Docs/Tasks/Backlog/18 Open.md").write_text("---\nnumber: 18\n", encoding="utf-8")
    _, problems = roadmap.load(root)
    assert "Docs/Tasks/Backlog/notes.md: the file name is not `<number> <title>.md`" in problems
    assert any(p.startswith("Docs/Tasks/Backlog/16 No front matter.md: `number` is not 16") for p in problems)
    assert "Docs/Tasks/Backlog/17 Wrong number.md: `number` is not 17, as the file name says" in problems
    assert any(p.startswith("Docs/Tasks/Backlog/18 Open.md: `number` is not 18") for p in problems)


def test_a_repeated_number_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("5 Settings again", folder="Done", milestone="Tasks"))
    _, problems = roadmap.load(root)
    assert problems == ["Docs/Tasks/Done/5 Settings again.md: #5 is also Docs/Tasks/Backlog/5 Settings.md"]


def test_problems_stop_both_the_check_and_the_write(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("11 Odd", milestone=""))
    assert roadmap.check(root) == 1
    assert roadmap.write(root) == 1
    assert "old" in (root / "README.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("readme", ["# No markers\n", "<!-- roadmap:end -->\n<!-- roadmap:start -->\n"])
def test_a_readme_without_the_markers_fails(tmp_path: Path, readme: str) -> None:
    root = tree(tmp_path)
    (root / "README.md").write_text(readme, encoding="utf-8")
    assert roadmap.check(root) == 1
    assert roadmap.write(root) == 1


def test_a_copy_never_pulled_here_is_not_compared(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    (tmp_path / "Docs/Tasks").mkdir(parents=True)
    (tmp_path / "README.md").write_text(README, encoding="utf-8")
    assert roadmap.check(tmp_path) == 0
    assert "no copy of the task board in Docs/Tasks/ here" in capsys.readouterr().out


def test_the_repository_roadmap_is_current(capsys: pytest.CaptureFixture[str]) -> None:
    assert roadmap.check(ROOT) == 0
    assert "the roadmap is current" in capsys.readouterr().out


def test_main_writes_or_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(roadmap, "write", lambda: 3)
    monkeypatch.setattr(roadmap, "check", lambda: 4)
    assert roadmap.main(["roadmap.py", "write"]) == 3
    assert roadmap.main(["roadmap.py"]) == 4
