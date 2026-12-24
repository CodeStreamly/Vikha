# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Send a stage of Dev's design work to the design repository: its branch, its pull request, and its merge.

Dev makes design changes itself in the designer's clone, by that repository's own rules (its CLAUDE.md, rules and
skill `vikha-design`), each stage on a branch `dev/<topic>` committed there inside the sandbox (`git -C`). Every
check runs locally first; the pull request says so. This script, by its exact command, outside the sandbox (which
cannot reach GitHub), from the repository's root, then does what needs GitHub:

    .venv/bin/python scripts/checks/design_push.py push <topic>
    .venv/bin/python scripts/checks/design_push.py merge <topic>

`push` refuses unless the clone is a plain clone of the design repository (`design_pull.py`), on `dev/<topic>`, with
nothing uncommitted, built on its origin's main, and its last commit's message carries «What changed visually» and
«Checks run locally»; it pushes the branch (never main, never by force) and opens its pull request, titled and
described by that commit, or leaves the open one updated by the push. The title and body come from git, never from a
file the sandboxed agent names, so nothing else on the machine can be published.

`merge` merges that pull request only when it is the design repository's own branch (not a fork's of the same name),
its head is the clone's `dev/<topic>` as it is, and GitHub says it is open, mergeable and every check of it passed
(still running is said and nothing is done: run it again later); it merges by the pull request's number, at that
head only (`--match-head-commit`), as a merge commit, then deletes the branch on the origin and puts the clone back on
its origin's main.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

from design_pull import KEPT, clone_path, git, refusal
from parsing import Json, Unparsed, parse_json
from tasks_board import TIMEOUT

REPOSITORY = "CodeStreamly/Vikha-design"
TOPIC = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SECTIONS = ("What changed visually", "Checks run locally")
PASSED = frozenset({"SUCCESS", "SKIPPED", "NEUTRAL"})
FIELDS = "number,state,mergeable,statusCheckRollup,headRefOid,isCrossRepository"


def gh(*args: str) -> tuple[bool, str]:
    """Whether GitHub's CLI succeeded, and what it said (its output, else its error)."""
    env = {name: os.environ[name] for name in (*KEPT, "GH_TOKEN") if name in os.environ}
    call = ["gh", *args, "--repo", REPOSITORY]
    try:
        done = subprocess.run(call, capture_output=True, check=False, text=True, timeout=TIMEOUT, env=env)  # noqa: S603
    except subprocess.TimeoutExpired as error:
        return False, f"gh did not answer within {error.timeout:.0f} s"
    return done.returncode == 0, (done.stdout if done.returncode == 0 else done.stderr).strip()


def unready(clone: Path, branch: str) -> str | None:
    """Why the clone's branch may not be sent: not on it, something uncommitted, or not built on its origin's main."""
    if git(clone, "symbolic-ref", "--short", "HEAD") != (True, branch):
        return f"{clone} is not on {branch}"
    if git(clone, "status", "--porcelain", "--untracked-files=all", "--ignore-submodules=all") != (True, ""):
        return f"{clone} holds changes not committed on {branch}"
    fetched, said = git(clone, "fetch", "--no-recurse-submodules", "origin")
    if not fetched:
        return f"git fetch failed: {said}"
    if not git(clone, "merge-base", "--is-ancestor", "origin/main", "HEAD")[0]:
        return f"{branch} is not built on the origin's main: rebase it on origin/main first"
    return None


def described(clone: Path) -> tuple[str, str] | str:
    """The pull request's title and body from the branch's last commit; why not, when a section is missing."""
    _, title = git(clone, "log", "-1", "--format=%s")
    _, body = git(clone, "log", "-1", "--format=%b")
    missing = [name for name in SECTIONS if name not in body]
    if missing:
        return f"the last commit's message has no «{missing[0]}» section for the pull request"
    return title, body


