# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One heavy run of the gate at a time on this machine, and the turn is free again however its holder ends."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

TURN = Path(__file__).resolve().parents[1] / "turn.sh"
# A run that says it goes, then goes on until its input is closed.
RUN = f""". {TURN}
is_somebody_here() {{ [[ "${{HERE:-}}" == yes ]]; }}
take_turn "$0" "$@"
echo "runs, ${{VIKHA_GATE_JOBS:-4}} stages at a time"
read -r _
exit 3
"""
GOES = "runs, 4 stages at a time"


def started(folder: Path, *stages: str, **settings: str) -> subprocess.Popen[str]:
    """A run of these stages in the queue of this folder."""
    script = folder / "run.sh"
    script.write_text(RUN, encoding="utf-8")
    kept = {name: value for name, value in os.environ.items() if not name.startswith("VIKHA_")}
    return subprocess.Popen(
        ["/bin/bash", str(script), *stages],
        env={**kept, "VIKHA_TURN": str(folder / "queue/heavy.turn"), **settings},
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )


def said(run: subprocess.Popen[str]) -> str:
    """The next line this run says."""
    assert run.stdout is not None
    return run.stdout.readline().strip()


def going(folder: Path) -> subprocess.Popen[str]:
    """A whole run in the queue of this folder that has the turn."""
    run = started(folder)
    assert said(run) == GOES
    return run


def ended(*runs: subprocess.Popen[str]) -> None:
    """Let these runs end, one after the other."""
    for run in runs:
        run.communicate(timeout=20)


def test_a_heavy_run_waits_for_the_one_that_goes_and_says_whose_it_is_however_long_its_path(tmp_path: Path) -> None:
    folder = tmp_path / "deeper" / ("a" * 90) / ("b" * 90)
    folder.mkdir(parents=True)
    first = going(folder)
    second = started(folder, "server:test")
    waiting = said(second)
    assert waiting.startswith(f"Another heavy run goes on this machine ({folder}/run.sh since ")
    ended(first)
    assert said(second) == GOES
    ended(second)


def test_the_turn_of_a_run_that_was_killed_is_free(tmp_path: Path) -> None:
    first = going(tmp_path)
    second = started(tmp_path, "image")
    assert "waiting for its end" in said(second)
    first.kill()
    assert said(second) == GOES
    ended(second, first)


@pytest.mark.parametrize(
    ("stages", "settings"),
    [(["ruff"], {}), (["server:lint", "web:test"], {}), (["--list"], {}), ([], {"VIKHA_TURN_TAKEN": "before"})],
)
def test_a_light_run_and_one_started_by_the_run_that_has_the_turn_wait_for_nobody(
    tmp_path: Path, stages: list[str], settings: dict[str, str]
) -> None:
    first = going(tmp_path)
    second = started(tmp_path, *stages, **settings)
    assert said(second) == GOES
    ended(second, first)


@pytest.mark.parametrize("stages", [["--full"], ["--mutation"], ["--node"], ["ruff", "server:mutation-changed"]])
def test_a_run_with_a_heavy_stage_waits(tmp_path: Path, stages: list[str]) -> None:
    first = going(tmp_path)
    heavy = started(tmp_path, *stages)
    assert "waiting for its end" in said(heavy)
    ended(first, heavy)


@pytest.mark.parametrize(
    ("settings", "stages"), [({"HERE": "yes"}, 2), ({"HERE": "no"}, 4), ({"HERE": "yes", "VIKHA_GATE_JOBS": "6"}, 6)]
)
def test_fewer_stages_go_at_a_time_while_somebody_works_here(
    tmp_path: Path, settings: dict[str, str], stages: int
) -> None:
    run = started(tmp_path, **settings)
    assert said(run) == f"runs, {stages} stages at a time"
    ended(run)


def test_the_exit_of_the_run_is_its_own(tmp_path: Path) -> None:
    run = started(tmp_path)
    ended(run)
    assert run.wait(timeout=20) == 3


def test_a_queue_that_cannot_be_written_stops_no_run(tmp_path: Path) -> None:
    run = started(tmp_path, VIKHA_TURN="/dev/null/heavy.turn")
    assert said(run) == "No turn is taken: /dev/null/heavy.turn cannot be written."
    assert said(run) == GOES
    ended(run)


@pytest.mark.parametrize("link", ["symbolic", "hard"])
def test_a_queue_that_is_another_file_under_its_name_is_neither_read_nor_written(tmp_path: Path, link: str) -> None:
    kept = tmp_path / "kept.txt"
    kept.write_text("a line of its own\n", encoding="utf-8")
    queue = tmp_path / "queue/heavy.turn"
    queue.parent.mkdir()
    if link == "symbolic":
        queue.symlink_to(kept)
    else:
        queue.hardlink_to(kept)
    run = started(tmp_path)
    assert said(run) == f"No turn is taken: {queue} is not a file of its own."
    assert said(run) == GOES
    ended(run)
    assert kept.read_text(encoding="utf-8") == "a line of its own\n"


def test_whose_turn_it_is_is_told_as_one_short_plain_line(tmp_path: Path) -> None:
    first = going(tmp_path)
    (tmp_path / "queue/heavy.turn").write_text("a\x1b[2Jb" + "c" * 900 + "\nmore\n", encoding="utf-8")
    second = started(tmp_path, "image")
    assert said(second) == f"Another heavy run goes on this machine (a[2Jb{'c' * 594}); waiting for its end..."
    ended(first, second)
