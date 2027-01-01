# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How a repository check runs another program (`gh`, `git`, `docker`, `security`): its output captured, and never
longer than `TIMEOUT`, so one that hangs is a failed call and not a check that never ends.

A check that only needs `gh` takes a `Runner`, so its tests answer in `gh`'s place.
"""

from __future__ import annotations

import subprocess
from collections.abc import Callable

TIMEOUT = 60  # seconds for one call

type Runner = Callable[[list[str]], subprocess.CompletedProcess[str]]


def command(call: list[str]) -> subprocess.CompletedProcess[str]:
    """A program's run, its output captured; a failed or silent call comes back as a non-zero exit."""
    try:
        return subprocess.run(call, capture_output=True, check=False, text=True, timeout=TIMEOUT)  # noqa: S603
    except subprocess.TimeoutExpired as error:
        return subprocess.CompletedProcess(call, 124, "", f"{call[0]} did not answer within {error.timeout:.0f} s")
