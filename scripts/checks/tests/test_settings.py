# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The hooks of `.claude/settings.json` fail closed: without the repository's Python they refuse, never fall back."""

from __future__ import annotations

import re
import subprocess
from fnmatch import fnmatchcase
from pathlib import Path, PurePosixPath
from typing import NotRequired, TypedDict

import commit_gate
import mutation_kept
import pytest
from guarded import APPROVALS, GUARDS
from modulegraph import modules_run
from parsing import firsts
from pydantic import TypeAdapter
from repo import ROOT, repository_files
from unsandboxed import unsandboxed


class Hook(TypedDict):
    type: str
    command: NotRequired[str]
    prompt: NotRequired[str]
    onFailure: NotRequired[str]
    continueOnBlock: NotRequired[bool]


class Group(TypedDict):
    hooks: list[Hook]


class Settings(TypedDict):
    hooks: dict[str, list[Group]]


SETTINGS = TypeAdapter(Settings)
HARMLESS = '{"session_id": "s", "tool_name": "Read", "tool_input": {"file_path": "README.md"}}'


def every_hook() -> list[tuple[str, Hook]]:
    settings = SETTINGS.validate_json((ROOT / ".claude/settings.json").read_text(encoding="utf-8"))
    return [(event, hook) for event, groups in settings["hooks"].items() for group in groups for hook in group["hooks"]]


def hook_commands() -> list[str]:
    return [
        hook.get("command", "")
        for event, hook in every_hook()
        if hook["type"] == "command" and event not in WORKTREE_EVENTS
    ]


WORKTREE_EVENTS = ("WorktreeCreate", "WorktreeRemove")  # plain bash: a new worktree has no .venv until setup.sh ran


def test_the_task_tools_are_on_and_the_list_is_shared_across_sessions() -> None:
    settings = (ROOT / ".claude/settings.json").read_text(encoding="utf-8")
    assert '"CLAUDE_CODE_ENABLE_TODO_TOOLS": "1"' in settings
    assert '"CLAUDE_CODE_TASK_LIST_ID": "vikha"' in settings


def test_a_guard_that_crashes_or_times_out_blocks_the_call() -> None:
    # onFailure exists for command, http and mcp_tool hooks only (docs: hooks, block the action when a hook fails)
    guards = [hook for event, hook in every_hook() if event == "PreToolUse" and hook["type"] == "command"]
    assert len(guards) == 7
    assert all(hook.get("onFailure") == "block" for hook in guards)


def test_every_python_hook_runs_through_the_launcher_that_keeps_the_repair_open() -> None:
    scripts = [
        str(hook.get("command", "")) for _, hook in every_hook() if "/scripts/checks/" in str(hook.get("command"))
    ]
    assert len(scripts) == 11
    assert all('exec "$p" "$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py" "' in command for command in scripts)


