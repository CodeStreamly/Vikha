# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The sandbox exit guard: a command on the sandbox's exclusion list runs only from the repository's root."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import sandbox_exit_guard as guard
from parsing import Json

SETTINGS: Json = {
    "sandbox": {
        "excludedCommands": ["bash scripts/quality.sh", "bash scripts/quality.sh *", "gh issue *", 7],
    }
}


def root_of(tmp_path: Path, settings: Json = SETTINGS) -> Path:
    root = tmp_path / "repo"
    (root / ".claude").mkdir(parents=True)
    (root / ".claude/settings.json").write_text(json.dumps(settings), encoding="utf-8")
    return root


def event(command: str, cwd: Path | None) -> dict[str, Json]:
    found: dict[str, Json] = {"tool_name": "Bash", "tool_input": {"command": command}}
    return {**found, "cwd": str(cwd)} if cwd is not None else found


@pytest.mark.parametrize("command", ["bash scripts/quality.sh", "bash scripts/quality.sh size", "gh issue close 5"])
def test_an_excluded_command_from_the_root_passes(tmp_path: Path, command: str) -> None:
    root = root_of(tmp_path)
    assert guard.decide(event(command, root), root) is None


def test_an_excluded_command_from_another_folder_is_refused(tmp_path: Path) -> None:
    root = root_of(tmp_path)
    elsewhere = tmp_path / "fake"
    elsewhere.mkdir()
    assert guard.decide(event("bash scripts/quality.sh", elsewhere), root) == (
        f"`bash scripts/quality.sh` runs outside the sandbox, so it runs only from the repository's root ({root}); "
        "`cd` there first, in its own call"
    )
    assert guard.decide(event("  bash scripts/quality.sh  ", root / ".claude"), root) is not None
    assert guard.decide(event("gh issue list", None), root) is not None  # no folder given: not the root
    assert guard.decide(event("bash scripts/quality.sh 'a;b'", elsewhere), root) is not None  # quoted text hides none
    assert guard.decide(event('gh issue create --body "x\ny"', elsewhere), root) is not None


@pytest.mark.parametrize(
    "command", ["cd /tmp && bash scripts/quality.sh", "ls; gh issue list", "x=$(gh issue list)", "gh issue $(id)"]
)
def test_a_compound_line_that_holds_an_excluded_command_is_refused(tmp_path: Path, command: str) -> None:
    root = root_of(tmp_path)
    assert guard.decide(event(command, root), root) == (
        f"`{command}` holds a command that runs outside the sandbox; run that command alone"
    )


@pytest.mark.parametrize("command", ["bash scripts/quality.sh2", "ls", "ls && pwd", "echo 'gh issue list'"])
def test_a_command_not_on_the_list_stays_in_the_sandbox_and_passes(tmp_path: Path, command: str) -> None:
    root = root_of(tmp_path)
    assert guard.decide(event(command, tmp_path), root) is None


@pytest.mark.parametrize("settings", [[], {"sandbox": []}, {"sandbox": {"excludedCommands": "gh *"}}])
def test_settings_without_a_list_exclude_nothing(tmp_path: Path, settings: Json) -> None:
    root = root_of(tmp_path, settings)
    assert guard.decide(event("gh issue list", tmp_path), root) is None


def test_a_call_that_is_not_bash_passes(tmp_path: Path) -> None:
    root = root_of(tmp_path)
    assert guard.decide({"tool_name": "Read", "tool_input": {"file_path": "x"}}, root) is None
