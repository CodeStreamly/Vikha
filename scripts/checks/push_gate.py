# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""git's pre-push hook: a push sends only commits whose tree a full green run of `scripts/quality.sh` checked.

The Claude Code hook (`commit_gate.py`) judges a `git push` from the text of a command; this one is git's own, so it
holds however git was started: by a person, a script, or a program an agent ran (`subprocess.run(["git", "push"])`).
git hands it one line per ref on stdin (`<local ref> <local sha> <remote ref> <remote sha>`); each pushed commit's
tree must be one a full green run checked in any copy of the repository (`commit_gate.shared_trees`). A deleted ref
sends no tree and passes. Only each ref's tip is judged: the rule is that the tree a push leaves on the remote was
checked, and one commit per task keeps the commits under it few.

The one exception is a push TO a branch `night/<date>/<name>`, where unfinished work goes each evening
(`night_push.py`): it needs no green run and is judged by what it would publish (`night_scan.py`). The remote ref
decides, never the local one's name, so a push to `main` or to any other branch is judged as it always was.

What keeps the gate from being forged is Claude Code's sandbox (`.claude/settings.json` → `sandbox`): an agent's
commands cannot write the green records, `.githooks/`, `scripts/quality.sh` or git's own hooks and config, and
cannot reach GitHub; only `bash scripts/quality.sh` (which writes the record), `git push` and `gh` run outside it,
and the Claude Code hook judges those by their text. The hooks' own code (`scripts/checks/`) and Python (`.venv`)
are closed to sandboxed writes too. `bash scripts/quality.sh` itself runs outside that sandbox, so each of its stages
runs under its own (`stage_sandbox.py`), which denies writes to the records, git's config and hooks, the gate and
the checks.

    python scripts/checks/push_gate.py    from .githooks/pre-push, the refs on stdin
"""

from __future__ import annotations

import sys
from pathlib import Path

from commit_gate import git, green_tree, shared_trees
from night_scan import NIGHT, unfit
from parsing import stdin_text
from repo import ROOT

DELETED = "0" * 40
UNCHECKED = "its tree is no tree a full green run of `bash scripts/quality.sh` checked in any copy; run it first"


def refused(repo: Path, refs: str) -> list[str]:
    """Why each ref of git's pre-push input may not be pushed; empty when every one may."""
    green = {green_tree(repo), *shared_trees(repo)[1]}
    reasons: list[str] = []
    for line in refs.splitlines():
        # Read from the right: only the local ref may hold a space (`git push origin ':/some words:<branch>'`).
        local_ref, sha, remote_ref, remote_sha = [*line.rsplit(" ", 3), "", "", ""][:4]
        if not sha or sha == DELETED:
            continue
        if NIGHT.fullmatch(remote_ref):
            reasons += [f"{remote_ref}: {reason}" for reason in unfit(repo, sha, remote_sha)]
        elif git(repo, "rev-parse", f"{sha}^{{tree}}") not in green:
            reasons.append(f"{local_ref}: {UNCHECKED}")
    return reasons


def main(repo: Path, refs: str) -> int:
    reasons = refused(repo, refs)
    for reason in reasons:
        print(f"pre-push: {reason}", file=sys.stderr)
    return 1 if reasons else 0


if __name__ == "__main__":
    sys.exit(main(ROOT, stdin_text()))
