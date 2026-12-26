# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A stage that starts a throwaway PostgreSQL takes the database's volume away with it.

The image of PostgreSQL makes an unnamed volume for its data, and `docker rm` leaves it unless it is asked to take it,
so each run of the stage would leave one behind. `docker` is a stub that keeps its calls and answers nothing: both
stages then end red, and clean up as they do at the end of any run.
"""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

import pytest
from repo import ROOT
from shellstubs import calls, install

DOCKER = """#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_LOG"
"""


@pytest.mark.parametrize(
    ("stage", "removal"),
    [
        ("image.sh", "rm --force --volumes vikha-image-check-N vikha-image-check-N-db"),
        ("restore_check.sh", "rm --force --volumes vikha-restore-check-N"),
    ],
)
def test_a_throwaway_database_goes_with_its_volume(tmp_path: Path, stage: str, removal: str) -> None:
    (tmp_path / "gantt-2026-12-11.dump").write_text("dump\n")
    env = {**os.environ, **install(tmp_path, {"docker": DOCKER}), "VIKHA_BACKUPS": str(tmp_path)}
    subprocess.run(["bash", str(ROOT / "scripts/checks" / stage)], capture_output=True, env=env, check=False)
    removals = [re.sub(r"\d+", "N", call) for call in calls(tmp_path) if call.startswith("rm ")]
    assert removals == [removal]
