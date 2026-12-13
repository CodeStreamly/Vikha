"""Development runs on the invented workspace only (VK-54): stage `dev-env`.

`apps/gantt/.env` is the development copy's: its folders (secrets, team, finance, backups) must lie inside
`apps/gantt/seed/` or `apps/gantt/.workspace/`, so no team's real data reaches development. A team's own data lives in
its install, run from a released image (`deploy/README.md`). Paths are judged as written, `..` resolved, symlinks
not followed. No `.env` (a fresh clone, CI) has nothing to check.
"""

from __future__ import annotations

import posixpath
import sys
from pathlib import Path

from repo import ROOT, report

FOLDERS = ("VIKHA_SECRETS", "VIKHA_TEAM", "VIKHA_FINANCE", "VIKHA_BACKUPS")
ALLOWED = ("seed", ".workspace")


def settings(text: str) -> dict[str, str]:
    """`KEY=value` lines of an env file, comments and blank lines skipped, one pair of outer quotes taken off."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        key, sep, value = line.strip().partition("=")
        if sep and not key.startswith("#"):
            found[key.strip()] = value.strip().strip("\"'")
    return found


def outside(text: str, gantt: Path) -> list[str]:
    """Each folder setting of the env text that lands outside the seed and the workspace of `gantt`."""
    found = []
    for key, value in settings(text).items():
        if key not in FOLDERS or not value:
            continue
        target = posixpath.normpath(posixpath.join(str(gantt), value))
        if not any(target == str(gantt / a) or target.startswith(f"{gantt / a}/") for a in ALLOWED):
            found.append(f"apps/gantt/.env: {key}={value} is outside apps/gantt/seed and apps/gantt/.workspace")
    return found


def main() -> int:
    env = ROOT / "apps/gantt/.env"
    if not env.is_file():
        return report([], "no apps/gantt/.env: nothing to check")
    found = outside(env.read_text(encoding="utf-8"), ROOT / "apps/gantt")
    return report(found, f"apps/gantt/.env: {len(found)} folders outside the invented workspace")


if __name__ == "__main__":
    sys.exit(main())
