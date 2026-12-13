"""A hook of ours that the shared core replaces may leave `.claude/settings.json`: no weakening, when the core's hook of
the same name is on in `.claude/agents-core.toml` (a change the owner approves) and the name is a known twin."""

from __future__ import annotations

import config_rules

HOOK = '"$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py" "$CLAUDE_PROJECT_DIR/scripts/checks/{name}.py" hook'
CORE_ON = "[git_guard]\nhooks_paths = ['.githooks']\n"


def settings(command: str) -> str:
    """A settings file with one Bash hook running the command."""
    escaped = command.replace('"', '\\"')
    return f'{{"hooks": {{"PreToolUse": [{{"matcher": "Bash", "hooks": [{{"command": "{escaped}"}}]}}]}}}}'


def test_a_twin_replaced_by_the_core_is_no_weakening() -> None:
    before = settings(f"python {HOOK.format(name='git_guard')}")
    assert config_rules.hooks(before, '{"hooks": {}}', core=CORE_ON) == []


def test_a_twin_whose_core_section_is_off_is_a_weakening() -> None:
    before = settings(f"python {HOOK.format(name='git_guard')}")
    found = config_rules.hooks(before, '{"hooks": {}}', core="[questions]\n")
    assert found == [
        f"removes the hook PreToolUse Bash: python {HOOK.format(name='git_guard')}".replace(config_rules.LAUNCHER, "")
    ]


def test_a_hook_the_core_does_not_replace_is_a_weakening() -> None:
    before = settings(f"python {HOOK.format(name='shell_guard')}")
    found = config_rules.hooks(before, '{"hooks": {}}', core="[shell_guard]\n")
    assert len(found) == 1
    assert "shell_guard.py" in found[0]


def test_a_twin_name_outside_the_checks_folder_is_a_weakening() -> None:
    before = settings('python "/x/git_guard.py" hook')
    assert config_rules.hooks(before, '{"hooks": {}}', core=CORE_ON) == [
        'removes the hook PreToolUse Bash: python "/x/git_guard.py" hook'
    ]


def test_a_commented_section_turns_nothing_on() -> None:
    before = settings(f"python {HOOK.format(name='git_guard')}")
    assert len(config_rules.hooks(before, '{"hooks": {}}', core="# [git_guard]\n")) == 1
