# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The Seatbelt profile each stage of `scripts/quality.sh` runs under, so the code a stage checks cannot forge the gate.

A stage runs the working tree's code (its tests, its scripts) outside Claude Code's sandbox, to reach Docker and local
ports. The profile allows everything a stage did before, and denies writes to what the gate trusts after the stages:
the green record (`.quality-reports/green`), the shared ones in git's folder (the gate's, and where the long check came
to) and what configures git or runs its hooks there; the gate and the checks it runs (`scripts/quality.sh`,
`scripts/checks/`, `.githooks/`); the Python the trusted steps run on (its whole prefix, and the `.venv` link the next
run finds it by); git's own configuration in the home folder; Claude Code's settings, the project's and the home
folder's, which hold a session's hooks and sandbox; a green record in any copy. Every folder above a guarded path, and
the copy's `.git`, is denied too, as itself, so a stage cannot rename one away and put its own in its place; a
worktree's pointers to its git folder are denied the same way. Seatbelt takes the last rule that matches, so the denials
come after `(allow default)`. Standard library only: the base Python runs it, outside `.venv`.

    python -E -s -S scripts/checks/stage_sandbox.py <root> <git common dir> <python prefix> <home>
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

CLAUDE_SETTINGS = (".claude/settings.json", ".claude/settings.local.json")  # the hooks and the sandbox of a session
GREEN = ".quality-reports/green"
GREEN_RUN = ".quality-reports/green-run"  # which green run it was, and the full run a documents' run starts from
GUARDED_IN_ROOT = (
    GREEN,
    GREEN_RUN,
    "scripts/quality.sh",
    "scripts/checks",
    ".githooks",
    "scripts/worktree_create.sh",  # run by Claude Code's worktree hooks, like the checks
    "scripts/worktree_remove.sh",
    ".venv/pyvenv.cfg",
    *CLAUDE_SETTINGS,
)
GUARDED_IN_GIT = ("quality-green", "mutation-green", "config", "config.worktree", "hooks", "info")
GUARDED_IN_HOME = (".gitconfig", ".config/git", *CLAUDE_SETTINGS)
PINNED_IN_ROOT = (".git", ".venv/bin")  # where git looks, and the folder of the link to the trusted Python
WORKTREE_POINTERS = "(commondir|gitdir|config\\.worktree)"  # what sends a worktree's git elsewhere, or configures it
REGEX_SPECIAL = frozenset('.^$*+?()[]{}|\\"')


@dataclass(frozen=True)
class Places:
    """Where the guarded things are: the repository, git's shared folder, the trusted Python's prefix, the home."""

    root: Path
    git_dir: Path
    python_prefix: Path
    home: Path


def copies(git_dir: Path) -> list[Path]:
    """Every copy git knows: the main one above its shared folder, and each worktree its registry names (the file
    `worktrees/<name>/gitdir` holds the path of the worktree's `.git`); an entry it cannot read names none."""
    found = [git_dir.parent]
    registry = git_dir / "worktrees"
    for entry in sorted(registry.iterdir()) if registry.is_dir() else []:
        pointer = entry / "gitdir"
        if pointer.is_file():
            found.append(Path(pointer.read_text(encoding="utf-8").strip()).resolve().parent)
    return found


def guarded(places: Places) -> list[Path]:
    """Every path a stage may not write under: the gate's own files, the shared record and what configures git or
    runs its hooks (git's objects, refs and index stay writable: a record is a tree's hash, taken from the files), the
    trusted Python, git's configuration in the home folder."""
    return [
        *(places.root / name for name in GUARDED_IN_ROOT),
        *(copy / record for copy in copies(places.git_dir) if copy != places.root for record in (GREEN, GREEN_RUN)),
        *(places.git_dir / name for name in GUARDED_IN_GIT),
        places.python_prefix,
        *(places.home / name for name in GUARDED_IN_HOME),
    ]


def pinned(paths: list[Path], root: Path) -> list[Path]:
    """Each folder above the guarded paths and the copy's `.git` (a worktree's names its git folder), once, in order:
    renaming or rewriting one would swap what lies under it, or where git looks."""
    seen: dict[Path, None] = {}
    for path in paths:
        for parent in reversed(path.parents):
            seen.setdefault(parent, None)
    for name in PINNED_IN_ROOT:
        seen.setdefault(root / name, None)
    return [path for path in seen if path not in paths]


def regex_quoted(path: Path) -> str:
    """A path as the start of a Seatbelt regular expression, each special character escaped."""
    return "".join("\\" + char if char in REGEX_SPECIAL else char for char in str(path))


def quoted(path: Path) -> str:
    """A path as a Seatbelt string literal."""
    return '"' + str(path).replace("\\", "\\\\").replace('"', '\\"') + '"'


def profile(places: Places) -> str:
    """The profile: allow all, then deny writes under each guarded path and to each folder above one."""
    paths = guarded(places)
    lines = ["(version 1)", "(allow default)"]
    lines += [f"(deny file-write* (subpath {quoted(path)}))" for path in paths]
    lines += [f"(deny file-write* (literal {quoted(path)}))" for path in pinned(paths, places.root)]
    worktrees = regex_quoted(places.git_dir / "worktrees")
    lines.append(f'(deny file-write* (regex #"^{worktrees}/[^/]+/{WORKTREE_POINTERS}$"))')
    # The link `.venv/bin/python` is how the next run finds the trusted Python. Beside each copy's record (`copies`),
    # the folder worktrees are made in, for one made while the stages run; a test's throwaway repository keeps its own.
    lines.append(f'(deny file-write* (regex #"^{regex_quoted(places.root / ".venv/bin")}/python[^/]*$"))')
    main = regex_quoted(places.git_dir.parent)
    lines.append(f'(deny file-write* (regex #"^{main}(/\\.claude/worktrees/[^/]+)?/\\.quality-reports/green(-run)?$"))')
    return "\n".join(lines) + "\n"


def main(argv: list[str]) -> int:
    if len(argv) != 4:
        print("usage: stage_sandbox.py <root> <git common dir> <python prefix> <home>", file=sys.stderr)
        return 2
    sys.stdout.write(profile(Places(*(Path(arg).resolve() for arg in argv))))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
