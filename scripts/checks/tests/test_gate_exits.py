# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The gate takes a stage's exit when the stage ends, not when its turn in the report comes.

A shell forgets the exit of a child whose number is given to another process, which happens in a run of an hour: a
stage that passed then reads as one whose command was not found.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "quality.sh"

BEFORE = """set -uo pipefail
ROOT={root} LOGS={root}
sandbox=()
run=({stages})
report() {{ if [[ "$1" == stage ]]; then echo "said $2 $3"; fi; }}
"""
TAKES = """wait() { builtin wait "$1"; local code=$?; echo "taken ${code}"; return "${code}"; }
"""


def running(root: Path, *stages: str) -> str:
    """The part of the gate that runs the stages, over these."""
    script = SCRIPT.read_text(encoding="utf-8")
    start, end = script.index('JOBS="${VIKHA_GATE_JOBS:-4}"'), script.index("# The closing gets")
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
