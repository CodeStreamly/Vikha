# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the worktrees share: a main copy whose origin is a bare repository beside it, and one agent
worktree `agent-1` on its own branch, as Claude Code makes one; the main copy's pushes; and a worktree script run as
Claude Code's hook."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import worktree_done
from gitrepo import new_repo, run_git, write_file
from repo import ROOT

NAME = "agent-1"


def removed(root: Path, place: Path, *landed: str) -> tuple[int, bool, str]:
    """What removing the worktree with these commits named gives: the exit code, whether its folder is still there
    and what is left of its branch."""
    code = worktree_done.remove(root, NAME, *landed)
    return code, place.exists(), run_git(root, "branch", "--list", f"worktree-{NAME}")


def make_copies(tmp_path: Path) -> tuple[Path, Path]:
    """The main copy with main pushed to its origin, and the agent's worktree under .claude/worktrees."""
    root = new_repo(tmp_path / "main")
    origin = tmp_path / "origin.git"
    run_git(tmp_path, "init", "-q", "--bare", "-b", "main", str(origin))
    run_git(root, "remote", "add", "origin", str(origin))
    run_git(root, "push", "-q", "origin", "main")
    place = root / ".claude/worktrees" / NAME
    run_git(root, "worktree", "add", "-q", "-b", f"worktree-{NAME}", str(place), "main")
    return root, place


def land(root: Path, files: dict[str, str | None]) -> str:
    """The main copy writes (or, for None, deletes) these files, commits and pushes them to origin/main; the commit."""
    for name, text in files.items():
        if text is None:
            run_git(root, "rm", "-q", name)
        else:
            write_file(root, name, text)
    run_git(root, "add", "--all")
    run_git(root, "commit", "-q", "-m", "landed")
    run_git(root, "push", "-q", "origin", "main")
    return run_git(root, "rev-parse", "HEAD").strip()


def run_hook(script: str, event: dict[str, str], project: Path) -> subprocess.CompletedProcess[str]:
    """A worktree script as Claude Code runs it for the project: the event on stdin, in the session's folder (`cwd`)."""
    call, env = ["bash", str(ROOT / "scripts" / script)], {**os.environ, "CLAUDE_PROJECT_DIR": str(project)}
    said, folder = json.dumps(event), event["cwd"]
    return subprocess.run(call, input=said, cwd=folder, env=env, capture_output=True, text=True, check=False)
