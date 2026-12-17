# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Remove an agent's worktree once everything it changed is already in origin/main, and keep it otherwise.

A worker hands its changes back uncommitted; the main session brings them into the main copy, runs the gate,
commits and pushes. Then the worktree holds work git calls uncommitted, so neither git nor Claude Code's
`worktree_remove.sh` will remove it, and the sandbox keeps `.git/worktrees` read-only. This command runs outside the
sandbox by its exact form (`.claude/settings.json` → `sandbox.excludedCommands`) from the repository's root, takes a
worktree's name only (its folder is always `.claude/worktrees/<name>`), fetches origin, and removes the worktree and
its branch only when every file it changed since it left origin/main (in its commits, uncommitted, or new and not
ignored) has the same content in origin/main, and every file it deleted is gone there too. The main session often
changes a worker's patch before its commit (a red gate, another task's change) and later commits change the same
files, so the commit that brought the work may be named: a file origin/main does not hold as it is then counts as
landed when that commit, which origin/main must hold, changed it. Anything else keeps the worktree and names the
files not in origin/main yet. A locked worktree is kept: an agent may still be working in it. Ignored
files (installed packages, caches) are no reason to keep one: `bash scripts/setup.sh` makes them again.

The worktree's folder is the sandboxed agent's to write, so nothing in it chooses what runs here: its `.git` file is
never read (the worktree's git folder is the one under the main copy's `.git/worktrees` that points back at it, and
the common folder is set to the main copy's `.git`), and git only lists trees, the index and untracked names. The
files' content is hashed here, as git hashes a blob, so no filter, textconv or external diff of the worktree's
`.gitattributes` ever runs.

    .venv/bin/python scripts/checks/worktree_done.py <name> [<commit that brought its work>]
"""

from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
from pathlib import Path

from repo import ROOT
from tasks_board import TIMEOUT

WORKTREES = Path(".claude/worktrees")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*")
TARGET = "origin/main"
SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=", "-c", "core.attributesFile=/dev/null"]
KEPT = ("HOME", "PATH", "USER", "LANG", "LC_ALL", "TMPDIR", "SSH_AUTH_SOCK")
SHOWN = 10  # files named when a worktree is kept
LINK, GITLINK = "120000", "160000"


class GitError(Exception):
    """A git call that failed, with what git said."""


def git(root: Path, *args: str, place: tuple[Path, Path] | None = None) -> bytes:
    """What git printed, run on the main copy or, with `place` (git folder, work tree), on a worktree."""
    env = {name: os.environ[name] for name in KEPT if name in os.environ}
    env |= {"GIT_CONFIG_NOSYSTEM": "1", "GIT_ATTR_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0"}
    where = ["-C", str(root)]
    if place is not None:
        env["GIT_COMMON_DIR"] = str(root / ".git")
        where = [f"--git-dir={place[0]}", f"--work-tree={place[1]}", "-C", str(place[1])]
    call = ["git", *SAFE, *where, *args]
    try:
        done = subprocess.run(call, capture_output=True, check=False, timeout=TIMEOUT, env=env)  # noqa: S603
    except subprocess.TimeoutExpired as error:
        raise GitError(f"git {args[0]} did not answer within {error.timeout:.0f} s") from error
    if done.returncode != 0:
        raise GitError(f"git {args[0]} failed: {done.stderr.decode(errors='replace').strip()}")
    return bytes(done.stdout)


def listed(root: Path, place: Path) -> tuple[str, bool] | None:
    """The branch of the worktree at `place` and whether it is locked, or None when git has no such worktree."""
    for block in git(root, "worktree", "list", "--porcelain").decode().split("\n\n"):
        lines = block.splitlines()
        if lines and Path(lines[0].removeprefix("worktree ")).resolve() == place.resolve():
            branch = next((line.removeprefix("branch refs/heads/") for line in lines if line.startswith("branch ")), "")
            return branch, any(line == "locked" or line.startswith("locked ") for line in lines)
    return None


def git_folder(root: Path, place: Path) -> Path | None:
    """The worktree's git folder under the main copy's `.git/worktrees`: the one whose `gitdir` names `place`."""
    for folder in sorted((root / ".git/worktrees").iterdir()):
        pointer = folder / "gitdir"
        if pointer.is_file() and Path(pointer.read_text().strip()).resolve() == (place / ".git").resolve():
            return folder
    return None


def tree(root: Path, commit: str, place: tuple[Path, Path] | None = None) -> dict[str, tuple[str, str]]:
    """Every file of the commit's tree: its path, mode and object id."""
    files: dict[str, tuple[str, str]] = {}
    for entry in git(root, "ls-tree", "-r", "-z", commit, place=place).decode().split("\0"):
        if entry:
            meta, path = entry.split("\t", 1)
            mode, _, object_id = meta.split(" ")
            files[path] = (mode, object_id)
    return files


def on_disk(work: Path, path: str, object_format: str) -> tuple[str, str] | None:
    """The file at `path` as git would store it (its mode and blob id), hashed here; None when it is not there."""
    file = work / path
    if file.is_symlink():
        mode, content = LINK, str(file.readlink()).encode()
    elif file.is_file():
        mode, content = ("100755" if os.access(file, os.X_OK) else "100644"), file.read_bytes()
    else:
        return None
    digest = hashlib.new(object_format, f"blob {len(content)}\0".encode() + content)
    return mode, digest.hexdigest()


def vouched(root: Path, landed: str | None) -> set[str]:
    """The paths the commit that brought the work changed; it must be in origin/main. None vouches for nothing."""
    if landed is None:
        return set()
    try:
        sha = git(root, "rev-parse", "--verify", "--end-of-options", f"{landed}^{{commit}}").decode().strip()
    except GitError as error:
        raise GitError(f"{landed} is not a commit") from error
    try:
        git(root, "merge-base", "--is-ancestor", sha, TARGET)
    except GitError as error:
        raise GitError(f"{landed} is not in {TARGET}") from error
    names = git(root, "diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "--root", sha).decode()
    return {name for name in names.split("\0") if name}


def not_landed(root: Path, place: tuple[Path, Path], landed: str | None = None) -> list[str]:
    """Every path the worktree changed since it left origin/main that origin/main does not hold as it is, and that
    the commit `landed` (which brought the work, with the main session's fixes) did not change."""
    object_format = git(root, "rev-parse", "--show-object-format").decode().strip()
    base = git(root, "merge-base", "HEAD", TARGET, place=place).decode().strip()
    before, after = tree(root, base, place), tree(root, TARGET)
    brought = vouched(root, landed)
    names = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard", place=place).decode()
    missing = []
    for path in sorted(set(before) | {name for name in names.split("\0") if name}):
        if before.get(path, ("", ""))[0] == GITLINK:
            continue
        now = on_disk(place[1], path, object_format)
        if now not in (before.get(path), after.get(path)) and path not in brought:
            missing.append(path)
    return missing


def check(root: Path, name: str, landed: str | None = None) -> tuple[Path, str]:
    """The worktree's folder and branch once it may be removed; raises GitError saying why it may not."""
    place = root / WORKTREES / name
    found = listed(root, place) if NAME.fullmatch(name) else None
    folder = git_folder(root, place) if found is not None else None
    if found is None or folder is None:
        raise GitError(f"{name!r} is not a worktree under {WORKTREES}")
    branch, locked = found
    if locked:
        raise GitError(f"{place} is locked (an agent may still work in it)")
    git(root, "fetch", "-q", "origin")
    missing = not_landed(root, (folder, place), landed)
    if missing:
        more = f" and {len(missing) - SHOWN} more" if len(missing) > SHOWN else ""
        raise GitError(f"not in {TARGET} yet: {', '.join(missing[:SHOWN])}{more}")
    return place, branch


def remove(root: Path, name: str, landed: str | None = None) -> int:
    """Remove the worktree `name` and its branch when its changes are all in origin/main; exit 1, saying why, if not."""
    try:
        place, branch = check(root, name, landed)
        git(root, "worktree", "remove", "--force", str(place))
        if branch:
            git(root, "branch", "-D", branch)
    except GitError as error:
        print(f"worktree done: {error}; kept", file=sys.stderr)
        return 1
    print(f"Worktree {name} removed with its branch {branch}: everything it changed is in {TARGET}.")
    return 0


def main() -> int:
    match sys.argv[1:]:
        case [name]:
            return remove(ROOT, name)
        case [name, landed]:
            return remove(ROOT, name, landed)
        case _:
            print("usage: .venv/bin/python scripts/checks/worktree_done.py <name> [<commit>]", file=sys.stderr)
            return 1


if __name__ == "__main__":
    sys.exit(main())
