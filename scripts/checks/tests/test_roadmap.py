"""The roadmap: drawn from the task files into README.md, and refused when the tasks or the README are wrong."""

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
    lines = ["---", f"id: {spec.name.split(' ')[0]}", "created: 2026-12-08", f"needs: {spec.needs}"]
    if spec.milestone:
        lines.append(f"milestone: {spec.milestone}")
    path.write_text("\n".join([*lines, "design: none", "---", "", f"# {spec.name}", ""]), encoding="utf-8")


def tree(tmp_path: Path) -> Path:
    """Three tasks: VK-1 done, VK-2 needs it (next), VK-3 needs VK-2 (later)."""
    (tmp_path / "Docs/Tasks/Backlog").mkdir(parents=True)
    (tmp_path / "README.md").write_text(README, encoding="utf-8")
    task(tmp_path, Task("VK-1 Local database", folder="Done"))
    task(tmp_path, Task("VK-2 Settings", needs="[VK-1]", milestone="Workspace and access"))
    task(tmp_path, Task('VK-3 The "board" page', needs="[VK-2, VK-1]", milestone="Tasks"))
    return tmp_path


def test_write_draws_the_flowchart_and_the_tables(tmp_path: Path) -> None:
    root = tree(tmp_path)
    assert roadmap.write(root) == 0
    text = (root / "README.md").read_text(encoding="utf-8")
    assert text.startswith("# Project\n\n## Roadmap\n\n<!-- roadmap:start -->\n\n```mermaid\nflowchart LR\n")
    assert '| VK-3 The "board" page | later  |\n\n### 5. Project management\n' in text
    assert text.endswith("| ---- | ------ |\n\n<!-- roadmap:end -->\n\n## License\n")
    assert '  subgraph M1["1. Foundation"]\n    VK1["VK-1 Local database"]:::done\n  end\n' in text
    assert '    VK2["VK-2 Settings"]:::next\n' in text
    assert '    VK3["VK-3 The #quot;board#quot; page"]:::later\n' in text
    assert '  subgraph M6["6. Agent"]\n  end\n' in text
    assert "  VK1 --> VK2\n  VK2 --> VK3\n  VK1 --> VK3\n```\n" in text
    assert "  classDef done fill:#1a7f37,stroke:#116329,color:#ffffff\n" in text
    assert (
        "### 3. Workspace and access\n\n| Task          | Status |\n| ------------- | ------ |\n"
        "| VK-2 Settings | next   |\n\n### 4. Tasks\n"
    ) in text
    assert "### 6. Agent\n\n| Task | Status |\n| ---- | ------ |\n\n### 7. Team and knowledge\n" in text
    assert "old" not in text


def test_the_check_passes_once_written_and_fails_after_a_change(tmp_path: Path) -> None:
    root = tree(tmp_path)
    assert roadmap.check(root) == 1
    roadmap.write(root)
    assert roadmap.check(root) == 0
    task(root, Task("VK-4 Recurring tasks", needs="[VK-3]", milestone="Tasks"))
    assert roadmap.check(root) == 1


def test_the_tasks_are_ordered_by_number_not_by_name(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("VK-10 Later one", needs="[VK-3]"))
    tasks, problems = roadmap.load(root)
    assert problems == []
    assert [t.id for t in tasks] == ["VK-1", "VK-2", "VK-3", "VK-10"]


@pytest.mark.parametrize(
    "case",
    [
        ("[]", "", "Docs/Tasks/Backlog/VK-5 Odd.md: no `milestone`"),
        (
            "[]",
            "Someday",
            "`milestone: Someday` is not one of Foundation, Money and load, Workspace and access, Tasks, Project management, Agent",
        ),
        ("VK-1", "Tasks", "`needs` is not a list of task ids such as [VK-1, VK-2]"),
        ("[VK-1, five]", "Tasks", "`needs` is not a list"),
        ("[VK-9]", "Tasks", "Docs/Tasks/Backlog/VK-5 Odd.md: needs VK-9, which is no task"),
    ],
)
def test_a_wrong_task_is_named(tmp_path: Path, case: tuple[str, str, str]) -> None:
    needs, milestone, expected = case
    root = tree(tmp_path)
    task(root, Task("VK-5 Odd", needs=needs, milestone=milestone))
    _, problems = roadmap.load(root)
    assert len(problems) == 1
    assert expected in problems[0]


def test_a_cycle_of_needs_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("VK-1 Local database", folder="Done", needs="[VK-3]"))
    _, problems = roadmap.load(root)
    assert problems == ["`needs` form a cycle: VK-1 -> VK-3 -> VK-2 -> VK-1"]


def test_a_task_needing_itself_is_a_cycle(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("VK-2 Settings", needs="[VK-2]", milestone="Tasks"))
    assert roadmap.load(root)[1] == ["`needs` form a cycle: VK-2 -> VK-2"]


def test_a_file_name_id_or_front_matter_out_of_shape_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    (root / "Docs/Tasks/Backlog/notes.md").write_text("x", encoding="utf-8")
    (root / "Docs/Tasks/Backlog/VK-6 No front matter.md").write_text("# VK-6\n", encoding="utf-8")
    (root / "Docs/Tasks/Backlog/VK-7 Wrong id.md").write_text(
        "---\nid: VK-8\nfree text, not a field\nneeds: []\nmilestone: Tasks\n---\n", encoding="utf-8"
    )
    (root / "Docs/Tasks/Backlog/VK-8 Open.md").write_text("---\nid: VK-8\n", encoding="utf-8")
    _, problems = roadmap.load(root)
    assert "Docs/Tasks/Backlog/notes.md: the file name is not `VK-<n> <title>.md`" in problems
    assert any(p.startswith("Docs/Tasks/Backlog/VK-6 No front matter.md: `id` is not VK-6") for p in problems)
    assert "Docs/Tasks/Backlog/VK-7 Wrong id.md: `id` is not VK-7, as the file name says" in problems
    assert any(p.startswith("Docs/Tasks/Backlog/VK-8 Open.md: `id` is not VK-8") for p in problems)


def test_a_repeated_id_is_named(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("VK-2 Settings again", folder="Done", milestone="Tasks"))
    _, problems = roadmap.load(root)
    assert problems == ["Docs/Tasks/Done/VK-2 Settings again.md: VK-2 is also Docs/Tasks/Backlog/VK-2 Settings.md"]


def test_problems_stop_both_the_check_and_the_write(tmp_path: Path) -> None:
    root = tree(tmp_path)
    task(root, Task("VK-5 Odd", milestone=""))
    assert roadmap.check(root) == 1
    assert roadmap.write(root) == 1
    assert "old" in (root / "README.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("readme", ["# No markers\n", "<!-- roadmap:end -->\n<!-- roadmap:start -->\n"])
def test_a_readme_without_the_markers_fails(tmp_path: Path, readme: str) -> None:
    root = tree(tmp_path)
    (root / "README.md").write_text(readme, encoding="utf-8")
    assert roadmap.check(root) == 1
    assert roadmap.write(root) == 1


def test_the_repository_roadmap_is_current(capsys: pytest.CaptureFixture[str]) -> None:
    assert roadmap.check(ROOT) == 0
    assert "the roadmap is current" in capsys.readouterr().out


def test_main_writes_or_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(roadmap, "write", lambda: 3)
    monkeypatch.setattr(roadmap, "check", lambda: 4)
    assert roadmap.main(["roadmap.py", "write"]) == 3
    assert roadmap.main(["roadmap.py"]) == 4
