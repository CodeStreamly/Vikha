# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An update never silently drops what a team set in its copy's compose files (#401): deploy/upgrade.sh.

A copy run from its folder's own compose.yaml is moved with the files Compose itself takes there, the team's
compose.override.yaml over it, from the first call to the last and on the way back. An edited compose.yaml is kept
beside the new one and named; whether it was edited is told by the bundle the folder's files came from (the version
in its .env.example), never by its difference from the new release's. The stubs are test_upgrade.py's.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from shellstubs import calls
from test_upgrade_bundle import OLD, bundled_copy, files_in, upgrade_bundled

OVERRIDE = "services:\n  gantt:\n    environment:\n      ACME: kept\n"
EDITED = "old compose.yaml\n# Acme's own line\n"


def kept(folder: Path) -> list[str]:
    """The texts of the compose files kept beside the copy's own."""
    return [path.read_text() for path in sorted(folder.glob("compose.yaml.*"))]


def taken(tmp_path: Path) -> set[str]:
    """The files Compose took, one line for each different set of them over the whole run."""
    return set((tmp_path / "calls.log.files").read_text().splitlines())


def edited_copy(tmp_path: Path) -> Path:
    """A copy whose team changed its compose.yaml."""
    folder = bundled_copy(tmp_path)
    (folder / "compose.yaml").write_text(EDITED)
    return folder


def overridden_copy(tmp_path: Path) -> Path:
    """A copy whose team added a compose.override.yaml."""
    folder = bundled_copy(tmp_path)
    (folder / "compose.override.yaml").write_text(OVERRIDE)
    return folder


@pytest.mark.parametrize(("health", "code"), [("0.5.0", 0), ("0.4.0", 4)], ids=["updated", "went back"])
def test_the_team_s_override_is_in_force_in_every_call_of_an_update(tmp_path: Path, health: str, code: int) -> None:
    folder = overridden_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, health=health)
    assert done.returncode == code, done.stderr
    assert taken(tmp_path) == {f"{folder}/compose.yaml {folder}/compose.override.yaml"}
    assert (folder / "compose.override.yaml").read_text() == OVERRIDE


def test_an_override_the_new_version_does_not_start_with_ends_in_the_way_back(tmp_path: Path) -> None:
    folder = overridden_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, health="0.4.0", STUB_BREAKS="0.5.0")
    assert (done.returncode, files_in(folder)) == (4, OLD)
    assert "0.5.0 did not start; the copy runs 0.4.0 again" in done.stderr
    assert (folder / "compose.override.yaml").read_text() == OVERRIDE


def test_an_edited_compose_file_is_kept_beside_the_new_one_and_named(tmp_path: Path) -> None:
    folder = edited_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder)
    assert done.returncode == 0, done.stderr
    assert ((folder / "compose.yaml").read_text(), kept(folder)) == ("new compose.yaml\n", [EDITED])
    name = next(folder.glob("compose.yaml.*")).name
    assert name.endswith("-before-0.5.0")
    assert (
        f"upgrade: compose.yaml was edited in this copy: it is kept as {name}; put its changes into "
        "compose.override.yaml, which every update keeps"
    ) in done.stdout.splitlines()


def test_a_compose_file_of_an_older_release_is_not_taken_for_an_edited_one(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder)
    assert (done.returncode, kept(folder)) == (0, [])
    assert "compose.yaml" not in done.stdout


def test_the_folder_s_env_example_names_the_bundle_its_files_came_from_before_the_version_run(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    (folder / ".env.example").write_text("VIKHA_VERSION=0.3.0\n")
    upgrade_bundled(tmp_path, folder)
    fetched = [line.split("/")[-1] for line in calls(tmp_path) if "--output" in line]
    assert fetched == ["vikha-deploy-0.5.0.tar.gz", "vikha-deploy-0.3.0.tar.gz"]


def test_a_compose_file_that_cannot_be_compared_is_kept_too(tmp_path: Path) -> None:
    folder = edited_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, STUB_ORIGIN="")
    assert (done.returncode, kept(folder)) == (0, [EDITED])
    assert "upgrade: compose.yaml could not be compared with the one 0.4.0 brought: it is kept as" in done.stdout


def test_a_compose_file_equal_to_the_new_one_needs_no_comparison(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    (folder / "compose.yaml").write_text("new compose.yaml\n")
    done = upgrade_bundled(tmp_path, folder)
    assert (done.returncode, kept(folder)) == (0, [])
    assert [line for line in calls(tmp_path) if "--output" in line and "/vikha-v0.4.0/" in line] == []


def test_the_way_back_leaves_the_edited_file_in_its_place_and_no_second_one(tmp_path: Path) -> None:
    folder = edited_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, health="0.4.0")
    assert (done.returncode, (folder / "compose.yaml").read_text(), kept(folder)) == (4, EDITED, [])
