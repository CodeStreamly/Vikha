# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How another program is run: its exit and what it said come back, and one that hangs ends."""

from __future__ import annotations

import subprocess
import sys

import pytest
from program_run import command


def test_a_program_comes_back_with_its_exit_and_what_it_said() -> None:
    done = command([sys.executable, "-c", "import sys; print('out'); print('why', file=sys.stderr); sys.exit(3)"])
    assert (done.returncode, done.stdout, done.stderr) == (3, "out\n", "why\n")


def test_a_silent_program_is_a_failed_call_with_its_reason(monkeypatch: pytest.MonkeyPatch) -> None:
    def silent(call: list[str], **options: object) -> subprocess.CompletedProcess[str]:
        assert options["timeout"] == 60
        raise subprocess.TimeoutExpired(call, 60)

    monkeypatch.setattr(subprocess, "run", silent)
    done = command(["gh", "api", "graphql"])
    assert (done.returncode, done.stderr) == (124, "gh did not answer within 60 s")
