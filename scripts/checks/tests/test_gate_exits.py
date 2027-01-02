# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The gate starts the longest stages first and tells every one in its turn; it takes a stage's exit when the stage ends,
not when its turn in the report comes.

A shell forgets the exit of a child whose number is given to another process, which happens in a run of an hour: a
stage that passed then reads as one whose command was not found.
"""

from __future__ import annotations

import os
import re
import subprocess
from itertools import accumulate
from pathlib import Path

import pytest
from parsing import groups
from repo import ROOT
from test_gate_stages import taken

SCRIPT = Path(__file__).resolve().parents[2] / "quality.sh"
SHARED = "scripts/checks/side_by_side.sh"  # how the stages share a run, which the gate reads

BEFORE = """set -uo pipefail
ROOT={root} LOGS={root}
sandbox=()
run=({stages})
report() {{ if [[ "$1" == stage ]]; then echo "said $2 $3"; fi; }}
"""
TAKES = """wait() { builtin wait "$1"; local code=$?; echo "taken ${code}"; return "${code}"; }
"""


def running(root: Path, *stages: str) -> str:
    """The part of the gate that runs the stages, over these, in a folder that holds the file it reads."""
    script = SCRIPT.read_text(encoding="utf-8")
    start, end = script.index("# Which stages go beside each other"), script.index("# The closing gets")
    (root / SHARED).parent.mkdir(parents=True)
    (root / SHARED).symlink_to(ROOT / SHARED)
    return BEFORE.format(root=root, stages=" ".join(f'"{stage}"' for stage in stages)) + script[start:end]


def ran_in(root: Path, script: str, **settings: str) -> subprocess.CompletedProcess[str]:
    """What this part of the gate says and how it ends."""
    command = ["/bin/bash", "-c", script]
    kept = {name: value for name, value in os.environ.items() if not name.startswith(("VIKHA_", "HEAVY_TURN"))}
    env = {**kept, **settings}
    return subprocess.run(command, cwd=root, env=env, capture_output=True, text=True, timeout=30, check=False)


def test_a_stage_that_ends_first_has_its_exit_taken_first_and_is_told_in_its_turn(tmp_path: Path) -> None:
    ran = ran_in(tmp_path, TAKES + running(tmp_path, "slow|.|sleep 2", "quick|.|exit 3"))
    assert (ran.stdout.splitlines(), ran.stderr) == (["taken 3", "taken 0", "said slow 0", "said quick 3"], "")


def test_a_stage_with_more_to_do_ends_the_run_with_no_verdict_and_asks_for_another_turn(tmp_path: Path) -> None:
    script = running(tmp_path, "long|.|exit 75", "red|.|exit 3")
    ran = ran_in(tmp_path, script, HEAVY_TURN_AGAIN="75")
    told = "The run is not over: the turn goes to whoever waits, and it goes on at the next one."
    assert (ran.returncode, ran.stdout.splitlines(), ran.stderr) == (75, ["said red 3", told], "")


def test_the_same_exit_of_a_stage_in_any_other_run_is_a_red_one(tmp_path: Path) -> None:
    ran = ran_in(tmp_path, running(tmp_path, "long|.|exit 75"), HEAVY_TURN_AGAIN="")
    assert (ran.returncode, ran.stdout.splitlines(), ran.stderr) == (0, ["said long 75"], "")


@pytest.mark.parametrize("jobs", ["1", "2"])
def test_the_longest_stages_start_first_each_stage_once_and_the_report_keeps_their_order(
    tmp_path: Path, jobs: str
) -> None:
    names = ["ruff", "server:lint", "web:test", "server:test", "image"]
    stages = [f"{name}|.|echo {name} >> started; sleep 0.{3 + at}" for at, name in enumerate(names)]
    ran = ran_in(tmp_path, running(tmp_path, *stages), VIKHA_GATE_JOBS=jobs)
    started = (tmp_path / "started").read_text().split()
    assert (set(started[:2]), started[2:]) == ({"server:lint", "server:test"}, ["ruff", "web:test", "image"])
    assert (ran.stdout.splitlines(), ran.stderr) == ([f"said {name} 0" for name in names], "")


@pytest.mark.parametrize("jobs", [1, 3])
def test_as_many_stages_run_at_once_as_asked_for_and_no_more(tmp_path: Path, jobs: int) -> None:
    stages = [f"{name}|.|echo 1 >> steps; sleep 1; echo -1 >> steps" for name in ("ruff", "size", "content", "rules")]
    ran_in(tmp_path, running(tmp_path, *stages), VIKHA_GATE_JOBS=str(jobs))
    steps = [int(step) for step in (tmp_path / "steps").read_text().split()]
    assert (max(accumulate(steps)), len(steps)) == (jobs, 8)


def test_each_stage_named_as_one_of_the_longest_is_a_stage_of_the_gate() -> None:
    named = groups(re.compile(r'^LONGEST="([^"]+)"$', re.MULTILINE), (ROOT / SHARED).read_text(encoding="utf-8"))
    assert set(named[0][0].split()) <= set(taken())


def test_a_gate_that_cannot_read_how_its_stages_share_a_run_stops_and_ends_red(tmp_path: Path) -> None:
    script = running(tmp_path, "ruff|.|echo ruff >> started")
    (tmp_path / SHARED).unlink()
    ran = ran_in(tmp_path, script + "echo went on")
    assert (ran.returncode, ran.stdout, (tmp_path / "started").exists()) == (2, "", False)
