# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How the board is called: `gh` on the board's own token from the keychain, and a call that hangs ends."""

from __future__ import annotations

import subprocess

import pytest
import tasks_board
from parsing import Unparsed


def test_gh_runs_on_the_token_from_the_keychain(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[list[str], str | None]] = []

    def command(call: list[str], env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
        seen.append((call, (env or {}).get("GH_TOKEN")))
        return subprocess.CompletedProcess(call, 0, "github_pat_test\n" if call[0] == "security" else "{}", "")

    monkeypatch.setattr(tasks_board, "command", command)
    run = tasks_board.board_gh()
    assert not isinstance(run, Unparsed)
    run(["api", "graphql"])
    assert seen == [
        (["security", "find-generic-password", "-s", "vikha-board-token", "-w"], None),
        (["gh", "api", "graphql"], "github_pat_test"),
    ]


def test_a_silent_program_is_a_failed_call_with_its_reason(monkeypatch: pytest.MonkeyPatch) -> None:
    def silent(call: list[str], **options: object) -> subprocess.CompletedProcess[str]:
        assert options["timeout"] == 60
        raise subprocess.TimeoutExpired(call, 60)

    monkeypatch.setattr(subprocess, "run", silent)
    done = tasks_board.command(["gh", "api", "graphql"])
    assert (done.returncode, done.stderr) == (124, "gh did not answer within 60 s")
