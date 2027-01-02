# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit the long check (mutation) of each Stryker config came to: every line up to it was looked at.

`mutation_changed.py` begins there when no commit is named, so a line that is on `main` already still has its turn. The
record, `mutation-green`, lies in the git folder every copy shares, beside the commit gate's `quality-green`, a commit
and a config a line. Like that one it is written by no shell command of an agent (`.claude/settings.json`) and by no
stage (`stage_sandbox.py`), only by `scripts/quality.sh` after a stage `*:mutation-changed` that looked at every line,
with the commit HEAD was before the stages began. What such a run found is a card's from then on, so it moves with finds
too (`mutation_changed.py` → FOUND), and not after one that broke off. So a run by hand moves nothing, be it of the
strict files alone or from a commit named; and the configs of one stage move together.

The commit moves only to one of main whose lines were looked at:

- the package must hold after the run exactly what that commit does. With a change not committed yet, or one committed
  meanwhile, it stays; what the run found is in its book, so the next one passes over that at once;
- the commit must be on the branch `main`. A worktree's own is not there yet, and kept it would hide from the main copy
  what was pushed beside it; the first run after the merge moves it;
- a commit another copy came to, further on main, is not taken back.

Standard library only: the gate runs it on the base Python, outside .venv.

    python scripts/checks/mutation_kept.py <commit> <folder> "<configs>"    after such a stage (scripts/quality.sh)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path, PurePosixPath

from git_copies import Copy, CopyError, copy_of
from parsing import group
from repo import ROOT, git

RECORD = "mutation-green"
BASE = "origin/main"  # where a config with no kept commit begins: where this copy left it
MAIN = "refs/heads/main"
LINE = re.compile(r"([0-9a-f]{40}) (\S+)")
STAY = "the kept commits stay"


def kept(copy: Copy) -> dict[str, str]:
    """Each config's commit, by the config's path; empty where none was ever kept, as on GitHub or in the cloud.
    Raises OSError or ValueError when the record cannot be read."""
    path = copy.common / RECORD
    found: dict[str, str] = {}
    for at, line in enumerate(path.read_text(encoding="utf-8").splitlines() if path.exists() else [], 1):
        match = LINE.fullmatch(line)
        if match is None:
            raise ValueError(f"{path}: line {at} is no commit and config")
        found[group(match, 2)] = group(match, 1)
    return found


def is_in(root: Path, commit: str, history: str) -> bool:
    """Whether a commit is that one or stands before it; one this copy does not know is not."""
    return git(root, "merge-base", commit, history) == commit


def begins(root: Path, config: str) -> tuple[str, str]:
    """The commit the long check of a config begins at, and why there: the kept one, else where the copy left main."""
    try:
        commit = kept(copy_of(root)).get(config)
    except (OSError, ValueError) as error:
        return BASE, str(error)
    if commit is None:
        return BASE, "no commit is kept yet"
    if not is_in(root, commit, "HEAD"):
        return BASE, f"the kept commit {commit[:12]} is not in this copy's history"
    return commit, "the kept commit"


def keep(root: Path, came: str, configs: list[str]) -> list[str]:
    """Moves the commit of these configs of one package to the one a green run came to; what to say of each."""
    copy, folder = copy_of(root), str(PurePosixPath(configs[0]).parent)
    changed = copy.git("diff", "--ignore-submodules=all", "--name-only", came, "--", folder)
    if changed or copy.git("ls-files", "--others", "--exclude-standard", "--", folder):
        return [f"{folder} holds changes {came[:12]} does not: {STAY}"]
    if not is_in(root, came, MAIN):
        return [f"{came[:12]} is not on main: {STAY}"]
    found, said = kept(copy), list[str]()
    for config in configs:
        old = found.get(config, came)
        if is_in(root, old, MAIN) and not is_in(root, old, came):
            said.append(f"{config}: the long check came to {old[:12]} before, which is further")
        else:
            found[config] = came
            said.append(f"{config}: the long check came to {came[:12]}")
    (copy.common / RECORD).write_text("".join(f"{commit} {config}\n" for config, commit in found.items()))
    return said


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__, file=sys.stderr)
        return 2
    came, folder, configs = argv
    try:
        print(*keep(ROOT, came, [f"{folder}/{name}" for name in configs.split()]), sep="\n")
    except (CopyError, OSError, ValueError) as error:
        print(f"mutation: {STAY}: {error}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
