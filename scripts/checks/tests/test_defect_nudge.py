"""A failed tool call tells the agent to put it on the session task list."""

from __future__ import annotations

import io

import defect_nudge
import pytest
from parsing import parse_json


def note_of(answer: str | None) -> str:
    parsed = parse_json(answer or "{}")
    assert isinstance(parsed, dict)
    output = parsed.get("hookSpecificOutput")
    assert isinstance(output, dict)
    assert output.get("hookEventName") == "PostToolUseFailure"
    text = output.get("additionalContext")
    return text if isinstance(text, str) else ""


def test_a_failed_call_asks_for_an_item() -> None:
    note = note_of(defect_nudge.decide({"tool_name": "Bash", "error": "Exit code 1"}))
    assert note.startswith("This Bash call failed.")
    assert "TaskCreate an item for it now" in note


def test_a_failure_without_a_tool_name_still_asks() -> None:
    assert note_of(defect_nudge.decide({"error": "x"})).startswith("This tool call failed.")


def test_an_interrupt_is_no_defect() -> None:
    assert defect_nudge.decide({"tool_name": "Bash", "is_interrupt": True}) is None


def test_the_hook_prints_the_note(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO('{"tool_name": "Edit", "error": "x"}'))
    assert defect_nudge.main(["defect_nudge.py", "hook"]) == 0
    assert "This Edit call failed." in capsys.readouterr().out
