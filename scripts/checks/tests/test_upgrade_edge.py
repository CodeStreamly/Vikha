# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy on the Edge channel moves to an edge build (#374): deploy/upgrade.sh given `edge-<short commit>`.

An edge build has no GitHub release: its bundle comes out of its own updater image (/app/deploy/bundle), it answers
/health with its commit as `build`, and its plan takes every upgrade file newer than the copy's product version
(`upgrade-plan <from> edge`), the product version of an edge build being its image's version label. The stubs are
test_upgrade.py's; docker also serves the bundle as a tar and the version label.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from shellstubs import calls
from test_upgrade import ENV, copy_folder, refusals, upgrade
from test_upgrade_bundle import OLD, WITH_UPDATER, bundle_bytes, bundled_copy, files_in

# /health answering ok with the commit STUB_BUILD as its build, the product version unchanged.
CURL = """#!/bin/sh
printf 'curl %s\\n' "$*" >> "$STUB_LOG"
echo "{\\"status\\":\\"ok\\",\\"version\\":\\"0.4.0\\",\\"build\\":\\"$STUB_BUILD\\"}"
"""


def edge_bundle(tmp_path: Path) -> Path:
    """The edge build's bundle as its updater image holds it: every file says `edge`, .env.example names @VERSION@."""
    path = tmp_path / "edge-bundle.tar"
    path.write_bytes(bundle_bytes("edge", env_example="VIKHA_VERSION=@VERSION@\n"))
    return path


def upgrade_edge(
    tmp_path: Path, folder: Path, *, build: str = "def5678", **extra: str
) -> subprocess.CompletedProcess[str]:
    """Run the upgrade to edge-def5678 as the updater does; /health answers with the commit `build`."""
    stubs = {"STUB_EDGE_TAR": str(edge_bundle(tmp_path)), "STUB_BUILD": build} | extra
    compose = str(folder / "compose.yaml")
    return upgrade(tmp_path, "edge-def5678", str(folder), curl=CURL, VIKHA_COMPOSE_FILE=compose, **stubs)


def docker_lines(tmp_path: Path) -> list[str]:
    """The docker calls only."""
    return [line for line in calls(tmp_path) if not line.startswith(("curl ", "install "))]


def test_ac3_an_edge_build_takes_its_bundle_from_its_image_and_is_recorded_once_it_answers(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_edge(tmp_path, folder)
    assert done.returncode == 0, done.stderr
    assert (folder / ".env").read_text() == WITH_UPDATER.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=edge-def5678")
    assert (folder / "compose.yaml").read_text() == "edge compose.yaml\n"
    assert (folder / ".env.example").read_text() == "VIKHA_VERSION=edge-def5678\n"
    assert [line for line in calls(tmp_path) if "--output" in line and "vikha-deploy-edge" in line] == []
    assert "|run --rm --entrypoint tar ghcr.io/codestreamly/vikha:edge-def5678-updater -c -C /app/deploy/bundle ." in (
        docker_lines(tmp_path)
    )
    assert done.stdout.splitlines()[0] == (
        "upgrade: 0.4.0 -> edge-def5678; its commit: https://github.com/codestreamly/vikha/commit/def5678"
    )


def test_ac3_an_edge_build_is_planned_to_every_upgrade_file_newer_than_the_copy_s_product_version(
    tmp_path: Path,
) -> None:
    folder = bundled_copy(tmp_path, env=WITH_UPDATER.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=edge-abc1234"))
    done = upgrade_edge(tmp_path, folder, STUB_LABEL="0.9.0+abc1234")
    assert done.returncode == 0, done.stderr
    plans = [line.split(" upgrade-plan ")[1] for line in docker_lines(tmp_path) if "upgrade-plan" in line]
    assert plans == ["0.9.0 edge"]


def test_an_edge_build_that_does_not_answer_with_its_commit_goes_back_to_the_previous_one(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_edge(tmp_path, folder, build="abc1234")
    assert (done.returncode, files_in(folder), (folder / ".env").read_text()) == (4, OLD, WITH_UPDATER)


def test_an_edge_bundle_that_cannot_be_taken_out_of_its_image_changes_nothing(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_edge(tmp_path, folder, STUB_EDGE_TAR="")
    stops = [line for line in docker_lines(tmp_path) if " stop " in line]
    assert (done.returncode, files_in(folder), stops) == (1, OLD, [])
    assert "could not take the bundle out of ghcr.io/codestreamly/vikha:edge-def5678-updater" in done.stderr


def test_only_an_edge_build_s_own_tag_is_taken_besides_a_version(tmp_path: Path) -> None:
    folder = copy_folder(tmp_path, env=ENV)
    answers = refusals(tmp_path, folder, ("edge", "edge-XYZ1234", "edge-abc", "edge-def5678;rm"))
    assert (answers, calls(tmp_path)) == ([(2, "usage")] * 4, [])
