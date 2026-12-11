"""A failed tool call tells the agent to put it on the session task list, once per error."""

from __future__ import annotations

import io
from pathlib import Path

import defect_nudge
import pytest
from parsing import Json, parse_json


def note_of(answer: str | None) -> str:
    parsed = parse_json(answer or "{}")
    assert isinstance(parsed, dict)
    output = parsed.get("hookSpecificOutput")
    assert isinstance(output, dict)
    assert output.get("hookEventName") == "PostToolUseFailure"
    text = output.get("additionalContext")
    return text if isinstance(text, str) else ""


def test_a_failed_call_asks_for_an_item_once(tmp_path: Path) -> None:
    event: dict[str, Json] = {"session_id": "s1", "tool_name": "Bash", "error": "Exit code 2\nboom"}
    note = note_of(defect_nudge.decide(event, tmp_path))
    assert note.startswith("This Bash call failed.")
    assert "TaskCreate an item for it now" in note
    assert defect_nudge.decide(event, tmp_path) is None
    assert defect_nudge.decide({**event, "error": "Exit code 2\nother"}, tmp_path) is not None


def test_a_failure_without_a_tool_name_still_asks(tmp_path: Path) -> None:
    assert note_of(defect_nudge.decide({"error": "x"}, tmp_path)).startswith("This tool call failed.")


def test_an_interrupt_and_a_search_that_found_nothing_are_no_defect(tmp_path: Path) -> None:
    assert defect_nudge.decide({"tool_name": "Bash", "is_interrupt": True}, tmp_path) is None
    assert defect_nudge.decide({"tool_name": "Bash", "error": "Exit code 1\n"}, tmp_path) is None


def test_the_hook_prints_the_note(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(defect_nudge, "CACHE", tmp_path)
    monkeypatch.setattr(defect_nudge.decide, "__defaults__", (tmp_path,))
    monkeypatch.setattr("sys.stdin", io.StringIO('{"tool_name": "Edit", "error": "x"}'))
    assert defect_nudge.main(["defect_nudge.py", "hook"]) == 0
    assert "This Edit call failed." in capsys.readouterr().out