def run(command: str, project: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["/bin/sh", "-c", command],
        input=HARMLESS,
        env={"CLAUDE_PROJECT_DIR": str(project), "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )


def test_only_the_guards_and_the_session_hooks_are_wired() -> None:
    events = sorted({event for event, _ in every_hook()})
    assert events == ["PostToolUse", "PreCompact", "PreToolUse", "SessionStart", "WorktreeCreate", "WorktreeRemove"]
    assert [hook["type"] for _, hook in every_hook()] == ["command"] * 13


def missing_python_exit(command: str) -> int:
    """What a hook exits with when the repository's Python is missing: 2 refuses, but on PreCompact 2 would block
    the compaction itself (docs: hooks, exit code 2 behavior), so the compaction keeper lets it go on."""
    return 0 if "/compact_keep.py" in command else 2


def test_every_hook_runs_on_the_repository_python_only() -> None:
    commands = hook_commands()
    assert len(commands) == 11
    assert all('/.venv/bin/python"' in c and "p=python3" not in c for c in commands)
    assert [f"exit {missing_python_exit(c)};" in c for c in commands] == [True] * 11


@pytest.mark.parametrize("command", hook_commands())
def test_a_hook_without_the_repository_python_says_how_to_repair_it(command: str, tmp_path: Path) -> None:
    done = run(command, tmp_path)
    assert done.returncode == missing_python_exit(command)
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
    copy = {f"Edit(/Docs/Tasks/{folder}/**)" for folder in ("Backlog", "In Progress", "Done")}  # the former board's
    copy.add("Edit(/Docs/Tasks/cards.json)")  # cards.py's
    assert set(permissions["deny"]) == {f"Edit(/{APPROVALS})", *copy}  # Edit(path) covers Write and NotebookEdit too
    # the owner's own choice: under scripts/checks only a module that runs outside the sandbox asks him, by a rule of
    # its own (the test below); no rule covers the whole folder (the sandbox still keeps Bash out of it)
    lifted = {rule for rule in rules if rule.startswith("Edit(/scripts/checks/")}
    assert sorted(rules - set(permissions["ask"])) == sorted(lifted)
    assert "Edit(/.claude/settings.local.json)" in permissions["ask"]


class Filesystem(TypedDict):
    denyWrite: list[str]


class Sandbox(TypedDict):
    filesystem: Filesystem


class Sandboxed(TypedDict):
    sandbox: Sandbox


def test_the_owner_is_asked_before_an_edit_of_every_module_that_runs_outside_the_sandbox() -> None:
    found = unsandboxed(ROOT / ".claude/settings.json", ROOT / ".claude/settings.local.json")
    assert "cards" in found.scripts
    modules = modules_run(ROOT / "scripts/checks", found.scripts)
    unasked = [name for name in modules if f"Edit(/scripts/checks/{name}.py)" not in found.ask]
    assert unasked == [], f"no Edit rule in permissions.ask: {', '.join(unasked)}"


def test_no_shell_command_writes_a_guard_file() -> None:
    """The sandbox names each guard file by its path: a pattern such as `**/tsconfig*.json` would also close the
    packages' own files, which an install writes, and works on macOS only (docs: sandbox path prefixes)."""
    sandbox = TypeAdapter(Sandboxed).validate_json((ROOT / ".claude/settings.json").read_bytes())["sandbox"]
    closed = [PurePosixPath(path) for path in sandbox["filesystem"]["denyWrite"] if path.startswith("./")]
    files = [PurePosixPath(path.relative_to(ROOT).as_posix()) for path in repository_files()]
    globs = {*GUARDS, *(glob.removeprefix("**/") for glob in GUARDS)}  # `**/` also matches the root itself
    guards = [file for file in files if any(fnmatchcase(str(file), glob) for glob in globs)]
    assert PurePosixPath("apps/gantt/server/tsconfig.json") in guards
    assert [str(guard) for guard in guards if not any(guard.is_relative_to(path) for path in closed)] == []


def test_no_shell_command_writes_what_a_green_run_keeps_in_git_s_folder() -> None:
    sandbox = TypeAdapter(Sandboxed).validate_json((ROOT / ".claude/settings.json").read_bytes())["sandbox"]
    records = {f"./.git/{name}" for name in (commit_gate.SHARED, mutation_kept.RECORD)}
    assert records - set(sandbox["filesystem"]["denyWrite"]) == set()


def test_every_hook_script_is_measured_by_coverage() -> None:
    config = (ROOT / "scripts/checks/.coveragerc").read_text(encoding="utf-8")
    source = next(line for line in config.splitlines() if line.startswith("source = "))
    measured = set(source.removeprefix("source = ").split(", "))
    scripts = {name for c in hook_commands() for name in firsts(re.compile(r"scripts/checks/(\w+)\.py"), c)}
    assert sorted(scripts) == [
        "commit_gate",
        "compact_keep",
        "database_guard",
        "guard_run",
        "history_guard",
        "migration_docs_guard",
        "sandbox_exit_guard",
        "session_facts",
        "session_handover",
    ]
    assert sorted(scripts - measured) == []


def test_a_new_worktree_is_made_ready_by_setup() -> None:
    made = [hook.get("command", "") for event, hook in every_hook() if event == "WorktreeCreate"]
    assert made == ['bash "$CLAUDE_PROJECT_DIR/scripts/worktree_create.sh"']
    script = (ROOT / "scripts/worktree_create.sh").read_text(encoding="utf-8")
    assert "worktree add -b" in script
    assert "bash scripts/setup.sh" in script
    setup = (ROOT / "scripts/setup.sh").read_text(encoding="utf-8")  # worktrees share .git/config: no needless write
    assert 'if [[ "$(git config core.hooksPath || true)" != ".githooks" ]]; then' in setup
    removed = [hook.get("command", "") for event, hook in every_hook() if event == "WorktreeRemove"]
    assert removed == ['bash "$CLAUDE_PROJECT_DIR/scripts/worktree_remove.sh"']  # the pair the hooks docs ask for


def test_no_path_rule_names_a_tool_claude_code_never_matches_by_path() -> None:
    """Claude Code checks file permissions against Edit(path) and Read(path) only; Write(path), NotebookEdit(path),
    MultiEdit(path), Glob(path) and Grep(path) never match (docs: permissions, path rules that never match)."""
    permissions = TypeAdapter(Guarded).validate_json((ROOT / ".claude/settings.json").read_bytes())["permissions"]
    rules = [*permissions["deny"], *permissions["ask"]]
    never = ("Write(", "NotebookEdit(", "MultiEdit(", "Glob(", "Grep(")
    assert [rule for rule in rules if rule.startswith(never) and not rule.endswith("(*)")] == []
