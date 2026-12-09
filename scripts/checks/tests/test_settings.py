"""The hooks of `.claude/settings.json` fail closed: without the repository's Python they refuse, never fall back."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import TypedDict

import pytest
from guarded import APPROVALS, GUARDS
from pydantic import TypeAdapter
from repo import ROOT


class Hook(TypedDict):
    command: str


class Group(TypedDict):
    hooks: list[Hook]


class Settings(TypedDict):
    hooks: dict[str, list[Group]]


SETTINGS = TypeAdapter(Settings)
HARMLESS = '{"session_id": "s", "tool_name": "Read", "tool_input": {"file_path": "README.md"}}'


def hook_commands() -> list[str]:
    settings = SETTINGS.validate_json((ROOT / ".claude/settings.json").read_text(encoding="utf-8"))
    return [hook["command"] for groups in settings["hooks"].values() for group in groups for hook in group["hooks"]]


def run(command: str, project: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["/bin/sh", "-c", command],
        input=HARMLESS,
        env={"CLAUDE_PROJECT_DIR": str(project), "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )


def test_every_hook_runs_on_the_repository_python_only() -> None:
    commands = hook_commands()
    assert len(commands) == 10
    assert all('/.venv/bin/python"' in c and "p=python3" not in c and "exit 2" in c for c in commands)


@pytest.mark.parametrize("command", hook_commands())
def test_a_hook_without_the_repository_python_refuses(command: str, tmp_path: Path) -> None:
    done = run(command, tmp_path)
    assert done.returncode == 2
    assert "run bash scripts/setup.sh" in done.stderr


@pytest.mark.parametrize("command", hook_commands())
def test_a_hook_with_it_answers_a_harmless_call(command: str) -> None:
    done = run(command, ROOT)
    assert (done.returncode, done.stdout) == (0, "")


class Permissions(TypedDict):
    deny: list[str]
    ask: list[str]


class Guarded(TypedDict):
    permissions: Permissions


def test_the_permissions_deny_the_approvals_and_ask_before_every_guard() -> None:
    permissions = TypeAdapter(Guarded).validate_json((ROOT / ".claude/settings.json").read_bytes())["permissions"]
    rules = {f"Edit({glob if glob.startswith('**') else '/' + glob})" for glob in GUARDS}
    assert set(permissions["deny"]) == {f"{tool}(/{APPROVALS})" for tool in ("Edit", "Write")}
    assert sorted(rules - set(permissions["ask"])) == []
    assert "Edit(/.claude/settings.local.json)" in permissions["ask"]
