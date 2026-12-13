"""The hooks of `.claude/settings.json` fail closed: without the repository's Python they refuse, never fall back."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import NotRequired, TypedDict

import pytest
from guarded import APPROVALS, GUARDS
from parsing import firsts
from pydantic import TypeAdapter
from repo import ROOT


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


def test_the_task_tools_are_on_for_the_shared_task_gate() -> None:
    settings = (ROOT / ".claude/settings.json").read_text(encoding="utf-8")
    assert '"CLAUDE_CODE_ENABLE_TODO_TOOLS": "1"' in settings
    assert '"agents-core@agents-local": true' in settings  # its task_gate and keep_going hold the list
    assert "[tasks]" in (ROOT / ".claude/agents-core.toml").read_text(encoding="utf-8")


def test_a_guard_that_crashes_or_times_out_blocks_the_call() -> None:
    # onFailure exists for command, http and mcp_tool hooks only (docs: hooks, block the action when a hook fails)
    guards = [hook for event, hook in every_hook() if event == "PreToolUse" and hook["type"] == "command"]
    assert len(guards) == 11  # the task gate, docs_first, git_guard and weakened_tests are agents-core's now
    assert all(hook.get("onFailure") == "block" for hook in guards)


def test_every_python_hook_runs_through_the_launcher_that_keeps_the_repair_open() -> None:
    scripts = [
        str(hook.get("command", "")) for _, hook in every_hook() if "/scripts/checks/" in str(hook.get("command"))
    ]
    assert len(scripts) == 16  # task_gate, keep_going, compact, handoff, docs_first, memory, git_guard, git_state,
    # pr_review and weakened_tests are agents-core's now
    twins = (
        r"(task_gate|keep_going|compact_state|handoff|ask_parts|memory_hint|docs_read|claude_docs|git_guard|git_state"
        r"|pr_review|weakened_tests)\.py"
    )
    assert [c for c in scripts if re.search(twins, c)] == []
    assert [c for c in scripts if re.search(r'session_facts\.py" (migration|context7)', c)] == []
    assert all('exec "$p" "$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py" "' in command for command in scripts)


def test_the_prompt_hooks_judge_the_answer_and_the_owners_questions_by_meaning() -> None:
    prompts = [(event, hook) for event, hook in every_hook() if hook["type"] == "prompt"]
    assert [event for event, _ in prompts] == ["PreToolUse", "Stop"]
    asks, answer = prompts[0][1], str(prompts[1][1].get("prompt", ""))
    assert "$ARGUMENTS" in answer
    assert "If stop_hook_active is true" in answer
    assert "in any language; never by keywords" in answer
    assert "fails common sense" in answer
    assert asks.get("continueOnBlock") is True  # the agent asks again instead of the turn ending
    assert "a choice without a choice" in str(asks.get("prompt", ""))
    assert "in any language; never by keywords" in str(asks.get("prompt", ""))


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
    assert len(commands) == 16
    assert all('/.venv/bin/python"' in c and "p=python3" not in c and "exit 2" in c for c in commands)


@pytest.mark.parametrize("command", hook_commands())
def test_a_hook_without_the_repository_python_refuses(command: str, tmp_path: Path) -> None:
    done = run(command, tmp_path)
    assert done.returncode == 2
    assert "run bash scripts/setup.sh" in done.stderr


SPEAK_ALWAYS = (  # their events always get an answer
    'session_facts.py" start',
    'defect_nudge.py" hook',
)


@pytest.mark.parametrize("command", [c for c in hook_commands() if not c.endswith(SPEAK_ALWAYS)])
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
    assert set(permissions["deny"]) == {f"Edit(/{APPROVALS})"}  # Edit(path) covers Write and NotebookEdit too
    lifted = {"Edit(/scripts/checks/*.py)"}  # the owner's own edit: the hooks' code no longer asks him, the rest does
    assert sorted(rules - set(permissions["ask"])) == sorted(lifted)
    assert "Edit(/.claude/settings.local.json)" in permissions["ask"]


def test_every_hook_script_is_measured_by_coverage() -> None:
    config = (ROOT / "scripts/checks/.coveragerc").read_text(encoding="utf-8")
    source = next(line for line in config.splitlines() if line.startswith("source = "))
    measured = set(source.removeprefix("source = ").split(", "))
    scripts = {name for c in hook_commands() for name in firsts(re.compile(r"scripts/checks/(\w+)\.py"), c)}
    assert len(scripts) >= 15
    assert sorted(scripts - measured) == []


def test_the_agent_hook_looks_for_stale_twins_only_after_a_rule_changes() -> None:
    agents = [(event, hook) for event, hook in every_hook() if hook["type"] == "agent"]
    assert [event for event, _ in agents] == ["Stop"]
    text = agents[0][1].get("prompt", "")
    assert "If stop_hook_active is true" in text
    assert "with no tool calls" in text
    assert "a twin left stale" in text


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
