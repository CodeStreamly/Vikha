# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a new version of Vikha answers held against what the last Stable answered on the same data (from_stable.sh).

Everything that was in an answer must still be there with the same value; what the new version adds is no difference.
An entry of a list is known by its `id` or its `key`, and by all of itself where the list gives its entries neither;
the order counts only in the lists named `ordered`. A fault says where it is in full, as
`Acme: /api/plan plan.items[HARB-1].title`; a place that may differ is named for every workspace and every entry at
once, as `/api/plan plan.items.title`. Standard library only: GitHub Actions runs it on the runner's own python3.
"""

from __future__ import annotations

import json
from collections.abc import Collection, Iterator
from dataclasses import dataclass

from copy_state import part
from parsing import Json

SHOWN = 120


@dataclass(frozen=True)
class Place:
    """Where a value stands: the name it may be left out by, and the words a person finds it by."""

    name: str
    words: str

    def field(self, key: str) -> Place:
        """A field of the object here."""
        joint = "" if self.name.endswith(" ") else "."
        return Place(f"{self.name}{joint}{key}", f"{self.words}{joint}{key}")

    def entry(self, called: str) -> Place:
        """An entry of the list here: the list's own name holds for each of them."""
        return Place(self.name, f"{self.words}[{called}]")


def spelt(value: Json) -> str:
    """A value as a fault shows it, cut when it is long."""
    text = json.dumps(value, ensure_ascii=False)
    return text if len(text) <= SHOWN else f"{text[:SHOWN]}…"


def naming_field(entries: list[Json]) -> str | None:
    """The field that tells the entries of a list apart, `id` or `key`; None when neither does."""
    for name in ("id", "key"):
        names = {one.get(name) for one in entries if isinstance(one, dict) and isinstance(one.get(name), str)}
        if entries and len(names) == len(entries):
            return name
    return None


@dataclass(frozen=True)
class Comparison:
    """How answers are held against each other: the places that may differ, and the lists whose order is a record."""

    left: Collection[str]
    ordered: Collection[str] = ()

    def faults(self, place: Place, was: Json, now: Json) -> Iterator[str]:
        """What was there and is gone or changed, a line each."""
        if place.name in self.left:
            return
        match was, now:
            case dict(), dict():
                yield from self.in_object(place, was, now)
            case list(), list():
                yield from self.in_list(place, was, now)
            case _ if json.dumps(was) != json.dumps(now):
                yield f"{place.words} was {spelt(was)} and is now {spelt(now)}"

    def in_object(self, place: Place, was: dict[str, Json], now: dict[str, Json]) -> Iterator[str]:
        """The faults of an object's fields."""
        for key, value in was.items():
            at = place.field(key)
            if key in now:
                yield from self.faults(at, value, now[key])
            elif at.name not in self.left:
                yield f"{at.words} is gone, it was {spelt(value)}"

    def in_list(self, place: Place, was: list[Json], now: list[Json]) -> Iterator[str]:
        """The faults of a list's entries, known by name or each by all of itself."""
        name = naming_field(was)
        if name is None:
            yield from self.among(place, was, now)
            return
        there = {one.get(name): one for one in now if isinstance(one, dict)}
        names = [one[name] for one in was if isinstance(one, dict)]
        for called, value in zip(names, was, strict=True):
            at = place.entry(str(called))
            if called in there:
                yield from self.faults(at, value, there[called])
            else:
                yield f"{at.words} is gone, it was {spelt(value)}"
        kept = [called for called in there if called in names]
        if place.name in self.ordered and kept != [called for called in names if called in there]:
            yield f"{place.words} stands in another order: it was {spelt(names)} and is now {spelt(kept)}"

    def among(self, place: Place, was: list[Json], now: list[Json]) -> Iterator[str]:
        """The faults of entries with no name: each must be found whole among those there now, no two in one."""
        rest = list(now)
        for number, value in enumerate(was):
            at = place.entry(str(number))
            same = next((index for index, one in enumerate(rest) if not any(self.faults(at, value, one))), None)
            if same is None:
                yield f"{at.words} is gone or changed, it was {spelt(value)}"
            else:
                rest.pop(same)


def answered(asked: str, status: Json, answer: dict[str, Json]) -> str:
    """The fault of an answer with another status than it had."""
    body = spelt(answer.get("body"))
    return f"{asked} answered {spelt(status)} and now answers {spelt(answer.get('status'))}: {body}"


def differences(was: dict[str, Json], now: dict[str, Json], comparison: Comparison) -> list[str]:
    """What the last Stable answered and the new version does not, a line each; the answers by where they were asked."""
    found: list[str] = []
    for asked in was:
        before, after = part(was, asked), part(now, asked)
        if before.get("status") == after.get("status"):
            place = Place(f"{asked.rpartition(': ')[2]} ", f"{asked} ")
            found += comparison.faults(place, before.get("body"), after.get("body"))
        else:
            found.append(answered(asked, before.get("status"), after))
    return found
