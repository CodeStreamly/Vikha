"""The memory hook hints at what a memory misses or should not hold."""

from __future__ import annotations

import io
import json
from pathlib import Path

import memory_hint
import pytest
from parsing import Json
from repo import ROOT

GOOD = (
    "---\nname: x\ndescription: d\nmetadata:\n  type: feedback\n---\n\nAsk only through the tool.\n\n"
    "**Why:** the owner said so on 2026-12-10.\n**How to apply:** every question.\n"
)


def memory(tmp_path: Path, text: str, *, listed: bool = True) -> Path:
    folder = tmp_path / "projects" / "p" / "memory"
    folder.mkdir(parents=True)
    (folder / "MEMORY.md").write_text("- [X](x.md) - hook\n" if listed else "", encoding="utf-8")
    path = folder / "x.md"
    path.write_text(text, encoding="utf-8")
    return path


def test_a_good_memory_gets_no_hint(tmp_path: Path) -> None:
    path = memory(tmp_path, GOOD)
    assert memory_hint.hints(path, GOOD) == []


def test_every_miss_is_named(tmp_path: Path) -> None:
    text = "type: project\nRecorded in AGENTS.md. VK-12 notes from yesterday."
    path = memory(tmp_path, text, listed=False)
    assert memory_hint.hints(path, text) == [
        "no front matter (name, description, metadata.type)",
        "a feedback or project memory needs a **Why:** and a **How to apply:** line",
        "it repeats a rule the repository keeps: point to it or drop the memory",
        "it names a task (a VK key): keep only the decision, a task's notes belong to its task file",
        "a relative date: write the date",
        "no line for it in MEMORY.md",
    ]


def test_a_memory_without_a_type(tmp_path: Path) -> None:
    text = "---\nname: x\n---\nplain"
    assert memory_hint.hints(memory(tmp_path, text), text) == ["no type of user, feedback, project, reference"]


def test_the_index_near_its_limit(tmp_path: Path) -> None:
    index = tmp_path / "MEMORY.md"
    assert memory_hint.hints(index, "- a\n" * 181) == ["MEMORY.md has 181 lines; Claude Code loads only the first 200"]
    assert memory_hint.hints(index, "- a\n") == []


def test_only_a_memory_folder_counts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(memory_hint, "config_dirs", lambda: (tmp_path,))
    assert memory_hint.memory_file(str(tmp_path / "projects/p/memory/x.md")) == tmp_path / "projects/p/memory/x.md"
    assert memory_hint.memory_file(str(tmp_path / "projects/p/notes/x.md")) is None
    assert memory_hint.memory_file(str(tmp_path / "projects/p/memory/x.txt")) is None
    assert memory_hint.memory_file(None) is None


def test_the_hook_hints_after_a_write(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(memory_hint, "config_dirs", lambda: (tmp_path,))
    path = memory(tmp_path, "no front matter")
    event: dict[str, Json] = {"tool_input": {"file_path": str(path)}}
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert memory_hint.main(["memory_hint.py", "hook"]) == 0
    assert "Memory x.md: no front matter" in capsys.readouterr().out
    assert memory_hint.decide({"tool_input": {"file_path": str(path.with_name("gone.md"))}}) is None
    path.write_text(GOOD, encoding="utf-8")
    assert memory_hint.decide({"tool_input": {"file_path": str(path)}}) is None


def test_hints_left_open_come_back_at_the_stop_once(tmp_path: Path) -> None:
    path = memory(tmp_path, "no front matter\n")
    event: dict[str, Json] = {"hook_event_name": "Stop", "session_id": "s1"}
    answer = memory_hint.stop(event, [path.parent], tmp_path / "cache") or ""
    assert '"hookEventName": "Stop"' in answer
    assert "Before stopping, memory hints still open: x.md: no front matter" in answer
    assert memory_hint.stop(event, [path.parent], tmp_path / "cache") is None
    path.write_text(GOOD, encoding="utf-8")
    assert memory_hint.stop(event, [path.parent], tmp_path / "cache") is None


def test_the_stop_is_quiet_on_a_second_stop_or_without_a_session(tmp_path: Path) -> None:
    path = memory(tmp_path, "no front matter\n")
    assert memory_hint.stop({"stop_hook_active": True, "session_id": "s1"}, [path.parent], tmp_path) is None
    assert memory_hint.stop({}, [path.parent], tmp_path) is None


def test_the_stop_reads_this_projects_memory_folders(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(memory_hint, "config_dirs", lambda: (tmp_path,))
    monkeypatch.setattr(memory_hint, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(memory_hint.stop, "__defaults__", (None, tmp_path / "cache"))
    name = "".join(c if c.isalnum() else "-" for c in str(ROOT))
    assert memory_hint.project_memories() == [tmp_path / "projects" / name / "memory"]
    assert memory_hint.decide({"hook_event_name": "Stop", "session_id": "s1"}) is None
