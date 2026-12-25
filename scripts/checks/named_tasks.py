# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""No open task lacks its shape, label, milestone or epic: the quality stage `named-tasks` (#474).

A pull of the board (`tasks_pull.py`) keeps the tasks it named with their reasons (`task_shape.py`) in the record it
leaves beside the task copy (`pull_news.SEEN`), and a mark set by the first pull that named no task but the `KNOWN`
ones. The mark stays through every later pull. This stage reads that one file and asks GitHub nothing. Until the mark
is set it only says what is named; from then on it refuses a named task that is not known, and a known one no longer
named, so `KNOWN` only shrinks. With no record (a fresh clone, GitHub Actions) there is nothing to hold.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

from parsing import Json, Unparsed
from pull_news import NAMED, SEEN, UNREADABLE, recorded
from repo import ROOT

BUILT = "built with more than seven criteria, its tests named by their numbers"
# the open tasks a pull may go on naming until they close, each with its reason
KNOWN = {434: BUILT, 444: BUILT}


@dataclass(frozen=True)
class Named:
    """What a pull keeps of the tasks it named: the reasons of each, and whether a pull ever named only known ones."""

    held: bool
    tasks: dict[int, list[str]]


def reasons(value: Json) -> list[str] | None:
    """One task's kept reasons, when they are a list of texts."""
    if not isinstance(value, list):
        return None
    texts = [reason for reason in value if isinstance(reason, str)]
    return texts if len(texts) == len(value) else None


def entries(value: Json) -> Named | Unparsed:
    """The kept names read back, or why `value` is not that."""
    wrong = Unparsed(f"{UNREADABLE}: the tasks it named are not issues' numbers with their reasons")
    if not isinstance(value, dict):
        return wrong
    held, named = value.get("held"), value.get("tasks")
    if not isinstance(held, bool) or not isinstance(named, dict):
        return wrong
    found = {number: reasons(why) for number, why in named.items()}
    tasks = {int(number): why for number, why in found.items() if number.isdecimal() and why is not None}
    return Named(held, tasks) if len(tasks) == len(found) else wrong


def read(data: bytes) -> Named | Unparsed | None:
    """What the last pull kept of the tasks it named; None for a record written before a pull kept them."""
    document = recorded(data)
    if isinstance(document, Unparsed):
        return document
    return entries(document[NAMED]) if NAMED in document else None


def kept(lacking: dict[int, list[str]], before: bytes | None) -> Json:
    """What a pull that names `lacking` keeps for the stage, after a pull that left the record `before`, if any."""
    last = None if before is None else read(before)
    held = (isinstance(last, Named) and last.held) or lacking.keys() <= KNOWN.keys()
    tasks: dict[str, Json] = {str(number): list(why) for number, why in lacking.items()}
    return {"held": held, "tasks": tasks}


def unknown(named: Named) -> list[str]:
    """Each named task that is not a known one, with what it lacks."""
    return [f"#{number}: {'; '.join(why)}" for number, why in sorted(named.tasks.items()) if number not in KNOWN]


def refusals(named: Named) -> list[str]:
    """Why the gate stops: the tasks to put right, then the known ones a pull names no more."""
    return [
        *(f"{task}: put it right on the board, then pull" for task in unknown(named)),
        *(
            f"#{number}: a pull no longer names it: remove it from KNOWN in scripts/checks/named_tasks.py"
            for number in sorted(KNOWN.keys() - named.tasks.keys())
        ),
    ]


def report(named: Named) -> int:
    """Say what the last pull named; 1 when the mark is set and something is refused."""
    refused = refusals(named) if named.held else []
    for line in refused:
        print(f"refused: {line}")
    if not named.held:
        for task in unknown(named):
            print(f"notice: {task}")
        print("held once a pull names no task but the known ones")
    print(f"{len(named.tasks)} tasks named, {len(refused)} refused")
    return 1 if refused else 0


def check(place: Path = ROOT / SEEN) -> int:
    if not place.is_file():
        print("no pull of the board in this copy: nothing to hold")
        return 0
    named = read(place.read_bytes())
    if isinstance(named, Unparsed):
        print(f"refused: {named.reason}: pull the board again")
        return 1
    if named is None:
        print("the last pull kept no names: pull the board to have them")
        return 0
    return report(named)


if __name__ == "__main__":
    sys.exit(check())
