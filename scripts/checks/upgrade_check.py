# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every problem of the upgrade files in `deploy/upgrades/` (#217), each named with its file.

A file that does not read says why (`upgrade_files.py` reads it and holds the format). One that reads must be named
after its version, be breaking, carry a release's version, a `min_from` older than it, at least one step, steps of
distinct ids, and commands that go into a double-quoted shell word and a Markdown code span as they are written.

    python scripts/checks/upgrade_check.py [<folder>]   the folder's files (deploy/upgrades by default); 1 on a problem

Standard library only: the release workflow runs it on the runner's python3.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from parsing import Unparsed
from repo import ROOT
from upgrade_files import RELEASE, Upgrade, read_upgrade, release_key

UPGRADES = ROOT / "deploy/upgrades"
UNSAFE = re.compile(r'["$`\n]')
UNSAFE_TEXT = "holds a double quote, a dollar sign, a backquote or a new line"


def upgrade_problems(upgrade: Upgrade, name: str) -> list[str]:
    """What is wrong with a file that reads, named `name`."""
    found = []
    if name != f"{upgrade.version}.json":
        found.append(f"its `version` is {upgrade.version}; name the file {upgrade.version}.json")
    if not upgrade.breaking:
        found.append("`breaking` is false; only a breaking release has a file")
    if not RELEASE.match(upgrade.version):
        found.append(f"`version` {upgrade.version} is not a release's version")
    found += version_problems(upgrade)
    if not upgrade.steps:
        found.append("it has no step; a breaking release says what to do")
    found += step_problems(upgrade)
    return found


def version_problems(upgrade: Upgrade) -> list[str]:
    """What is wrong with `min_from`: not a release's version, or not older than the release."""
    if upgrade.min_from is None:
        return []
    if not RELEASE.match(upgrade.min_from):
        return [f"`min_from` {upgrade.min_from} is not a release's version"]
    if RELEASE.match(upgrade.version) and release_key(upgrade.min_from) >= release_key(upgrade.version):
        return [f"`min_from` {upgrade.min_from} is not older than {upgrade.version}"]
    return []


def step_problems(upgrade: Upgrade) -> list[str]:
    """Two steps of one name, and commands that cannot be quoted as they are written."""
    ids = [step.id for step in upgrade.steps]
    found = [f"two steps are named {name}" for name in sorted({name for name in ids if ids.count(name) > 1})]
    for step in upgrade.steps:
        commands = {"applies_if": step.applies_if, "do": step.do, "verify": step.verify, "undo": step.undo}
        found += [f"step {step.id}: `{key}` {UNSAFE_TEXT}" for key, value in commands.items() if UNSAFE.search(value)]
    checks = upgrade.post_checks
    found += [f"post check {check.id}: `check` {UNSAFE_TEXT}" for check in checks if UNSAFE.search(check.check)]
    return found


def problems(folder: Path) -> list[str]:
    """Every problem of the upgrade files in the folder, each as `<file>: <problem>`."""
    found: list[str] = []
    for path in sorted(folder.glob("*.json")):
        upgrade = read_upgrade(path.read_text(encoding="utf-8"))
        wrong = [upgrade.reason] if isinstance(upgrade, Unparsed) else upgrade_problems(upgrade, path.name)
        found += [f"{path.name}: {problem}" for problem in wrong]
    return found


def main(argv: list[str]) -> int:
    match argv:
        case [*folder] if len(folder) <= 1:
            found = problems(Path(folder[0]) if folder else UPGRADES)
            for line in found:
                print(line, file=sys.stderr)
            return 1 if found else 0
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
