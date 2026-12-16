# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Development runs on the invented workspace only (VK-54): stage `dev-env`.

`apps/gantt/.env` is the development copy's: its folders (secrets, team, finance, backups) must lie inside
`apps/gantt/seed/` or `apps/gantt/.workspace/`, so no team's real data reaches development. A team's own data lives in
its install, run from a released image (`deploy/README.md`). Paths are judged with `..` resolved and symlinks
followed; an `export` before a key is read past. In a worktree, the main copy's workspace counts too:
`scripts/worktree_create.sh` points the worktree's `.env` at it; the worktree's seed stays its own. No `.env` (a
fresh clone, CI) has nothing to check.
"""

from __future__ import annotations

import os
import posixpath
import sys
from pathlib import Path

from repo import ROOT, git, report

FOLDERS = ("VIKHA_SECRETS", "VIKHA_TEAM", "VIKHA_FINANCE", "VIKHA_BACKUPS")
ALLOWED = ("seed", ".workspace")


def settings(text: str) -> dict[str, str]:
    """`KEY=value` lines of an env file, comments and blank lines skipped, one pair of outer quotes taken off."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        key, sep, value = line.strip().removeprefix("export ").partition("=")
        if sep and not key.startswith("#"):
            found[key.strip()] = value.strip().strip("\"'")
    return found


def outside(text: str, gantt: Path, main_gantt: Path | None = None) -> list[str]:
    """Each folder setting of the env text that lands outside the seed and the workspace of `gantt` (and, in a
    worktree, the workspace of the main copy's `main_gantt`, where `scripts/worktree_create.sh` points it), links
    followed on both sides (VK-63 point 6)."""
    found = []
    allowed = [os.path.realpath(gantt / a) for a in ALLOWED]
    if main_gantt is not None:
        allowed.append(os.path.realpath(main_gantt / ".workspace"))
    for key, value in settings(text).items():
        if key not in FOLDERS or not value:
            continue
        target = os.path.realpath(posixpath.join(str(gantt), value))
        if not any(target == a or target.startswith(f"{a}/") for a in allowed):
            found.append(f"apps/gantt/.env: {key}={value} is outside apps/gantt/seed and apps/gantt/.workspace")
    return found


def main_copy(root: Path) -> Path | None:
    """The main copy of the repository when `root` is one of its worktrees, else None."""
    common = git(root, "rev-parse", "--path-format=absolute", "--git-common-dir")
    main = Path(common).parent if common else None
    return main if main is not None and main.resolve() != root.resolve() else None


def main() -> int:
    env = ROOT / "apps/gantt/.env"
    if not env.is_file():
        return report([], "no apps/gantt/.env: nothing to check")
    copy = main_copy(ROOT)
    found = outside(env.read_text(encoding="utf-8"), ROOT / "apps/gantt", copy / "apps/gantt" if copy else None)
    return report(found, f"apps/gantt/.env: {len(found)} folders outside the invented workspace")


if __name__ == "__main__":
    sys.exit(main())
