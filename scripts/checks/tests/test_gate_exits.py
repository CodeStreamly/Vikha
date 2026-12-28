# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The gate takes a stage's exit when the stage ends, not when its turn in the report comes.

A shell forgets the exit of a child whose number is given to another process, which happens in a run of an hour: a
stage that passed then reads as one whose command was not found.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "quality.sh"

BEFORE = """set -uo pipefail
ROOT={root} LOGS={root}
sandbox=()
run=("slow|.|sleep 2" "quick|.|exit 3")
report() {{ if [[ "$1" == stage ]]; then echo "said $2 $3"; fi; }}
wait() {{ builtin wait "$1"; local code=$?; echo "taken ${{code}}"; return "${{code}}"; }}
"""


def running(root: Path) -> str:
    """The part of the gate that runs the stages, over a slow stage and a quick one after it."""
    script = SCRIPT.read_text(encoding="utf-8")
    start, end = script.index('JOBS="${VIKHA_GATE_JOBS:-4}"'), script.index("# The closing gets")
    return BEFORE.format(root=root) + script[start:end]


def test_a_stage_that_ends_first_has_its_exit_taken_first_and_is_told_in_its_turn(tmp_path: Path) -> None:
    ran = subprocess.run(
        ["/bin/bash", "-c", running(tmp_path)],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert (ran.stdout.splitlines(), ran.stderr) == (["taken 3", "taken 0", "said slow 0", "said quick 3"], "")
