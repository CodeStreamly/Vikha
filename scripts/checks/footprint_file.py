# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""`Docs/footprint.json`: the numbers kept of each release, how far each may grow, and the file read and written.

`footprint.py` says what they are for (#261). Standard library only, as it is.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

from parsing import Json, Unparsed, parse_json


@dataclass(frozen=True)
class Metric:
    """A number kept, and how far it may grow in one release: past `share` of the last one and past `floor`, both."""

    key: str
    name: str
    unit: str
    share: float
    floor: float


# The image is built, not sampled, so it is held tightest. Memory moves with the garbage collector and the kernel's
# page cache; CPU at rest is so small, and the runners' processors so different, that only a jump says anything.
METRICS = (
    Metric("image_mb", "the image", "MB", 0.10, 0),
    Metric("server_memory_mib", "the server's memory", "MiB", 0.25, 20),
    Metric("database_memory_mib", "the database's memory", "MiB", 0.25, 20),
    Metric("others_memory_mib", "the other services' memory", "MiB", 0.25, 20),
    Metric("server_cpu_percent", "the server's CPU", "%", 1.0, 1),
    Metric("database_cpu_percent", "the database's CPU", "%", 1.0, 1),
    Metric("others_cpu_percent", "the other services' CPU", "%", 1.0, 1),
)


@dataclass(frozen=True)
class Measured:
    """One release's numbers, by metric, with the day and the machine they were measured on."""

    release: str
    date: str
    machine: str
    numbers: dict[str, float]


@dataclass(frozen=True)
class Footprint:
    """The last release's numbers and those of the release before it; None where nothing was measured."""

    measured: Measured | None
    previous: Measured | None


def numbers_of(value: Json) -> dict[str, float] | Unparsed:
    """Every metric's number, or which one is missing or is no number."""
    held = value if isinstance(value, dict) else {}
    found: dict[str, float] = {}
    for metric in METRICS:
        number = held.get(metric.key)
        if isinstance(number, bool) or not isinstance(number, int | float) or number < 0:
            return Unparsed(f"{metric.key} is not a number of 0 or more")
        found[metric.key] = number
    return found


def measured_of(value: Json) -> Measured | Unparsed | None:
    """One release's numbers as the file holds them; None for `null`."""
    if value is None:
        return None
    if not isinstance(value, dict):
        return Unparsed("a measurement is an object or null")
    numbers = numbers_of(value.get("numbers"))
    if isinstance(numbers, Unparsed):
        return numbers
    texts = [text for key in ("release", "date", "machine") if isinstance(text := value.get(key), str) and text]
    if len(texts) != 3:
        return Unparsed("a measurement names its release, date and machine")
    return Measured(texts[0], texts[1], texts[2], numbers)


def footprint_of(text: str) -> Footprint | Unparsed:
    """The file's text read, or why it is not a footprint."""
    document = parse_json(text)
    if isinstance(document, Unparsed):
        return document
    if not isinstance(document, dict) or not {"measured", "previous"} <= document.keys():
        return Unparsed("not an object with `measured` and `previous`")
    measured, previous = measured_of(document["measured"]), measured_of(document["previous"])
    if isinstance(measured, Unparsed):
        return measured
    return previous if isinstance(previous, Unparsed) else Footprint(measured, previous)


def as_json(measured: Measured | None) -> Json:
    """A release's numbers as the file keeps them."""
    if measured is None:
        return None
    numbers: Json = dict(measured.numbers)
    return {"release": measured.release, "date": measured.date, "machine": measured.machine, "numbers": numbers}


def written(footprint: Footprint) -> str:
    """The file's text."""
    document: Json = {"measured": as_json(footprint.measured), "previous": as_json(footprint.previous)}
    return json.dumps(document, indent=2) + "\n"
