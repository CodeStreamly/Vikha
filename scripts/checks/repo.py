# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What every repository check shares: where the repository is, and how a check reports."""

from __future__ import annotations

import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

from parsing import decode

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path.home() / ".cache" / "vikha"  # what the hooks keep between calls: verdicts, what was already said


def report(findings: list[str], summary: str) -> int:
    """Each finding on stderr, the summary on stdout; the exit code is 1 when anything was found."""
    for line in findings:
        print(line, file=sys.stderr)
    print(summary)
    return 1 if findings else 0


MIN_FILES = 50  # fewer means the file list is wrong, not that the repository is clean


def repository_files() -> list[Path]:
    """Every file git tracks or would track (untracked files that are not ignored)."""
    out = subprocess.run(
        ["git", "ls-files", "-co", "--exclude-standard", "-z"],  # noqa: S607 - git from PATH, fixed arguments
        cwd=ROOT,
        capture_output=True,
        check=True,
    ).stdout
    return [ROOT / name for name in out.decode().split("\0") if name]


def text_of(path: Path) -> str | None:
    """The file as UTF-8 text; None for binary files, submodules and files deleted since `git ls-files`."""
    if not path.is_file():
        return None
    text = decode(path.read_bytes())
    return text if isinstance(text, str) else None


def scan(findings: Callable[[Path], list[str]], what: str) -> int:
    """Run `findings` over the whole tree and report; a tree too small to be this repository fails."""
    files = repository_files()
    if len(files) < MIN_FILES:
        print(f"Only {len(files)} files listed: the check reads the wrong tree", file=sys.stderr)
        return 1
    found = [line for f in files for line in findings(f)]
    return report(found, f"{len(files)} files, {len(found)} {what}")


def git(root: Path, *args: str) -> str:
    """git's answer in `root`, or "" when git cannot say (no repository, no commit yet)."""
    done = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=False)  # noqa: S603,S607
    return done.stdout.strip() if done.returncode == 0 else ""
