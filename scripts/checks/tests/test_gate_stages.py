# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which stages a run of the gate takes: every one but the mutation stages, which run by name or with --mutation."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "quality.sh"
CHANGED = ["web:mutation-changed", "domain:mutation-changed", "server:mutation-changed"]
WHOLE = ["mutation:domain", "mutation:server", "mutation:web"]
TELL = '\nfor stage in "${STAGES[@]}"; do if wanted "${stage%%|*}"; then echo "${stage%%|*}"; fi; done\n'


def taken(*args: str) -> list[str]:
    """The stages the gate takes for these arguments, by the part of it that reads them."""
    script = SCRIPT.read_text(encoding="utf-8")
    start, end = script.index("STAGES=(\n"), script.index("# The server's database tests run on the local")
    chosen = "set -uo pipefail\n" + script[start:end] + TELL
    ran = subprocess.run(["/bin/bash", "-c", chosen, "gate", *args], capture_output=True, text=True, check=True)
    return ran.stdout.splitlines()


@pytest.mark.parametrize("args", [[], ["--full"], ["--node"]])
def test_a_run_of_every_stage_breaks_no_code(args: list[str]) -> None:
    stages = taken(*args)
    assert [stage for stage in stages if "mutation" in stage] == []
    assert stages.count("server:test") == 1


def test_a_mutation_stage_runs_by_its_name_and_alone() -> None:
    assert taken(*CHANGED) == CHANGED
    assert taken("mutation:server") == ["mutation:server"]


def test_the_mutation_run_adds_every_mutation_stage_once() -> None:
    stages = taken("--mutation")
    assert [stage for stage in stages if "mutation" in stage] == [*CHANGED, *WHOLE]
    assert stages.count("server:test") == 1


def test_a_named_stage_brings_no_other() -> None:
    assert taken("ruff", "server:test") == ["ruff", "server:test"]
