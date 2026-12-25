# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The numbers read from a running copy (footprint_measure.py, #261), over a docker and a copy in memory."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import footprint_measure
import pytest
from copy_state import Answer, CopyError, Door
from footprint_measure import Clock, MeasureError, Reading, at_rest, machine, measure, opened, reading

MIB = 2**20
INFO = {"NCPU": 4, "MemTotal": 16 * 2**30, "OperatingSystem": "Ubuntu 24.04", "Architecture": "x86_64"}


def cgroup(cpu: int, memory: int, cache: int = 0) -> str:
    """The three files' text, as `cat` joins them."""
    return f"usage_usec {cpu}\nuser_usec 5\n{memory}\nanon 7\ninactive_file {cache}\nactive_file 9\n"


@dataclass
class FakeDocker:
    """A docker whose copy uses 1 % of a core per service and 100 MiB, 40 of them page cache, and its clock."""

    services: str = "gantt\ndb\nbackup\nupdater\n"
    sizes: str = "0\n150000000\n250400000\n"
    info: str = json.dumps(INFO)
    seconds: float = 0
    slept: list[float] = field(default_factory=list)

    def sleep(self, seconds: float) -> None:
        """The time passes at once."""
        self.slept.append(seconds)
        self.seconds += seconds

    def __call__(self, call: list[str]) -> subprocess.CompletedProcess[str]:
        """What docker prints for the call."""
        match call:
            case ["image", "history", *_]:
                said = self.sizes
            case ["compose", "ps", *_]:
                said = self.services
            case ["compose", "exec", *_]:
                said = cgroup(int(self.seconds * 10_000), 100 * MIB, 40 * MIB)
            case _:
                said = self.info
        return subprocess.CompletedProcess(call, 0 if said else 1, said, "" if said else "no such thing")


def clock_of(docker: FakeDocker) -> Clock:
    """The clock that moves as the fake sleeps."""
    return Clock(lambda: docker.seconds, docker.sleep)


def test_a_copy_is_read_six_times_over_five_minutes_after_three_at_rest() -> None:
    docker = FakeDocker()
    assert measure(docker, "vikha:900.0.3", clock_of(docker)) == {
        "image_mb": 400.4,
        "server_memory_mib": 60.0,
        "database_memory_mib": 60.0,
        "others_memory_mib": 120.0,
        "server_cpu_percent": 1.0,
        "database_cpu_percent": 1.0,
        "others_cpu_percent": 2.0,
    }
    assert docker.slept == [180, 60, 60, 60, 60, 60]


def test_one_high_reading_does_not_move_the_memory_and_the_cpu_is_the_whole_time() -> None:
    kept = [Reading(0, 0, 50 * MIB), Reading(60, 2_000_000, 900 * MIB), Reading(120, 3_000_000, 52 * MIB)]
    found = at_rest({"gantt": kept, "db": kept})
    assert [found["server_memory_mib"], found["server_cpu_percent"], found["others_memory_mib"]] == [52.0, 2.5, 0.0]


@pytest.mark.parametrize(
    ("docker", "why"),
    [
        (FakeDocker(services="gantt\nbackup\n"), "not running: db"),
        (FakeDocker(sizes="0\n0\n"), "the layers of vikha have no size"),
        (FakeDocker(sizes=""), "docker image history .* failed: no such thing"),
    ],
)
def test_a_copy_that_cannot_be_measured_says_why(docker: FakeDocker, why: str) -> None:
    with pytest.raises(MeasureError, match=why):
        measure(docker, "vikha", clock_of(docker))


def test_a_machine_without_cgroup_v2_is_refused() -> None:
    with pytest.raises(MeasureError, match="v2 needed"):
        reading("cat: /sys/fs/cgroup/cpu.stat: No such file or directory", 0)


def test_the_machine_is_named_by_what_it_is() -> None:
    cpu = "processor\t: 0\nmodel name\t: An Eight Core CPU\n"
    assert [machine(FakeDocker(), "a runner", cpu), machine(FakeDocker(), "a runner", "")] == [
        "a runner (4 CPUs, An Eight Core CPU, 16 GiB, Ubuntu 24.04, x86_64)",
        "a runner (4 CPUs, 16 GiB, Ubuntu 24.04, x86_64)",
    ]


def test_a_docker_that_does_not_describe_the_machine_is_refused() -> None:
    with pytest.raises(MeasureError, match="did not describe the machine"):
        machine(FakeDocker(info="{}"), "a runner", "")


@dataclass
class FakePage:
    """The copy's few routes an open page asks; its stream of changes ends as `stream` says."""

    stream: Answer = field(default_factory=lambda: Answer(401, "{}"))
    asked: list[tuple[str, str]] = field(default_factory=list)

    def ask(self, call: str, body: str, cookie: str) -> Answer:
        """The answer, the call and its cookie kept."""
        self.asked.append((call, cookie))
        if call == "GET /api/changes":
            return self.stream
        return Answer(200, "{}", ("who=Nadia; Path=/; Secure",) if call == "POST /api/who" else ())


def test_the_demo_is_entered_read_and_followed_as_an_open_page_does(monkeypatch: pytest.MonkeyPatch) -> None:
    page = FakePage()
    followed: list[str] = []

    def follow(_door: Door, cookie: str) -> None:
        followed.append(cookie)

    monkeypatch.setattr(footprint_measure, "follow", follow)
    opened(page).join()
    asked = [("POST /api/who", ""), ("POST /api/workspaces", "who=Nadia"), ("GET /api/plan", "who=Nadia")]
    assert [page.asked, followed] == [asked, ["who=Nadia"]]


def test_a_stream_the_copy_refuses_ends_the_page() -> None:
    with pytest.raises(CopyError, match="GET /api/changes answered 401"):
        footprint_measure.follow(FakePage(), "who=Nadia")


@dataclass
class FakeThread:
    """The open page's thread, alive or not."""

    alive: bool

    def is_alive(self) -> bool:
        """Whether the page still follows the copy."""
        return self.alive


@pytest.mark.parametrize("alive", [True, False])
def test_the_numbers_are_printed_only_when_the_page_stayed_open(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], alive: bool
) -> None:
    def followed(_door: Door) -> FakeThread:
        return FakeThread(alive)

    def measured(_run: object, _image: str, _clock: Clock) -> dict[str, float]:
        return {"image_mb": 1.5}

    monkeypatch.setattr(footprint_measure, "opened", followed)
    monkeypatch.setattr(footprint_measure, "measure", measured)
    monkeypatch.setattr(footprint_measure, "docker", FakeDocker())
    monkeypatch.setattr(footprint_measure, "CPU_INFO", Path("/nowhere"))
    monkeypatch.setenv("FOOTPRINT_MACHINE", "a runner")
    assert footprint_measure.main(["http://127.0.0.1:1", "vikha"]) == (0 if alive else 1)
    line = '{"machine": "a runner (4 CPUs, 16 GiB, Ubuntu 24.04, x86_64)", "numbers": {"image_mb": 1.5}}\n'
    assert capsys.readouterr().out == (line if alive else "")


def test_no_address_shows_the_usage() -> None:
    assert footprint_measure.main([]) == 2
