"""The git guard: no command skips git's hooks (`--no-verify`, `commit -n`, another hooks folder, a skip switch)."""

from __future__ import annotations

import io
import json

import git_guard as guard
import pytest
from hookcalls import call, reason_of, write


@pytest.mark.parametrize(
    ("command", "named"),
    [
        ('git commit --no-verify -m "feat(VK-18): x"', "--no-verify"),
        ("git push --no-verify origin main", "--no-verify"),
        ("git merge --no-verify topic", "--no-verify"),
        ('git commit -n -m "feat(VK-18): x"', "commit -n"),
        ('git commit -nm "feat(VK-18): x"', "commit -n"),
        ('git add -A && git commit -an -m "x"', "commit -n"),
        ('git commit -S -n -m "x"', "commit -n"),
        ("git -c core.hooksPath=/dev/null commit -m x", "core.hooksPath"),
        ("git -c core.hookspath=x push", "core.hooksPath"),
        ("git config core.hooksPath /tmp/none", "core.hooksPath"),
        ("git config --unset core.hooksPath", "core.hooksPath"),
        ('HUSKY=0 git commit -m "x"', "HUSKY=0"),
        ("export HUSKY_SKIP_HOOKS=1; git commit -m x", "HUSKY_SKIP_HOOKS"),
        ("SKIP_HOOKS=1 git push", "SKIP_HOOKS"),
        ("git commit --no-hooks -m x", "--no-verify"),
        ("git commit --no-verify -m 'unclosed", "--no-verify"),
    ],
)
def test_a_command_that_skips_the_hooks_is_refused(command: str, named: str) -> None:
    assert named in reason_of(guard.decide(call("Bash", command=command)))


@pytest.mark.parametrize(
    "command",
    [
        'git commit -m "feat(VK-18): strict types"',
        'git commit -m "fix(VK-18): the -n flag is refused"',
        "git commit --message -n",
        "git commit -am 'x'",
        "git commit notes.md -m x",
        "git commit -F msg.txt",
        "git commit -C HEAD -m x",
        "git log -n 5",
        "git push origin main",
        "git config core.hooksPath .githooks",
        "git config --get core.hooksPath",
        "git config user.name Test",
        "echo --no-verify",
        "ls -n",
        "",
    ],
)
def test_other_commands_pass(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is None


APPROVALS_WRITTEN = [
    "echo '{}' > .claude/approved-weakenings.json",
    "cat x >> .claude/approved-weakenings.json",
    "sed -i '' 's/a/b/' .claude/approved-weakenings.json",
    "python3 -c \"open('.claude/approved-weakenings.json', 'w')\"",
    "cp mine.json .claude/approved-weakenings.json",
    "git checkout HEAD -- .claude/approved-weakenings.json",
    "tee .claude/approved-weakenings.json < x",
    "ls && mv x .claude/approved-weakenings.json",
]
APPROVALS_READ = [
    "cat .claude/approved-weakenings.json",
    "jq .approved .claude/approved-weakenings.json",
    "git diff .claude/approved-weakenings.json",
    "git log -p -- .claude/approved-weakenings.json",
    "grep -c file .claude/approved-weakenings.json",
]


@pytest.mark.parametrize("command", APPROVALS_WRITTEN + APPROVALS_READ)
def test_the_owners_approvals_are_read_only(command: str) -> None:
    answer = guard.decide(call("Bash", command=command))
    if command in APPROVALS_READ:
        assert answer is None
    else:
        assert "only he writes it" in reason_of(answer)


def test_other_tools_pass() -> None:
    assert guard.decide(write("a.sh", "git commit --no-verify")) is None
    assert guard.decide({"tool_name": "Bash", "tool_input": {"command": 1}}) is None


def test_the_hook_prints_the_deny(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(call("Bash", command="git commit -n -m x"))))
    assert guard.main(["git_guard.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
