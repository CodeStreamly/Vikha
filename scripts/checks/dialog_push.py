# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Push Dev's threads to the designer, and nothing else: the changed `project/dialogs/ask-*.json` of the clone.

The Design <-> Dev channel lives in git (`project/dialogs/README.json` in the design repository): Dev writes a new
ask, or a message appended to an open thread, as its own file in the designer's clone, checks it there with
`node project/tools/dialogcheck.js` (inside the sandbox), then runs this script, by its exact command, outside the
sandbox (which cannot reach GitHub), from the repository's root:

    .venv/bin/python scripts/checks/dialog_push.py

It runs git as `design_pull.py` does (the clone named there, its origin checked, no hooks, no fsmonitor, no `ext`
transport, a plain clone's config, none of the caller's GIT_* variables). It refuses when the clone is not on main,
holds a commit its origin's main lacks, or holds any change but Dev's thread files (a canvas record, the archive
and README.json are Design's), and when a thread is not a JSON object with its messages; just before each push it
checks the clone's config again and that the commit changes nothing but Dev's threads.

It commits those files and pushes them to main; if main moved, it
rebases once and pushes again; if main refuses it (the ruleset), it pushes the branch `dev/<topic>` instead, says
so, and puts the clone's main back on its origin's.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from design_pull import clone_path, git, refusal
from parsing import parse_json

THREAD = re.compile(r"project/dialogs/ask-\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.json")
MOVED = ("fetch first", "non-fast-forward")


def entry(line: str) -> tuple[str, str]:
    """A line of `git status --porcelain=v2`: its status letters (`??` new, R a rename, U a conflict), its path."""
    if line.startswith("? "):
        return "??", line[2:]
    parts = line.split(" ", 8)
    letters = {"1": parts[1], "2": "R"}.get(parts[0], "U")
    return letters, parts[-1]


def changed(clone: Path) -> list[tuple[str, str]]:
    """Each change git sees in the clone, untracked files included: its status letters and its path."""
    _, said = git(clone, "status", "--porcelain=v2", "--untracked-files=all")
    return [entry(line) for line in said.splitlines() if line]


def unfit(clone: Path, changes: list[tuple[str, str]]) -> str | None:
    """Why these changes may not be pushed as Dev's threads; None when every one is a thread Dev added or edited."""
    for letters, path in changes:
        if set(letters) & set("DRU") or not THREAD.fullmatch(path):
            return f"only Dev's thread files may be pushed, and {path} is not one ({letters.strip('.')})"
        thread = parse_json((clone / path).read_text())
        if not isinstance(thread, dict) or not isinstance(thread.get("messages"), list):
            return f"{path} is not a thread: a JSON object with its messages"
    return None


def unshared(clone: Path) -> str | None:
    """Why the clone cannot carry Dev's threads alone: off main, its origin out of reach, or commits of its own."""
    if git(clone, "symbolic-ref", "--short", "HEAD") != (True, "main"):
        return f"{clone} is not on main"
    fetched, said = git(clone, "fetch", "origin")
    if not fetched:
        return f"git fetch failed: {said}"
    caught_up, said = git(clone, "merge", "--ff-only", "-q", "origin/main")
    if caught_up and git(clone, "rev-parse", "HEAD") != git(clone, "rev-parse", "origin/main"):
        caught_up, said = False, "its main is ahead"
    if not caught_up:
        return f"{clone} cannot come up to its origin's main (a commit of its own, or a file changed there): {said}"
    return None


def beyond(clone: Path) -> str | None:
    """Why the clone's main may not be pushed now: its config is no longer a plain clone's, or it changes more than
    Dev's threads against its origin's main."""
    refused = refusal(clone)
    if refused is not None:
        return refused
    _, names = git(clone, "diff", "--name-only", "origin/main", "HEAD")
    extra = [name for name in names.splitlines() if not THREAD.fullmatch(name)]
    return f"the commit to push changes {extra[0]}, which is not a thread of Dev's" if extra else None


def to(clone: Path, branch: str) -> tuple[bool, str]:
    """Push the clone's main to a branch of its origin, its config and what it changes checked again just before."""
    refused = beyond(clone)
    if refused is not None:
        return False, refused
    return git(clone, "push", "origin", f"HEAD:refs/heads/{branch}")


def push(clone: Path, topic: str) -> int:
    """Push the clone's main to its origin's main, once again after a rebase if main moved, else to `dev/<topic>`."""
    done, said = to(clone, "main")
    if not done and any(word in said for word in MOVED):
        rebased, why = git(clone, "pull", "--rebase", "origin", "main")
        if not rebased:
            git(clone, "rebase", "--abort")
            print(f"dialog push: main moved and the rebase failed: {why}", file=sys.stderr)
            return 1
        done, said = to(clone, "main")
    if done:
        print("Dev's threads are on main of the design repository.")
        return 0
    branch = f"dev/{topic}"
    pushed, why = to(clone, branch)
    if not pushed:
        print(f"dialog push: main refused ({said}) and so did {branch}: {why}", file=sys.stderr)
        return 1
    git(clone, "reset", "--keep", "origin/main")
    print(f"Main refused the push, so Dev's threads are on the branch {branch} of the design repository.")
    return 0


def send(clone: Path) -> int:
    """Commit Dev's changed threads in the clone and push them; exit 1, saying why, when it cannot be done."""
    refused = refusal(clone) or unshared(clone)
    changes = changed(clone) if refused is None else []
    refused = refused or unfit(clone, changes)
    if refused is not None:
        print(f"dialog push: {refused}", file=sys.stderr)
        return 1
    if not changes:
        print("dialog push: no thread of Dev's to push")
        return 0
    paths = [path for _, path in changes]
    names = ", ".join(Path(path).name for path in paths)
    git(clone, "add", "--", *paths)
    committed, said = git(clone, "commit", "-q", "-m", f"Dev: {names}", "--", *paths)
    if not committed:
        print(f"dialog push: git commit failed: {said}", file=sys.stderr)
        return 1
    return push(clone, Path(paths[0]).stem.removeprefix("ask-")[len("YYYY-MM-DD-") :])


def main() -> int:
    return send(clone_path())


if __name__ == "__main__":
    sys.exit(main())
