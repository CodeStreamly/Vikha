# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Bring the designer's clone up to its origin, so a new design system version is taken from git (design/).

The clone is `~/Projects/CodeStreamly/Vikha-Design`, fixed here: this script runs outside Claude Code's sandbox (a
`git -C` call always stays in it, and the sandbox cannot reach GitHub), by its exact command
(`.claude/settings.json` → `sandbox.excludedCommands`) from the repository's root, so nothing the sandboxed agent can
set (the environment, a file it may write) chooses where git runs. The clone's origin must be the design repository
on GitHub, written as one of `ORIGINS`, and its own config may hold only what a plain clone's holds (`PLAIN`); git
runs without the clone's hooks, without fsmonitor, without the `ext` transport, without the system's config and with
none of the caller's GIT_* variables (`KEPT`), so nothing in the clone or the environment can run a program here.
It fetches every branch (Design may publish a version before its branch is merged), then fast-forwards; a clone with
commits of its own is left for a person, never merged.

    .venv/bin/python scripts/checks/design_pull.py
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

from program_run import TIMEOUT

ORIGINS = frozenset(
    {
        "https://github.com/CodeStreamly/Vikha-design",
        "https://github.com/CodeStreamly/Vikha-design.git",
        "git@github.com:CodeStreamly/Vikha-design.git",
        "ssh://git@github.com/CodeStreamly/Vikha-design.git",
    }
)
SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=", "-c", "protocol.ext.allow=never"]
# What the clone's own config may hold; any other key (core.sshCommand, credential.*, url.*, include.*...) is refused.
# core.hooksPath is the design repository's own setup, and `SAFE` overrides it, so no hook of the clone runs here.
# vikha.person is the person its agent signs changes in Vikha as: a word git itself never reads.
PLAIN = re.compile(
    r"core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|hookspath)"
    r"|remote\.origin\.(url|fetch)|branch\..+\.(remote|merge)|vikha\.person"
)
# The environment git gets: the user's home, path and locale, and the SSH agent; never a GIT_* variable of the caller.
KEPT = ("HOME", "PATH", "USER", "LANG", "LC_ALL", "TMPDIR", "SSH_AUTH_SOCK")


def clone_path() -> Path:
    """Where the designer's clone is: the folder `design/only-the-design-system-draws.md` names, in the home folder."""
    return Path.home() / "Projects/CodeStreamly/Vikha-Design"


def git(clone: Path, *args: str) -> tuple[bool, str]:
    """Whether git, told the clone's own folders, succeeded there, and what it said (its output, else its error)."""
    kept = {name: os.environ[name] for name in KEPT if name in os.environ}
    told = {"GIT_DIR": str(clone / ".git"), "GIT_COMMON_DIR": str(clone / ".git"), "GIT_WORK_TREE": str(clone)}
    env = kept | told | {"GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0"}
    call = ["git", *SAFE, "-C", str(clone), *args]
    try:
        done = subprocess.run(call, capture_output=True, check=False, text=True, timeout=TIMEOUT, env=env)  # noqa: S603
    except subprocess.TimeoutExpired as error:
        return False, f"git did not answer within {error.timeout:.0f} s"
    return done.returncode == 0, (done.stdout if done.returncode == 0 else done.stderr).strip()


def refusal(clone: Path) -> str | None:
    """Why git must not run in this folder (no clone, another origin, a config beyond a plain clone's), else None."""
    if (clone / ".git").is_file() or (clone / ".git/commondir").exists():
        return f"{clone} is left alone: its git folder names another one"
    found, url = git(clone, "config", "--get", "remote.origin.url")
    if not clone.is_dir() or not found:
        return f"no clone of the design repository at {clone}"
    if url not in ORIGINS:
        return f"the origin of {clone} ({url}) is not the design repository"
    _, local = git(clone, "config", "--local", "--name-only", "--list")
    foreign = [key for key in local.splitlines() if not PLAIN.fullmatch(key)]
    if foreign:
        return f"{clone} is left alone: its config sets {foreign[0]}, which is not a plain clone's"
    return None


def pull(clone: Path) -> int:
    """Fetch the clone's origin and fast-forward it; exit 1, saying why, when it cannot be done."""
    refused = refusal(clone)
    if refused is not None:
        print(f"design pull: {refused}", file=sys.stderr)
        return 1
    steps = [
        ["fetch", "--no-recurse-submodules", "--prune", "origin"],
        ["pull", "--no-recurse-submodules", "--ff-only"],
    ]
    for step in steps:
        done, said = git(clone, *step)
        if not done:
            print(f"design pull: git {step[0]} {step[-1]} failed: {said}", file=sys.stderr)
            return 1
    _, head = git(clone, "rev-parse", "HEAD")
    print(f"Design clone {clone} at {head[:12]}, with every branch of its origin fetched.")
    return 0


def main() -> int:
    return pull(clone_path())


if __name__ == "__main__":
    sys.exit(main())
