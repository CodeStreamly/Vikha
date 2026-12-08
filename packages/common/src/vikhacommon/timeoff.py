"""The team's shared time off calendar: its events and who each one is for. Pure: no I/O.

An event counts for a person when its title holds their name or one of their aliases as a whole word,
e.g. «Vacation — Anna».
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import date
from typing import NamedTuple


class TimeOff(NamedTuple):
    """An event in the time off calendar, first and last day inclusive.

    `creator`: who put the event in the calendar (their Google email; "" when the source does not say, as the
    iCal address never does). `hours`: for an event inside one day, how long it lasts; None for whole days."""

    summary: str
    first: date
    last: date
    creator: str = ""
    hours: float | None = None


def is_for(event: TimeOff, names: Iterable[str]) -> bool:
    """The event's title names this person (any of their names, as a whole word, any case)."""
    return any(re.search(rf"\b{re.escape(n)}\b", event.summary, re.IGNORECASE) for n in names if n)


def day_range(who: str, value: str) -> tuple[date, date]:
    """A person's days off as config.toml writes them: «YYYY-MM-DD» or «YYYY-MM-DD..YYYY-MM-DD» -> (first, last),
    inclusive. A bad date raises ValueError naming the person."""
    first, _, last = value.partition("..")
    try:
        return date.fromisoformat(first), date.fromisoformat(last or first)
    except ValueError:
        raise ValueError(f"person {who}: bad away date {value!r}") from None