def push(clone: Path, topic: str) -> int:
    """Push `dev/<topic>` and open its pull request; exit 1, saying why, when it cannot be done."""
    branch = f"dev/{topic}"
    refused = refusal(clone) or unready(clone, branch)
    text = described(clone) if refused is None else refused
    if isinstance(text, str):
        print(f"design push: {refused or text}", file=sys.stderr)
        return 1
    pushed, said = git(clone, "push", "origin", f"HEAD:refs/heads/{branch}")
    if not pushed:
        print(f"design push: git push failed: {said}", file=sys.stderr)
        return 1
    title, body = text
    opened, said = gh("pr", "create", "--base", "main", "--head", branch, "--title", title, "--body", body)
    if not opened and "already exists" in said:
        updated, why = gh("pr", "edit", branch, "--title", title, "--body", body)
        if not updated:
            print(
                f"design push: the branch is pushed, but its open pull request's description was not updated: {why}",
                file=sys.stderr,
            )
            return 1
    elif not opened:
        print(f"design push: the branch is pushed, but its pull request was not opened: {said}", file=sys.stderr)
        return 1
    where = said.splitlines()[-1] if opened and said else branch
    print(f"{branch} is pushed and its pull request is open: {where}")
    return 0


def latest_runs(rows: list[Json]) -> list[Json]:
    """Each check's latest run: GitHub lists a run a newer one of the same check cancelled too."""
    latest: dict[str, Json] = {}
    for position, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        name = row.get("name")
        key = name if isinstance(name, str) else f"#{position}"
        kept = latest.get(key)
        if not isinstance(kept, dict) or str(row.get("startedAt") or "") >= str(kept.get("startedAt") or ""):
            latest[key] = row
    return list(latest.values())


def blocked(view: Json | Unparsed) -> str | None:
    """Why GitHub's view of the pull request does not allow the merge now; None when it does."""
    if not isinstance(view, dict) or view.get("state") != "OPEN":
        return "no open pull request of that branch"
    mergeable = view.get("mergeable")
    if mergeable == "UNKNOWN":
        return "GitHub has not worked out yet whether it merges: run merge again later"
    if mergeable != "MERGEABLE":
        return f"GitHub says it is not mergeable ({mergeable}): bring it up to main first"
    checks = view.get("statusCheckRollup")
    rows: list[Json] = latest_runs(checks) if isinstance(checks, list) else []
    verdicts = [check.get("conclusion") or check.get("state") for check in rows if isinstance(check, dict)]
    if not verdicts:
        return "no check has reported yet: run merge again later"
    waiting = [verdict for verdict in verdicts if verdict not in PASSED]
    return f"a check has not passed yet ({waiting[0] or 'running'}): run merge again later" if waiting else None


def foreign(view: Json | Unparsed, head: str) -> str | None:
    """Why the pull request shown is not the clone's own stage: from a fork, or at another commit than its head."""
    if not isinstance(view, dict) or view.get("isCrossRepository") is not False:
        return "the pull request of that branch is not one of the design repository's own branches"
    if view.get("headRefOid") != head:
        return "the pull request's head is not the clone's branch as it is: push it first"
    return None


def merged_one(clone: Path, branch: str) -> str | None:
    """Merge the clone's stage by its pull request's number, at the clone's head only; else say why not."""
    found, head = git(clone, "rev-parse", "--verify", "-q", f"refs/heads/{branch}")
    if not found:
        return f"the clone has no branch {branch}"
    _, said = gh("pr", "view", branch, "--json", FIELDS)
    view = parse_json(said)
    refused = foreign(view, head) or blocked(view)
    if refused is not None or not isinstance(view, dict):
        return refused
    merged, why = gh("pr", "merge", str(view.get("number")), "--merge", "--match-head-commit", head)
    return None if merged else f"gh pr merge failed: {why}"


def merge(clone: Path, topic: str) -> int:
    """Merge the pull request of `dev/<topic>` once every check passed, delete the branch, put the clone on main."""
    branch = f"dev/{topic}"
    refused = refusal(clone) or merged_one(clone, branch)
    if refused is not None:
        print(f"design merge: {refused}", file=sys.stderr)
        return 1
    git(clone, "push", "origin", "--delete", branch)
    git(clone, "checkout", "-q", "main")
    git(clone, "pull", "-q", "--ff-only", "--no-recurse-submodules", "origin", "main")
    git(clone, "branch", "-q", "-D", branch)
    print(f"{branch} is merged into the design repository's main, and the clone is back on main.")
    return 0


def main(argv: list[str]) -> int:
    """Run `push <topic>` or `merge <topic>` on the designer's clone."""
    if len(argv) != 2 or argv[0] not in {"push", "merge"} or not TOPIC.fullmatch(argv[1]):
        print("usage: design_push.py push|merge <topic>, the topic in lower-case words joined by -", file=sys.stderr)
        return 2
    return (push if argv[0] == "push" else merge)(clone_path(), argv[1])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
