# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy on an image built on its own machine goes back to a release (#400): deploy/upgrade.sh from `local`.

`scripts/checks/try_in_copy.py` sets `VIKHA_VERSION=local`, which holds no order: the version it was built from is in
its image's version label, `<product version>+<commit>+<mark>`. The plan starts there, a release not newer than it is
refused before anything changes, and on the way back /health answers as that very build. The stubs are
test_upgrade.py's.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from shellstubs import calls
from test_upgrade import ENV, copy_folder, upgrade

LOCAL = ENV.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=local")
LABEL = "0.9.0+abc1234+changes"
# /health answering as the build a local copy ran before: its product version and its marked commit.
LOCAL_HEALTH = '#!/bin/sh\necho \'{"status":"ok","version":"0.9.0","build":"abc1234+changes"}\'\n'


def from_local(tmp_path: Path, version: str, **answers: str) -> subprocess.CompletedProcess[str]:
    """Upgrade a copy on `local` to the version, /health answering as it; `answers` change the stubs' own (`curl`)."""
    folder = copy_folder(tmp_path, env=LOCAL)
    return upgrade(tmp_path, version, str(folder), **({"health": version, "STUB_LABEL": LABEL} | answers))


def plans(tmp_path: Path) -> list[str]:
    """What each plan was asked for: `<from> <to>`."""
    return [line.split(" upgrade-plan ")[1] for line in calls(tmp_path) if " upgrade-plan " in line]


def test_a_local_copy_goes_back_to_a_release_planned_from_the_version_it_was_built_from(tmp_path: Path) -> None:
    done = from_local(tmp_path, "0.10.0")
    assert done.returncode == 0, done.stderr
    assert plans(tmp_path) == ["0.9.0 0.10.0"]
    assert (tmp_path / "copy/.env").read_text() == ENV.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=0.10.0")


def test_a_local_copy_goes_to_an_edge_build_planned_the_same_way(tmp_path: Path) -> None:
    edge = '#!/bin/sh\necho \'{"status":"ok","version":"0.9.0","build":"def5678"}\'\n'
    done = from_local(tmp_path, "edge-def5678", curl=edge)
    assert done.returncode == 0, done.stderr
    assert plans(tmp_path) == ["0.9.0 edge"]


@pytest.mark.parametrize("running", ["local", "edge-abc1234"])
@pytest.mark.parametrize("version", ["0.9.0", "0.8.10"], ids=["the same number", "older"])
def test_a_build_past_a_release_is_never_moved_to_that_release_or_an_older_one(
    tmp_path: Path, running: str, version: str
) -> None:
    folder = copy_folder(tmp_path, env=LOCAL.replace("=local", f"={running}"))
    done = upgrade(tmp_path, version, str(folder), health=version, STUB_LABEL=LABEL)
    assert (done.returncode, done.stderr) == (
        1,
        f"upgrade: {version} is not newer than 0.9.0, which the running {running} was built from; nothing was changed\n",
    )
    assert [line for line in calls(tmp_path) if "compose" in line] == []


def test_a_release_that_does_not_start_goes_back_to_the_local_build(tmp_path: Path) -> None:
    done = from_local(tmp_path, "0.10.0", curl=LOCAL_HEALTH)
    assert done.returncode == 4, done.stderr
    assert "0.10.0 did not start; the copy runs local again" in done.stderr
    assert (tmp_path / "copy/.env").read_text() == LOCAL


def test_a_local_image_that_does_not_say_its_version_changes_nothing(tmp_path: Path) -> None:
    done = from_local(tmp_path, "0.10.0", STUB_LABEL="local+abc1234")
    assert done.returncode == 1
    assert done.stderr == (
        "upgrade: the image ghcr.io/codestreamly/vikha:local does not say which version it was built from; "
        "nothing was changed\n"
    )
    assert [line for line in calls(tmp_path) if "compose" in line] == []
