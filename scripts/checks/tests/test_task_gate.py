"""The task gate refuses work while no item of the session's list is in progress."""

from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest
import task_gate
from parsing import Json
from test_keep_going import task


def call(tool: str, **extra: str) -> dict[str, Json]:
    return {"session_id": "s1", "tool_name": tool, **extra}


def test_a_call_without_an_item_in_progress_is_refused(tmp_path: Path) -> None:
    assert "no item of the session task list is in progress" in (task_gate.decide(call("Edit"), tmp_path) or "")
    task(tmp_path, "1", "pending")
    task(tmp_path, "2", "completed")
    assert task_gate.decide(call("Bash"), tmp_path) is not None


def test_an_item_in_progress_lets_the_call_through(tmp_path: Path) -> None:
    task(tmp_path, "1", "in_progress")
    assert task_gate.decide(call("Edit"), tmp_path) is None


def test_a_held_item_in_progress_is_not_work(tmp_path: Path) -> None:
    task(tmp_path, "1", "in_progress", paused="stop")
    assert task_gate.decide(call("Read"), tmp_path) is not None


def test_a_held_item_set_in_progress_is_named_with_its_hold(tmp_path: Path) -> None:
    task(tmp_path, "4", "in_progress", waiting="the worker agent")
    said = task_gate.decide(call("Bash"), tmp_path) or ""
    assert "#4 is in progress but its metadata holds it (waiting)" in said
    assert '"waiting": null' in said


@pytest.mark.parametrize("tool", ["TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "ToolSearch", "AskUserQuestion"])
def test_keeping_the_list_is_free(tool: str, tmp_path: Path) -> None:
    assert task_gate.decide(call(tool), tmp_path) is None


def test_a_list_reader_that_fails_on_import_leaves_the_repair_tools_open(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "keep_going.py").write_text("HELD = re.compile('x')\n", encoding="utf-8")
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.delitem(sys.modules, "keep_going")
    assert task_gate.decide(call("Edit"), tmp_path) is None
    assert task_gate.decide(call("Write"), tmp_path) is None
    assert "cannot be read (NameError: name 're' is not defined)" in (task_gate.decide(call("Bash"), tmp_path) or "")


def test_a_subagent_and_a_call_without_a_session_pass(tmp_path: Path) -> None:
    assert task_gate.decide(call("Edit", agent_id="a1"), tmp_path) is None
    assert task_gate.decide({"tool_name": "Edit"}, tmp_path) is None


def test_the_hook_prints_a_deny(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.delenv("CLAUDE_CODE_TASK_LIST_ID", raising=False)  # a shared list of the machine's own is no part
    monkeypatch.setattr("sys.stdin", io.StringIO('{"session_id": "no-such-session", "tool_name": "Edit"}'))
    assert task_gate.main(["task_gate.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
