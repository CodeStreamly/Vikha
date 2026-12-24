# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Hands every session the repository's state read now: the time, the branch and HEAD, the changes, the commits ahead.

A summary after a compaction, or memory after a resume, says what the repository was; this SessionStart hook
(`.claude/settings.json`, every source: startup, resume, clear, compact) says what it is, as plain facts. It only
reads git; outside a repository, or when git does not answer, it adds nothing.

    python scripts/checks/session_facts.py      the SessionStart event on stdin
"""

from __future__ import annotations

import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from git_copies import CopyError, copy_of
from owner_words import text_of
from parsing import Unparsed, context, parse_json, stdin_text

LISTED = 20
TIMEOUT = 5


def git(root: Path, *args: str) -> tuple[bool, str]:
    """Whether git answered in the copy at `root`, its folders told (`git_copies.py`), and what it said (its output,
    else why it did not)."""
    call = ["git", "--no-optional-locks", *args]  # git from PATH with fixed arguments; never takes the index lock
    try:
        env = copy_of(root).environment()
        done = subprocess.run(call, cwd=root, capture_output=True, check=False, text=True, timeout=TIMEOUT, env=env)  # noqa: S603
    except (CopyError, OSError, subprocess.TimeoutExpired) as error:
        return False, f"git did not run: {error}"
    return done.returncode == 0, (done.stdout if done.returncode == 0 else done.stderr).rstrip()


def head(root: Path) -> str:
    """`<short hash> <subject>` of HEAD, "" when git does not answer."""
    answered, said = git(root, "log", "-1", "--format=%h %s")
    return said if answered else ""


def changes(root: Path) -> str:
    """`git status --short`, "" when git does not answer."""
    answered, said = git(root, "status", "--short", "--ignore-submodules=all")
    return said if answered else ""


def listed(title: str, lines: list[str]) -> str:
    """A fact with its list: the count in the title, the first lines, and how many more there are."""
    more = [f"  ... and {len(lines) - LISTED} more"] if len(lines) > LISTED else []
    return "\n".join([f"- {title} ({len(lines)}):", *(f"  {line}" for line in lines[:LISTED]), *more])


def ahead(root: Path) -> str:
    """The commits not on `origin/main` as of the last fetch, "" when there is no `origin/main`."""
    answered, said = git(root, "log", "--format=%h %s", "origin/main..HEAD")
    if not answered:
        return ""
    commits = said.splitlines()
    if not commits:
        return "- No commits beyond origin/main as of the last fetch."
    return listed("Commits not on origin/main as of the last fetch", commits)


def facts(root: Path, source: str, now: datetime) -> str:
    """The repository's state as plain facts, "" outside a repository."""
    top = head(root)
    if not top:
        return ""
    _, branch = git(root, "branch", "--show-current")
    where = f"Branch {branch}, HEAD" if branch else "Detached HEAD"
    changed = changes(root).splitlines()
    lines = [
        f"Facts of the repository, read at {now:%Y-%m-%d %H:%M %Z} as this session started ({source}):",
        f"- {where} {top}.",
        listed("Changed and not committed", changed) if changed else "- Nothing changed and not committed.",
    ]
    return "\n".join([*lines, ahead(root)]).rstrip("\n")


def main(event_text: str, project: str, now: datetime) -> str:
    """The hook's answer to a SessionStart event, "" when there are no facts to hand."""
    event = parse_json(event_text)
    folder = project or text_of(event, "cwd")
    if isinstance(event, Unparsed) or text_of(event, "hook_event_name") != "SessionStart" or not folder:
        return ""
    text = facts(Path(folder), text_of(event, "source"), now)
    return context("SessionStart", text) if text else ""


if __name__ == "__main__":
    sys.stdout.write(main(stdin_text(), os.environ.get("CLAUDE_PROJECT_DIR", ""), datetime.now().astimezone()))
