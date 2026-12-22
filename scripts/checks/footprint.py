# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How light a copy of Vikha is: the numbers the README shows, and whether a release grew by too much (#261).

`Docs/footprint.json` holds the last release's numbers and the ones of the release before it; the README's table is
drawn from it between its two marks and is never written by hand. `.github/workflows/footprint.yml` measures a new copy
(`footprint.sh`) on every release pull request and records the result there; the stage `footprint` fails when the
README is behind the file, or when a number grew past its share and its floor (METRICS) since the release before.

A growth that is meant is accepted on main in `scripts/checks/footprint-accepted.json`, for one step only:
`{"metric": "server_memory_mib", "after": "<the release before>", "upTo": <number>, "why": "<the reason>"}`.

    python3 scripts/checks/footprint.py check                          the stage
    python3 scripts/checks/footprint.py write                          the README's table drawn again from the file
    python3 scripts/checks/footprint.py record <numbers> <main's file>  the measured numbers put in, as version.txt's

Standard library only: GitHub Actions runs it on the runner's own python3.
"""

from __future__ import annotations

import sys
from datetime import UTC, datetime
from pathlib import Path

from footprint_file import METRICS, Footprint, Measured, footprint_of, measured_of, written
from parsing import Unparsed, parse_json
from repo import ROOT, report

DATA = "Docs/footprint.json"
ACCEPTED = "scripts/checks/footprint-accepted.json"
README = "README.md"
START, END = "[//]: # 'footprint-start'", "[//]: # 'footprint-end'"
WRITE = "python3 scripts/checks/footprint.py write"
UNMEASURED = "Not measured yet: the next release measures a copy and fills this in."
ROWS = (("The server", "server"), ("The database", "database"), ("The other services", "others"))


def table(rows: list[tuple[str, str, str]]) -> list[str]:
    """A Markdown table, its first row the heading, padded as Prettier pads it."""
    widths = [max(len(row[column]) for row in rows) for column in range(3)]
    lines = [[cell.ljust(width) for cell, width in zip(row, widths, strict=True)] for row in rows]
    lines.insert(1, ["-" * width for width in widths])
    return [f"| {' | '.join(line)} |" for line in lines]


def drawn(measured: Measured | None) -> str:
    """What stands between the README's two marks."""
    if measured is None:
        return UNMEASURED
    numbers = measured.numbers
    rows = [("At rest", "Memory", "CPU, of one core")]
    rows += [
        (name, f"{numbers[f'{part}_memory_mib']:.0f} MiB", f"{numbers[f'{part}_cpu_percent']:.1f} %")
        for name, part in ROWS
    ]
    intro = (
        f"Measured on release **{measured.release}** ({measured.date}) on {measured.machine}, on a new copy with the "
        f"demo workspace open. The image takes **{numbers['image_mb']:.0f} MB** unpacked."
    )
    return "\n".join([intro, "", *table(rows)])


def redrawn(readme: str, measured: Measured | None) -> str | Unparsed:
    """The README with its table drawn from the numbers, or why it has no place for it."""
    before, start, rest = readme.partition(START)
    _, end, after = rest.partition(END)
    if not start or not end:
        return Unparsed(f"no {START} ... {END}")
    return f"{before}{START}\n\n{drawn(measured)}\n\n{END}{after}"


def accepted_of(text: str) -> dict[tuple[str, str], float] | Unparsed:
    """How far each accepted number may go, by its metric and the release it grew after."""
    document = parse_json(text)
    if isinstance(document, Unparsed):
        return document
    if not isinstance(document, list):
        return Unparsed("not a list")
    found: dict[tuple[str, str], float] = {}
    for entry in document:
        held = entry if isinstance(entry, dict) else {}
        metric, after, up_to, why = (held.get(key) for key in ("metric", "after", "upTo", "why"))
        if metric not in {one.key for one in METRICS} or not after or not why or not isinstance(up_to, int | float):
            return Unparsed("an entry names a known `metric`, `after` (a release), `upTo` (a number) and `why`")
        found[str(metric), str(after)] = up_to
    return found


def growths(footprint: Footprint, accepted: dict[tuple[str, str], float]) -> list[str]:
    """Each number that grew by more than it may since the release before, with the old and the new one."""
    new, old = footprint.measured, footprint.previous
    if new is None or old is None:
        return []
    found: list[str] = []
    for metric in METRICS:
        was, now = old.numbers[metric.key], new.numbers[metric.key]
        within = now <= was * (1 + metric.share) or now - was <= metric.floor
        if within or now <= accepted.get((metric.key, old.release), 0):
            continue
        found.append(
            f"{DATA}: {metric.name} grew from {was:g} {metric.unit} ({old.release}) to {now:g} {metric.unit} "
            f"({new.release}), more than {metric.share:.0%}: make it lighter, or accept {metric.key} in {ACCEPTED}"
        )
    return found


def check(root: Path) -> int:
    """The stage: the README shows the file's numbers, and none grew by too much."""
    footprint = footprint_of((root / DATA).read_text(encoding="utf-8"))
    accepted = accepted_of((root / ACCEPTED).read_text(encoding="utf-8"))
    if isinstance(footprint, Unparsed):
        return report([f"{DATA}: {footprint.reason}"], "the footprint cannot be read")
    if isinstance(accepted, Unparsed):
        return report([f"{ACCEPTED}: {accepted.reason}"], "the accepted growths cannot be read")
    readme = (root / README).read_text(encoding="utf-8")
    wanted = redrawn(readme, footprint.measured)
    found = growths(footprint, accepted)
    if isinstance(wanted, Unparsed):
        found.append(f"{README}: {wanted.reason}")
    elif wanted != readme:
        found.append(f"{README}: its footprint is not the one of {DATA}: run {WRITE}")
    return report(found, f"{len(METRICS)} numbers, {len(found)} findings")


def write(root: Path) -> int:
    """The README's table drawn again from the file."""
    footprint = footprint_of((root / DATA).read_text(encoding="utf-8"))
    if isinstance(footprint, Unparsed):
        return report([f"{DATA}: {footprint.reason}"], "nothing written")
    wanted = redrawn((root / README).read_text(encoding="utf-8"), footprint.measured)
    if isinstance(wanted, Unparsed):
        return report([f"{README}: {wanted.reason}"], "nothing written")
    (root / README).write_text(wanted, encoding="utf-8")
    return 0


def record(root: Path, numbers: str, main_file: str) -> int:
    """The numbers just measured put in as version.txt's release, over the ones main holds, and the README drawn.

    @invariant What a number is compared with is always the last release on main, never an earlier measurement of the
    same pull request, so measuring it again cannot hide a growth.
    """
    now = parse_json(numbers)
    base = footprint_of(main_file)
    held = now if isinstance(now, dict) else {}
    release = (root / "version.txt").read_text(encoding="utf-8").strip()
    today = datetime.now(UTC).date().isoformat()
    measured = measured_of({**held, "release": release, "date": today})
    if isinstance(measured, Unparsed) or isinstance(base, Unparsed):
        reasons = [one.reason for one in (measured, base) if isinstance(one, Unparsed)]
        return report([f"{DATA}: {reason}" for reason in reasons], "nothing recorded")
    (root / DATA).write_text(written(Footprint(measured, base.measured)), encoding="utf-8")
    return write(root)


def main(argv: list[str], root: Path = ROOT) -> int:
    match argv:
        case ["check"] | []:
            return check(root)
        case ["write"]:
            return write(root)
        case ["record", numbers, main_file]:
            texts = [Path(name).read_text(encoding="utf-8") for name in (numbers, main_file)]
            return record(root, texts[0], texts[1])
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
