# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The long check as a stage of scripts/quality.sh: the gate itself keeps the commit a green run came to, after the
stage, from what the stage cannot write; only Stryker and the programs around it stand in."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from gitrepo import run_git, write_file
from test_gate_by_parts import PROGRAMS, ROOT
from test_gate_by_parts import SERVER as FOLDER
from test_gate_by_parts import make_repository as make_change

RECORD = ".git/mutation-green"
CONFIG = f"{FOLDER}/stryker.config.json"
SOURCE, TEST = f"{FOLDER}/src/money.ts", f"{FOLDER}/test/own.test.ts"
# Stryker that logs what it is given and goes as GOES says: its one mutant is caught by the first test, or it lives; then
# the run comes to the second test too, and there Stryker may break, or the whole run be stopped.
STRYKER = f"""import os, signal, sys
from pathlib import Path
sys.path[:0] = [{str(ROOT / "scripts/checks/tests")!r}, {str(ROOT / "scripts/checks")!r}]
from stryker_stand_in import Made, Stryker, flags
args, goes = sys.argv[4:], os.environ["GOES"]
asked, own = flags(args), "test/own.test.ts"
with Path(os.environ["LOG"]).open("a") as said:
    said.write(asked["--mutate"] + "\\n")
if goes == "breaks" and asked["--testFiles"] != own:
    sys.exit(1)
if goes == "stopped" and asked["--testFiles"] != own:
    os.killpg(0, signal.SIGKILL)
sys.exit(Stryker(Path.cwd(), Made("src/money.ts", 2, own, own if goes == "well" else ""))(args).code)
"""


class Gate:
    """A repository with this gate and one change, committed on main, and how the long check goes there."""

    def __init__(self, tmp_path: Path) -> None:
        self.repo = make_change(tmp_path)
        self.log = tmp_path / "log"
        self.log.touch()
        self.bin = tmp_path / "bin"
        self.start = run_git(self.repo, "rev-parse", "HEAD")
        write_file(self.bin, "stryker.py", STRYKER)
        for name, script in PROGRAMS.items():
            write_file(self.bin, name, f"#!/bin/bash\n{script}\n").chmod(0o755)
        self.commit()

    def commit(self) -> None:
        """Commits everything there is."""
        run_git(self.repo, "add", "--all")
        run_git(self.repo, "commit", "-q", "--allow-empty", "-m", "a change")

    def run(self, goes: str) -> tuple[int, str]:
        """The stage's run, inside a turn of the test's own: its exit code and what it told."""
        own = {name: value for name, value in os.environ.items() if not name.startswith(("VIKHA_", "HEAVY_", "GIT_"))}
        env = {
            "PATH": f"{self.bin}{os.pathsep}{own.pop('PATH')}",
            "PYTHON": str(ROOT / ".venv/bin/python"),
            "HEAVY_TURN_HELD": "1",
            "LOG": str(self.log),
            "GOES": goes,
        }
        call = ["/bin/bash", "scripts/quality.sh", "server:mutation-changed"]
        done = subprocess.run(
            call, cwd=self.repo, env={**own, **env}, capture_output=True, text=True, check=False, start_new_session=True
        )
        return done.returncode, done.stdout + done.stderr

    def kept(self) -> str:
        """The record as it stands."""
        file = self.repo / RECORD
        return file.read_text() if file.is_file() else ""


@pytest.fixture(name="gate")
def a_gate(tmp_path: Path) -> Gate:
    """The gate of each test here."""
    return Gate(tmp_path)


def test_ac2_a_run_with_no_gap_keeps_the_commit_it_came_to_and_the_next_one_begins_there(gate: Gate) -> None:
    first = run_git(gate.repo, "rev-parse", "HEAD")
    code, told = gate.run("well")
    assert (code, gate.kept()) == (0, f"{first} {CONFIG}\n"), told
    assert f"{CONFIG}: the long check came to {first[:12]}" in told
    write_file(gate.repo, SOURCE, "export const a = 1;\nb\nc\nd\n")
    gate.commit()
    run_git(gate.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    gate.run("well")
    assert gate.log.read_text().splitlines() == ["src/money.ts:2-3", "src/money.ts:4-4"]


def test_a_run_that_looked_at_every_line_keeps_its_commit_with_its_finds_told_once_and_ends_red(gate: Gate) -> None:
    write_file(gate.repo, RECORD, f"{gate.start} {CONFIG}\n")
    code, told = gate.run("lives")
    first = run_git(gate.repo, "rev-parse", "HEAD")
    assert (code, "src/money.ts:2" in told, gate.kept()) == (1, True, f"{first} {CONFIG}\n"), told
    assert gate.run("lives")[0] == 0


@pytest.mark.parametrize(("goes", "ends"), [("breaks", 1), ("stopped", -9)])
def test_ac3_a_broken_or_a_stopped_run_leaves_the_commit_and_what_was_looked_at(
    gate: Gate, goes: str, ends: int
) -> None:
    write_file(gate.repo, RECORD, f"{gate.start} {CONFIG}\n")
    codes = [gate.run(goes)[0] for _ in range(2)]
    assert (codes, gate.kept()) == ([ends, ends], f"{gate.start} {CONFIG}\n")
    assert gate.log.read_text().splitlines().count("src/money.ts:2-3") == 1


def test_with_no_sandbox_around_the_stages_no_commit_is_kept(gate: Gate) -> None:
    (gate.bin / "sandbox-exec").unlink()
    gate.repo.joinpath("scripts/quality.sh").write_text(
        (ROOT / "scripts/quality.sh").read_text().replace("command -v sandbox-exec", "command -v no-sandbox-here")
    )
    gate.commit()
    code, told = gate.run("well")
    assert (code, gate.kept()) == (0, ""), told
