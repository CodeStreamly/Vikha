"""What the tests of the repository checks share: a throwaway git repository."""

from __future__ import annotations

import subprocess
from pathlib import Path


def run_git(repo: Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid", *args],
        cwd=repo,
        capture_output=True,
        check=True,
        text=True,
    )
    return done.stdout.strip()


def new_repo(where: Path) -> Path:
    """A repository with one commit: a.txt, and a .gitignore that leaves out ignored/."""
    where.mkdir(parents=True, exist_ok=True)
    run_git(where, "init", "-q", "-b", "main")
    (where / "a.txt").write_text("one\n")
    (where / ".gitignore").write_text("ignored/\n")
    run_git(where, "add", "--all")
    run_git(where, "commit", "-q", "-m", "first")
    return where.resolve()
