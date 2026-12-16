# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A guard that crashes leaves only the repair of the checks open."""

from __future__ import annotations

import io
import json
import os
from pathlib import Path

import guard_run
import pytest

BROKEN = "HELD = re.compile('x')\n"


def run(script: Path, event: dict[str, object], monkeypatch: pytest.MonkeyPatch) -> int:
    monkeypatch.setattr("sys.stdin", io.StringIO(""))
    monkeypatch.setattr("sys.argv", ["kept"])
    read, write = os.pipe()
    os.write(write, json.dumps(event).encode())
    os.close(write)
    try:
        return guard_run.main(["guard_run.py", str(script), "hook"], read)
    finally:
        os.close(read)


def call(tool: str, path: Path) -> dict[str, object]:
    return {"hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": {"file_path": str(path)}}


def test_a_crashed_guard_lets_only_the_repair_of_the_checks_through(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    guard = tmp_path / "guard.py"
    guard.write_text(BROKEN, encoding="utf-8")
    assert run(guard, call("Edit", guard_run.CHECKS / "parsing.py"), monkeypatch) == 0
    assert run(guard, call("Read", guard_run.CHECKS / "tests" / "x.py"), monkeypatch) == 0
    assert run(guard, call("Edit", tmp_path / "x.py"), monkeypatch) == 2
    assert run(guard, call("Edit", guard_run.CHECKS / ".coveragerc"), monkeypatch) == 2
    assert run(guard, {"hook_event_name": "PreToolUse", "tool_name": "Bash"}, monkeypatch) == 2
    assert "the guard guard.py crashed" in capsys.readouterr().err


def test_a_crash_on_another_event_goes_on_as_before(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    guard = tmp_path / "guard.py"
    guard.write_text(BROKEN, encoding="utf-8")
    with pytest.raises(NameError, match="'re' is not defined"):
        run(guard, {"hook_event_name": "Stop"}, monkeypatch)


def test_a_working_guard_gets_its_arguments_the_event_and_its_exit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    guard = tmp_path / "guard.py"
    guard.write_text("import sys\nprint(sys.argv[1:], sys.stdin.read())\nsys.exit(3)\n", encoding="utf-8")
    with pytest.raises(SystemExit) as stop:
        run(guard, {"tool_name": "Bash"}, monkeypatch)
    assert stop.value.code == 3
    assert capsys.readouterr().out == '[\'hook\'] {"tool_name": "Bash"}\n'
    guard.write_text("x = 1\n", encoding="utf-8")
    assert run(guard, {}, monkeypatch) == 0


def test_a_field_is_read_from_the_json_text() -> None:
    assert guard_run.field('{"a" : "x\\"y", "b": 1}', "a") == 'x"y'
    assert guard_run.field('{"b": 1}', "b") == ""
    assert guard_run.field('{"b" 1}', "b") == ""
    assert guard_run.field("{}", "a") == ""
    assert guard_run.field('{"a": "cut', "a") == "cut"
