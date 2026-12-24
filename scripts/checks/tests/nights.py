# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the night branches share: a home folder of the test's own, a main copy whose origin is a bare
repository beside it, one agent worktree, git's own pre-push hook in place, and pieces of work left in them.

A secret or an outside address is put together here from parts, so this file never holds one as it would be sent."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import commit_gate
import pytest
from gitrepo import run_git, write_file
from repo import ROOT
from worktrees import make_copies

DAY = "2026-12-24"
ZERO = "0" * 40
TOKEN = "ghp_" + "a1B2" * 9
OUTSIDE = "dana" + "@" + "lumen-works.io"
HOOK = """#!/bin/sh
cd '{checks}' && exec '{python}' -c '
import sys
from pathlib import Path
import push_gate
sys.exit(push_gate.main(Path("{root}"), sys.stdin.read()))'
"""


def own_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A home folder of the test's own, whose global git config names who commits; no GIT_* variable of the caller's
    and no private word list."""
    for name in [name for name in os.environ if name.startswith("GIT_")]:
        monkeypatch.delenv(name)
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "0")
    monkeypatch.delenv("VIKHA_PRIVATE_WORDS", raising=False)
    (tmp_path / "home").mkdir()
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    run_git(tmp_path, "config", "--global", "user.name", "Dev")
    run_git(tmp_path, "config", "--global", "user.email", "dev@acme.example")


def make_machine(tmp_path: Path) -> tuple[Path, Path]:
    """The main copy, pushed to its bare origin, and the agent's worktree `agent-1`; every push passes the real check."""
    root, place = make_copies(tmp_path)
    write_file(root, ".git/info/exclude", ".claude/\n.quality-reports/\n")
    hook = HOOK.format(checks=ROOT / "scripts/checks", python=sys.executable, root=root)
    write_file(root, ".git/hooks/pre-push", hook).chmod(0o755)
    return root, place


def committed(copy: Path, files: dict[str, str], message: str = "wip") -> str:
    """A commit of these files in the copy, on whatever it has checked out; its hash."""
    for name, text in files.items():
        write_file(copy, name, text)
    run_git(copy, "add", "--all")
    run_git(copy, "commit", "-q", "--allow-empty", "-m", message)
    return run_git(copy, "rev-parse", "HEAD")


def released(root: Path, files: dict[str, str]) -> None:
    """These files on the public main, by a push after a green run, as work that is finished gets there."""
    committed(root, files)
    commit_gate.record(root)
    run_git(root, "push", "-q", "origin", "main")


def branch_of(root: Path, name: str, files: dict[str, str]) -> str:
    """A local branch with one commit of these files on top of origin/main, the copy back on main after; its hash."""
    run_git(root, "checkout", "-q", "-b", name, "origin/main")
    sha = committed(root, files)
    run_git(root, "checkout", "-q", "main")
    return sha


def old_history(root: Path, count: int) -> str:
    """A chain of commits whose first has no parent, as history from before the repository went public; its tip."""
    tree = run_git(root, "rev-parse", "HEAD^{tree}")
    tip = run_git(root, "commit-tree", tree, "-m", "old 1")
    for number in range(2, count + 1):
        tip = run_git(root, "commit-tree", tree, "-p", tip, "-m", f"old {number}")
    return tip
