# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How much of the long check (mutation) waits, which runs after a change is out and holds nothing up.

Of each Stryker config a `*:mutation-changed` stage of `scripts/quality.sh` runs, it counts the committed lines changed
since the commit the long check came to (`mutation_kept.py`) that are not looked at yet: the lines of a file whose
pieces are all done (`mutation_pieces.py`) wait no more, though the commit itself moves only after a whole run. What is
not committed yet is not counted. The time is an estimate, by what the last pieces of that config took in this copy, or
by a starting value, and says which. No Stryker is started.

    python scripts/checks/mutation_waits.py    how much waits, by config and in all
"""

from __future__ import annotations

import contextlib
import re
from pathlib import Path
from typing import NamedTuple

from mutation_book import per_line
from mutation_changed import begun_at, scope, work_on
from mutation_pieces import Pieces, length
from parsing import groups
from repo import ROOT
from stryker_run import CONFIG

# Seconds a changed line takes where no run has ended yet. On 1 January 2027 the server's took 1.8 in one go and were
# expected to take 2.4 to 3.8 by pieces, the page's 3.9.
STARTING = 3.0
STAGE = re.compile(r'^  "(\w+:mutation-changed)\|([^|]+)\|.*mutation_changed\.py ([^"]+)"$', re.MULTILINE)


class Waits(NamedTuple):
    """What of a config's long check waits."""

    config: str
    since: str
    lines: int
    pace: float | None

    @property
    def hours(self) -> float:
        """About how long it takes."""
        return self.lines * (STARTING if self.pace is None else self.pace) / 3600


def configs(root: Path) -> list[str]:
    """Every config the gate's stages of changed lines run, by its path from the root, as the gate itself lists them."""
    listed = groups(STAGE, (root / "scripts/quality.sh").read_text(encoding="utf-8"))
    return [f"{folder}/{config}" for _, folder, names in listed for config in names.split()]


def lengths(mutate: list[str]) -> dict[str, int]:
    """How many lines of each file these entries take."""
    found: dict[str, int] = {}
    for entry in mutate:
        file = entry.partition(":")[0]
        found[file] = found.get(file, 0) + length(entry)
    return found


def waiting(root: Path, path: str) -> Waits:
    """What waits of a config."""
    config = Path(path)
    with contextlib.chdir(root / config.parent):
        name = Path(config.name)
        read = CONFIG.validate_json(name.read_text(encoding="utf-8"))
        since, why = begun_at(name)
        touches = scope(read, since)
        changed = lengths(touches.mutate)
        if changed:
            pieces, own = Pieces(work_on(name, touches, is_part=True)), lengths(scope(read, "HEAD").mutate)
            changed = {file: many - own.get(file, 0) for file, many in changed.items() if pieces.is_open(file)}
        lines = sum(many for many in changed.values() if many > 0)
        return Waits(path, f"{since[:12]} ({why})", lines, per_line(Path(f"reports/mutation/took-{name.stem}.txt")))


def said(one: Waits) -> str:
    """One line on what waits of a config."""
    went_by = (
        f"{STARTING} s a line, a starting value: no run has ended here yet"
        if one.pace is None
        else f"{one.pace:.1f} s a line, as earlier runs here took"
    )
    return f"{one.config}: {one.lines} lines changed since {one.since} wait, about {one.hours:.1f} h ({went_by})"


def main() -> None:
    every = [waiting(ROOT, config) for config in configs(ROOT)]
    print(*map(said, every), sep="\n")
    print(
        f"In all about {sum(one.hours for one in every):.1f} h, an estimate. What is not committed is not counted; a"
        " commit moves on when a run of its stage has looked at every line."
    )


if __name__ == "__main__":
    main()
