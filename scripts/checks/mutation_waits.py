# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How much of the long check (mutation) waits, and the one commit that waits for it: a new feature.

Of each Stryker config a `*:mutation-changed` stage of `scripts/quality.sh` runs, it counts the committed lines changed
since the commit the long check came to (`mutation_kept.py`) that are not looked at yet: the lines of a file whose
pieces are all done (`mutation_pieces.py`) wait no more, though the commit itself moves only after a run with no gap.
What is not committed yet is not counted, so a feature is never refused for its own size. The time is an estimate, by
what the last pieces of that config took in this copy, or by a starting value, and says which. No Stryker is started.

git's commit-msg hook asks it: while more than LIMIT hours wait, a commit of a new feature (`feat`) is refused, and
every other type goes through. Where no commit was ever kept (GitHub, a cloud session, a new clone) nothing is refused,
nor when the count itself fails: then it says why.

    python scripts/checks/mutation_waits.py               how much waits, by config and in all
    python scripts/checks/mutation_waits.py msg <file>    git's commit-msg hook (.githooks/commit-msg)
"""

from __future__ import annotations

import contextlib
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple

from commit_message import HEADER, lines_of
from git_copies import CopyError, copy_of
from mutation_book import per_line
from mutation_changed import begun_at, scope, work_on
from mutation_kept import kept
from mutation_pieces import Pieces, length
from parsing import group, groups
from repo import ROOT
from stryker_run import CONFIG

LIMIT = 6  # hours: about a day of this machine's free time
# Seconds a changed line takes where no run has ended yet. On 1 January 2027 the server's took 1.8 in one go and were
# expected to take 2.4 to 3.8 by pieces, the page's 3.9.
STARTING = 3.0
STAGE = re.compile(r'^  "(\w+:mutation-changed)\|([^|]+)\|.*mutation_changed\.py ([^"]+)"$', re.MULTILINE)


class Stage(NamedTuple):
    """A Stryker config, by its path from the root, and the stage of the gate that runs it."""

    name: str
    config: str


class Waits(NamedTuple):
    """What of a config's long check waits."""

    stage: Stage
    since: str
    lines: int
    pace: float | None

    @property
    def hours(self) -> float:
        """About how long it takes."""
        return self.lines * (STARTING if self.pace is None else self.pace) / 3600


def stages(root: Path) -> list[Stage]:
    """Every config the gate's stages of changed lines run, as the gate itself lists them."""
    listed = groups(STAGE, (root / "scripts/quality.sh").read_text(encoding="utf-8"))
    return [Stage(name, f"{folder}/{config}") for name, folder, configs in listed for config in configs.split()]


def lengths(mutate: list[str]) -> dict[str, int]:
    """How many lines of each file these entries take."""
    found: dict[str, int] = {}
    for entry in mutate:
        file = entry.partition(":")[0]
        found[file] = found.get(file, 0) + length(entry)
    return found


def waiting(root: Path, stage: Stage, *, is_exact: bool) -> Waits:
    """What waits of a config. What is done, and what is not committed, takes seconds to tell: where the answer does not
    hang on it, every changed line counts."""
    config = Path(stage.config)
    with contextlib.chdir(root / config.parent):
        name = Path(config.name)
        read = CONFIG.validate_json(name.read_text(encoding="utf-8"))
        since, why = begun_at(name)
        touches = scope(read, since)
        changed = lengths(touches.mutate)
        if is_exact and changed:
            pieces, own = Pieces(work_on(name, touches, is_part=True)), lengths(scope(read, "HEAD").mutate)
            changed = {file: many - own.get(file, 0) for file, many in changed.items() if pieces.is_open(file)}
        lines = sum(many for many in changed.values() if many > 0)
        return Waits(stage, f"{since[:12]} ({why})", lines, per_line(Path(f"reports/mutation/took-{name.stem}.txt")))


def refusal(root: Path, message: str) -> str | None:
    """Why a commit with this message has to wait for the long check; None when it has not."""
    header = HEADER.match(next(iter(lines_of(message)), ""))
    if header is None or group(header, "type") != "feat":
        return None
    is_kept = bool(kept(copy_of(root)))
    if not is_kept or sum(waiting(root, stage, is_exact=False).hours for stage in stages(root)) <= LIMIT:
        return None
    all_of_it = [waiting(root, stage, is_exact=True) for stage in stages(root)]
    hours = sum(one.hours for one in all_of_it)
    if hours <= LIMIT:
        return None
    names = " ".join(sorted({one.stage.name for one in all_of_it if one.lines}))
    return (
        f"about {hours:.1f} h of the long check wait, more than {LIMIT}, so no new feature (`feat`) is committed until "
        f"less does; every other type goes through. `bash scripts/quality.sh {names}` works it off"
    )


def said(one: Waits) -> str:
    """One line on what waits of a config."""
    went_by = (
        f"{STARTING} s a line, a starting value: no run has ended here yet"
        if one.pace is None
        else f"{one.pace:.1f} s a line, as earlier runs here took"
    )
    return f"{one.stage.config}: {one.lines} lines changed since {one.since} wait, about {one.hours:.1f} h ({went_by})"


def judged(message: str) -> int:
    """The hook's answer: 1 refuses the commit. A count that fails is told and holds nothing up."""
    for name in [name for name in os.environ if name.startswith("GIT_")]:
        del os.environ[name]  # git tells a hook its index by a path from the root, and this looks from the packages
    try:
        reason = refusal(ROOT, message)
    except (CopyError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"commit-msg: how much of the long check waits is not known: {error}", file=sys.stderr)
        return 0
    if reason is not None:
        print(f"commit-msg: {reason}", file=sys.stderr)
    return int(reason is not None)


def main(argv: list[str]) -> int:
    match argv:
        case ["msg", message_file]:
            return judged(Path(message_file).read_text(encoding="utf-8"))
        case []:
            every = [waiting(ROOT, stage, is_exact=True) for stage in stages(ROOT)]
            print(*map(said, every), sep="\n")
            print(
                f"In all about {sum(one.hours for one in every):.1f} h, an estimate. What is not committed is not"
                " counted; a commit moves on when a run of its stage ends with no gap."
            )
            return 0
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
