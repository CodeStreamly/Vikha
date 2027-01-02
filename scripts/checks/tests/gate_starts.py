# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the gate's turn share: starts of a script that takes its turn as scripts/quality.sh does, in a
queue of the test's own."""

from __future__ import annotations

import os
import shutil
import subprocess
import time
from pathlib import Path

from turn_queue import end_all

CHECKS = Path(__file__).resolve().parents[1]
GOES = "runs, 4 stages at a time"
# A run that says it goes, with its settings TOLD names before that, then goes on until its input is closed, or 15 seconds
# where a test never comes to that.
RUN = """is_somebody_here() { [[ "${HERE:-}" == yes ]]; }
take_turn "$0" "$@"
if [[ -n "${TOLD:-}" ]]; then env | grep -E "^(${TOLD})=" | sort; fi
echo "runs, ${VIKHA_GATE_JOBS:-4} stages at a time"
read -t 15 -r _
exit "${EXIT:-3}"
"""


def said(run: subprocess.Popen[str]) -> str:
    """The next line this run says."""
    assert run.stdout is not None
    return run.stdout.readline().strip()


def until_said(run: subprocess.Popen[str], words: str) -> str:
    """The next line of this run that has these words, within twenty seconds of other lines."""
    end = time.monotonic() + 20
    while words not in (line := said(run)):
        if not line or time.monotonic() > end:
            raise EOFError(f"it ended, or went on, and never said: {words}")
    return line


class Gate:
    """Starts of the gate in this folder and its queue; where the queue's program is not, the gate's files lie alone."""

    def __init__(self, folder: Path, has_program: bool) -> None:
        self.folder = folder
        self.queue = folder / "queue/heavy.turn"
        self.runs: list[subprocess.Popen[str]] = []
        self.turn = CHECKS / "turn.sh"
        if not has_program:
            self.turn = Path(shutil.copy(self.turn, folder))
        kept = {name: value for name, value in os.environ.items() if not name.startswith(("VIKHA_", "HEAVY_TURN"))}
        self.env = {**kept, "VIKHA_TURN": str(self.queue)}

    def start(self, *stages: str, **settings: str) -> subprocess.Popen[str]:
        """A run of these stages."""
        script = self.folder / "run.sh"
        script.write_text(f". '{self.turn}'\n{RUN}", encoding="utf-8")
        run = subprocess.Popen(
            ["/bin/bash", str(script), *stages],
            env={**self.env, **settings},
            cwd=self.folder,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            start_new_session=True,
        )
        self.runs.append(run)
        return run

    def going(self, *stages: str) -> subprocess.Popen[str]:
        """A heavy run that has the turn."""
        run = self.start(*stages)
        until_said(run, "runs, ")
        return run

    def waiting(self, *stages: str) -> subprocess.Popen[str]:
        """A heavy run that waits for its turn, and has said so."""
        run = self.start(*stages)
        until_said(run, "aiting for ")
        return run

    def end(self) -> None:
        """Stops what still runs."""
        end_all(self.runs)


def let_on(run: subprocess.Popen[str]) -> None:
    """Lets this run end what it does now."""
    assert run.stdin is not None
    run.stdin.write("\n")
    run.stdin.flush()


def ended(*runs: subprocess.Popen[str]) -> None:
    """Let these runs end, one after the other."""
    for run in runs:
        run.communicate(timeout=20)
