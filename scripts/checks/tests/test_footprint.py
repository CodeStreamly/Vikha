# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How light a copy is (footprint.py, #261): the README's table, the numbers recorded, and a growth refused."""

from __future__ import annotations

import json
from pathlib import Path

import footprint
import pytest
from footprint import ACCEPTED, DATA, README, growths
from footprint_file import Footprint, Measured, footprint_of, written
from parsing import Json, Unparsed, parse_json

NUMBERS = {
    "image_mb": 400.0,
    "server_memory_mib": 120.0,
    "database_memory_mib": 60.0,
    "others_memory_mib": 90.0,
    "server_cpu_percent": 0.4,
    "database_cpu_percent": 0.2,
    "others_cpu_percent": 0.6,
}
BEFORE = Measured("0.12.2", "2026-12-20", "a small server", NUMBERS)
MARKED = f"# Vikha\n\n{footprint.START}\n\n{footprint.END}\n\nThe rest.\n"


def grown(**changed: float) -> Footprint:
    """The release after BEFORE, with these numbers changed."""
    return Footprint(Measured("0.13.0", "2026-12-22", "a small server", {**NUMBERS, **changed}), BEFORE)


def repository(root: Path, held: Footprint, accepted: str = "[]") -> Path:
    """A repository with this footprint and a README that shows it."""
    (root / "Docs").mkdir()
    (root / "scripts/checks").mkdir(parents=True)
    (root / DATA).write_text(written(held))
    (root / ACCEPTED).write_text(accepted)
    (root / README).write_text(MARKED)
    (root / "version.txt").write_text("0.13.0\n")
    footprint.main(["write"], root)
    return root


def test_the_readme_shows_the_release_the_machine_and_a_table_of_the_numbers(tmp_path: Path) -> None:
    root = repository(tmp_path, Footprint(BEFORE, None))
    assert (
        (root / README).read_text()
        == f"""# Vikha

{footprint.START}

Measured on release **0.12.2** (2026-12-20) on a small server, on a new copy with the demo workspace open. The image takes **400 MB** unpacked.

| At rest            | Memory  | CPU, of one core |
| ------------------ | ------- | ---------------- |
| The server         | 120 MiB | 0.4 %            |
| The database       | 60 MiB  | 0.2 %            |
| The other services | 90 MiB  | 0.6 %            |

{footprint.END}

The rest.
"""
    )
    assert footprint.main(["check"], root) == 0


def test_nothing_measured_yet_is_said_and_not_invented(tmp_path: Path) -> None:
    root = repository(tmp_path, Footprint(None, None))
    assert footprint.UNMEASURED in (root / README).read_text()
    assert footprint.main([], root) == 0


def test_a_readme_changed_by_hand_fails(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = repository(tmp_path, Footprint(BEFORE, None))
    (root / README).write_text((root / README).read_text().replace("120 MiB", "12 MiB"))
    assert footprint.main(["check"], root) == 1
    assert "README.md: its footprint is not the one of Docs/footprint.json" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("changed", "found"),
    [
        ({}, 0),
        ({"image_mb": 440.0}, 0),
        ({"image_mb": 440.1}, 1),
        ({"server_memory_mib": 150.0}, 0),
        ({"server_memory_mib": 150.1}, 1),
        ({"database_memory_mib": 80.0}, 0),  # a third more, yet within the floor of 20 MiB
        ({"database_memory_mib": 80.1}, 1),
        ({"server_cpu_percent": 1.4}, 0),
        ({"server_cpu_percent": 1.5}, 1),
        ({"image_mb": 100.0, "server_memory_mib": 10.0}, 0),
    ],
)
def test_a_number_may_grow_up_to_its_share_and_its_floor(changed: dict[str, float], found: int) -> None:
    assert len(growths(grown(**changed), {})) == found


def test_a_jump_fails_with_the_old_and_the_new_value(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = repository(tmp_path, grown(server_memory_mib=200.0))
    assert footprint.main(["check"], root) == 1
    said = capsys.readouterr().err
    assert "the server's memory grew from 120 MiB (0.12.2) to 200 MiB (0.13.0), more than 25%" in said


@pytest.mark.parametrize(
    ("step", "code"),
    [
        ({"after": "0.12.2", "upTo": 200}, 0),
        ({"after": "0.12.2", "upTo": 199}, 1),
        ({"after": "0.12.1", "upTo": 200}, 1),
    ],
)
def test_an_accepted_growth_passes_up_to_its_number_and_after_its_release_only(
    tmp_path: Path, step: dict[str, Json], code: int
) -> None:
    entries: Json = [{"metric": "server_memory_mib", **step, "why": "a cache of the plan"}]
    root = repository(tmp_path, grown(server_memory_mib=200.0), json.dumps(entries))
    assert footprint.main(["check"], root) == code


@pytest.mark.parametrize("accepted", ["{", "{}", "[1]", '[{"metric": "image_mb", "after": "0.12.2", "upTo": 500}]'])
def test_an_acceptance_without_its_reason_or_shape_fails(tmp_path: Path, accepted: str) -> None:
    assert footprint.main(["check"], repository(tmp_path, Footprint(BEFORE, None), accepted)) == 1


def record(root: Path, numbers: Json) -> int:
    """`record` with these numbers over main's file, which holds BEFORE."""
    (root / "numbers.json").write_text(json.dumps(numbers))
    (root / "main.json").write_text(written(Footprint(BEFORE, None)))
    return footprint.main(["record", str(root / "numbers.json"), str(root / "main.json")], root)


def test_a_second_measurement_is_still_compared_with_the_release_on_main(tmp_path: Path) -> None:
    root = repository(tmp_path, grown(server_memory_mib=300.0))
    numbers: Json = {**NUMBERS, "server_memory_mib": 310.0}
    assert record(root, {"machine": "a runner", "numbers": numbers}) == 0
    held = footprint_of((root / DATA).read_text())
    assert isinstance(held, Footprint)
    assert held.measured is not None
    assert [held.measured.release, held.measured.machine, held.previous] == ["0.13.0", "a runner", BEFORE]
    assert "| The server         | 310 MiB |" in (root / README).read_text()
    assert footprint.main(["check"], root) == 1


@pytest.mark.parametrize(
    "numbers", [{"machine": "a runner", "numbers": {"image_mb": 1}}, {"machine": "", "numbers": dict(NUMBERS)}, 5]
)
def test_a_measurement_with_something_missing_is_not_recorded(tmp_path: Path, numbers: Json) -> None:
    root = repository(tmp_path, Footprint(BEFORE, None))
    kept = (root / DATA).read_text()
    assert [record(root, numbers), (root / DATA).read_text()] == [1, kept]


@pytest.mark.parametrize("text", ["{", "[]", '{"measured": 5, "previous": null}', '{"measured": null, "previous": 5}'])
def test_a_file_that_is_no_footprint_fails(tmp_path: Path, text: str) -> None:
    root = repository(tmp_path, Footprint(None, None))
    (root / DATA).write_text(text)
    assert [footprint.main([command], root) for command in ("check", "write")] == [1, 1]


def test_a_readme_without_its_marks_fails(tmp_path: Path) -> None:
    root = repository(tmp_path, Footprint(None, None))
    (root / README).write_text("# Vikha\n")
    assert [footprint.main([command], root) for command in ("check", "write")] == [1, 1]


def test_the_file_is_read_back_as_it_was_written() -> None:
    held = grown(image_mb=410.5)
    assert footprint_of(written(held)) == held
    assert not isinstance(parse_json(written(held)), Unparsed)


def test_an_unknown_command_shows_the_usage() -> None:
    assert footprint.main(["measure"]) == 2
