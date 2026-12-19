# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Each run of the checks' tests has a base temporary folder of its own.

pytest numbers its runs in one shared folder (`pytest-of-<user>/pytest-<n>`) and deletes all but the last three at the
start of a run, so two runs at once (the gate and an agent's run) delete each other's `tmp_path` mid-test.
"""

from __future__ import annotations

import tempfile
from pathlib import Path

import pytest


def test_the_base_temporary_folder_lies_under_a_root_of_this_run(tmp_path_factory: pytest.TempPathFactory) -> None:
    # A worker of a parallel run (pytest-xdist) has its own folder one level below the run's.
    roots = [folder for folder in tmp_path_factory.getbasetemp().parents if folder.name.startswith("vikha-checks-")]
    assert len(roots) == 1
    assert roots[0].resolve() != Path(tempfile.gettempdir()).resolve()
