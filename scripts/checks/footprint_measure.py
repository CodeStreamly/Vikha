# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The numbers of a running copy at rest with its demo workspace open (footprint.sh starts the copy; #261).

It enters the copy by an invented name, makes a workspace from the example, reads the plan and follows the stream of
changes as an open page does. After REST seconds (the demo's writes, the first dump and the first garbage collections
are over) it reads each container READINGS times, STEP seconds apart. Both numbers come from the container's own cgroup
(v2):

- memory: `memory.current` less `inactive_file`, what `docker stats` shows; the median of the readings;
- CPU: `usage_usec` at the last reading less the first, as a share of one core over that time. A running total, so
  the short work between two readings (a health check, a dump's timer) counts and no single moment decides.

Every other running service counts together as «others» (the updater, the dumps, the folder's copier). The image's size
is the sum of its layers unpacked.

    python3 footprint_measure.py <the copy's address> <its image>    run in the copy's folder; prints the numbers

Standard library only: GitHub Actions runs it on the runner's own python3.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from statistics import median
from threading import Thread
from urllib.parse import urlsplit

from copy_state import Browser, CopyError, Door, HttpDoor
from parsing import Json, Unparsed, group, parse_json

type Runner = Callable[[list[str]], subprocess.CompletedProcess[str]]

NAME, WORKSPACE = "Nadia", "Acme"
REST, READINGS, STEP = 180, 6, 60
DOCKER_SECONDS = 60  # for one call
SERVICES = {"gantt": "server", "db": "database"}
CGROUP = [f"/sys/fs/cgroup/{name}" for name in ("cpu.stat", "memory.current", "memory.stat")]
USAGE = re.compile(r"^usage_usec (\d+)$", re.MULTILINE)
CURRENT = re.compile(r"^(\d+)$", re.MULTILINE)
CACHE = re.compile(r"^inactive_file (\d+)$", re.MULTILINE)
MODEL = re.compile(r"^model name\s*: (.+)$", re.MULTILINE)
CPU_INFO = Path("/proc/cpuinfo")


class MeasureError(Exception):
    """Docker or the copy did not give a number."""


@dataclass(frozen=True)
class Clock:
    """The time a measurement takes."""

    now: Callable[[], float] = time.monotonic
    sleep: Callable[[float], None] = time.sleep


@dataclass(frozen=True)
class Reading:
    """A container at one moment: when, the CPU time it has used so far (microseconds) and its memory (bytes)."""

    at: float
    cpu: int
    memory: int


def docker(call: list[str]) -> subprocess.CompletedProcess[str]:
    """One docker command, run in the copy's folder."""
    return subprocess.run(["docker", *call], capture_output=True, text=True, check=False, timeout=DOCKER_SECONDS)  # noqa: S603,S607


def said(run: Runner, call: list[str]) -> str:
    """What docker answers; a MeasureError with its reason when it fails."""
    done = run(call)
    if done.returncode != 0:
        message = f"docker {' '.join(call)} failed: {done.stderr.strip()}"
        raise MeasureError(message)
    return done.stdout


def image_mb(run: Runner, image: str) -> float:
    """The image's layers unpacked, in MB (10^6 bytes)."""
    sizes = said(run, ["image", "history", "--human=false", "--format", "{{.Size}}", image]).split()
    total = sum(int(size) for size in sizes)
    if total == 0:
        message = f"the layers of {image} have no size"
        raise MeasureError(message)
    return round(total / 1e6, 1)


def reading(text: str, at: float) -> Reading:
    """The three cgroup files' text, one after another, as a reading."""
    usage, current, cache = USAGE.search(text), CURRENT.search(text), CACHE.search(text)
    if usage is None or current is None or cache is None:
        message = f"the container's cgroup (v2 needed) reads: {text[:200]!r}"
        raise MeasureError(message)
    return Reading(at, int(group(usage)), int(group(current)) - int(group(cache)))


def readings(run: Runner, clock: Clock) -> dict[str, list[Reading]]:
    """Each running service's readings over the time at rest."""
    services = said(run, ["compose", "ps", "--services", "--status", "running"]).split()
    missing = [service for service in SERVICES if service not in services]
    if missing:
        message = f"not running: {', '.join(missing)}"
        raise MeasureError(message)
    found: dict[str, list[Reading]] = {service: [] for service in services}
    for turn in range(READINGS):
        if turn > 0:
            clock.sleep(STEP)
        for service, kept in found.items():
            text = said(run, ["compose", "exec", "-T", service, "cat", *CGROUP])
            kept.append(reading(text, clock.now()))
    return found


def at_rest(found: dict[str, list[Reading]]) -> dict[str, float]:
    """The memory and CPU of the server, of the database and of the other services together."""
    parts = (*SERVICES.values(), "others")
    totals = {f"{part}_{what}": 0.0 for what in ("memory_mib", "cpu_percent") for part in parts}
    for service, kept in found.items():
        part = SERVICES.get(service, "others")
        first, last = kept[0], kept[-1]
        totals[f"{part}_memory_mib"] += median(one.memory for one in kept) / 2**20
        totals[f"{part}_cpu_percent"] += (last.cpu - first.cpu) / 1e6 / (last.at - first.at) * 100
    return {key: round(value, 1 if key.endswith("mib") else 2) for key, value in totals.items()}


def machine(run: Runner, label: str, cpu_info: str) -> str:
    """The machine in words: its label, processors, memory, system and architecture, never its own name."""
    info = parse_json(said(run, ["info", "--format", "{{json .}}"]))
    if isinstance(info, Unparsed) or not isinstance(info, dict) or not isinstance(info.get("MemTotal"), int):
        message = "docker info did not describe the machine"
        raise MeasureError(message)
    model = MODEL.search(cpu_info)
    named = f", {group(model).strip()}" if model else ""
    memory = f"{int(str(info['MemTotal'])) / 2**30:.0f} GiB"
    return (
        f"{label} ({info.get('NCPU')} CPUs{named}, {memory}, {info.get('OperatingSystem')}, {info.get('Architecture')})"
    )


def follow(door: Door, cookie: str) -> None:
    """The page's stream of changes, opened again each time the server ends it, as a browser does."""
    while True:
        answer = door.ask("GET /api/changes", "", cookie)
        if answer.status != 200:
            message = f"GET /api/changes answered {answer.status}"
            raise CopyError(message)
        time.sleep(1)


def opened(door: Door) -> Thread:
    """The demo workspace made, read and followed as an open page has it."""
    browser = Browser(door)
    browser.enter(NAME)
    browser.make(WORKSPACE, "example")
    browser.ask("GET /api/plan")
    cookie = "; ".join(f"{name}={value}" for name, value in browser.cookies.items())
    page = Thread(target=follow, args=(door, cookie), daemon=True)
    page.start()
    return page


def measure(run: Runner, image: str, clock: Clock) -> dict[str, float]:
    """The image's size and the copy at rest."""
    size = image_mb(run, image)
    clock.sleep(REST)
    return {"image_mb": size, **at_rest(readings(run, clock))}


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        page = opened(HttpDoor(urlsplit(argv[0]).netloc))
        numbers: Json = dict(measure(docker, argv[1], Clock()))
        cpu_info = CPU_INFO.read_text(encoding="utf-8") if CPU_INFO.is_file() else ""
        where = machine(docker, os.environ.get("FOOTPRINT_MACHINE", "a machine"), cpu_info)
    except (MeasureError, CopyError, OSError, subprocess.TimeoutExpired) as error:
        print(f"footprint: {error}", file=sys.stderr)
        return 1
    if not page.is_alive():
        print("footprint: the open page lost the copy's stream of changes", file=sys.stderr)
        return 1
    answer: Json = {"machine": where, "numbers": numbers}
    print(json.dumps(answer))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
