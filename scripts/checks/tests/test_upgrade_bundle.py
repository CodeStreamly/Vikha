# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An upgrade brings the release's bundle and the updater along, not the app alone (#215): deploy/upgrade.sh.

A copy whose compose file is its folder's own (the release's bundle, and the updater's call) takes the new release's
bundle into the folder before the new app starts, runs its install.sh, and puts the old files back when the new
version does not start. A copy with the updater (COMPOSE_PROFILES=updater) pulls the new updater's image with the app
and, once the app runs the new version, has a one-off container recreate the updater: the updater cannot recreate
itself, since stopping it would stop the script. The stubs are test_upgrade.py's; curl also serves the bundle.
"""

from __future__ import annotations

import gzip
import io
import subprocess
import tarfile
from pathlib import Path

from shellstubs import calls
from test_upgrade import ENV, copy_folder, upgrade

# The files of a release's bundle (scripts/bundle.sh), as the folder holds them before the upgrade.
BUNDLE_FILES = (
    "compose.yaml",
    "upgrade.sh",
    "install-vikha.sh",
    "install-checks.sh",
    "install-from.sh",
    "install.sh",
    "backups.sh",
    ".env.example",
    "INSTALL.md",
)
# The new release's install.sh: it logs that it ran, on which folder.
INSTALL = '#!/usr/bin/env bash\nprintf "install %s\\n" "$1" >> "$STUB_LOG"\n'
# curl: the bundle copied to where --output says (0.4.0's is STUB_ORIGIN, any other STUB_BUNDLE; empty: not found),
# /health answering ok with STUB_HEALTH's version.
CURL = """#!/bin/sh
printf 'curl %s\\n' "$*" >> "$STUB_LOG"
out=""; from="$STUB_BUNDLE"
case "$*" in */vikha-v0.4.0/*) from="$STUB_ORIGIN" ;; esac
while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done
if [ -n "$out" ]; then [ -n "$from" ] && cp "$from" "$out" && exit 0; exit 22; fi
echo "{\\"status\\":\\"ok\\",\\"version\\":\\"$STUB_HEALTH\\"}"
"""
WITH_UPDATER = ENV + "COMPOSE_PROFILES=updater\n"
OLD = {name: f"old {name}\n" for name in BUNDLE_FILES}


def bundled_copy(tmp_path: Path, env: str = WITH_UPDATER) -> Path:
    """A copy's folder from the old release's bundle: its files, .env, a secret and the data."""
    folder = copy_folder(tmp_path, env=env)
    for name, text in OLD.items():
        (folder / name).write_text(text)
    (folder / "secrets").mkdir()
    (folder / "secrets/db_password").write_text("kept")
    (folder / "team").mkdir()
    (folder / "team/people.json").write_text("[]")
    return folder


def bundle_bytes(says: str, *, env_example: str | None = None) -> bytes:
    """A bundle as a plain tar: every file says `<says> <its name>` (.env.example `env_example` when given), install.sh
    logs its run, the upgrade manifest is empty."""
    texts = {name: f"{says} {name}\n" for name in BUNDLE_FILES}
    texts |= {"install.sh": INSTALL, "upgrade-manifest.json": '{"releases":[]}'}
    texts |= {} if env_example is None else {".env.example": env_example}
    packed = io.BytesIO()
    with tarfile.open(fileobj=packed, mode="w") as bundle:
        for name, text_of in texts.items():
            text = text_of.encode()
            entry = tarfile.TarInfo(name)
            entry.size = len(text)
            entry.mode = 0o755
            bundle.addfile(entry, io.BytesIO(text))
    return packed.getvalue()


def release_bundle(tmp_path: Path, version: str, says: str) -> str:
    """The path of a release's bundle, compressed as a release attaches it: every file says `says`."""
    path = tmp_path / f"vikha-deploy-{version}.tar.gz"
    path.write_bytes(gzip.compress(bundle_bytes(says)))
    return str(path)


def upgrade_bundled(
    tmp_path: Path, folder: Path, *, health: str = "0.5.0", **extra: str
) -> subprocess.CompletedProcess[str]:
    """Run the upgrade to 0.5.0 as the updater does: the folder's compose file, its bundle and 0.4.0's from curl."""
    stubs = {"STUB_BUNDLE": release_bundle(tmp_path, "0.5.0", "new"), "STUB_HEALTH": health}
    stubs |= {"STUB_ORIGIN": release_bundle(tmp_path, "0.4.0", "old")} | extra
    return upgrade(tmp_path, "0.5.0", str(folder), curl=CURL, VIKHA_COMPOSE_FILE=str(folder / "compose.yaml"), **stubs)


def files_in(folder: Path) -> dict[str, str]:
    """The bundle's files as the folder holds them."""
    return {name: (folder / name).read_text() for name in BUNDLE_FILES}


def docker_calls(tmp_path: Path, folder: Path) -> list[str]:
    """The docker calls, the copy's compose options taken out."""
    project = f" --project-directory {folder}"
    return [line.replace(project, "", 1) for line in calls(tmp_path) if not line.startswith(("curl ", "install "))]


def test_an_upgrade_takes_the_release_s_bundle_and_keeps_the_copy_s_settings_secrets_and_data(
    tmp_path: Path,
) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder)
    assert done.returncode == 0, done.stderr
    assert files_in(folder) | {"install.sh": ""} == {name: f"new {name}\n" for name in BUNDLE_FILES} | {
        "install.sh": ""
    }
    assert (folder / ".env").read_text() == WITH_UPDATER.replace("VIKHA_VERSION=0.4.0", "VIKHA_VERSION=0.5.0")
    assert ((folder / "secrets/db_password").read_text(), (folder / "team/people.json").read_text()) == ("kept", "[]")
    assert f"install {folder}" in calls(tmp_path)


def test_the_bundle_is_fetched_from_the_release_before_anything_changes(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    upgrade_bundled(tmp_path, folder)
    log = calls(tmp_path)
    fetched = [line for line in log if "--output" in line and "/vikha-v0.4.0/" not in line]
    assert len(fetched) == 1
    assert fetched[0].endswith(
        "https://github.com/codestreamly/vikha/releases/download/vikha-v0.5.0/vikha-deploy-0.5.0.tar.gz"
    )
    assert log.index(fetched[0]) < next(i for i, line in enumerate(log) if line.endswith(" stop gantt"))


def test_the_new_updater_is_pulled_with_the_app_and_recreated_from_outside_it_once_the_app_runs(
    tmp_path: Path,
) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder)
    assert done.returncode == 0, done.stderr
    log = docker_calls(tmp_path, folder)
    assert log[0] == "0.5.0|compose pull gantt updater"
    assert log[-2:] == [
        "0.5.0|compose up -d gantt",
        (
            '|compose run --detach --rm --no-deps --entrypoint sh updater -c sleep 5; cd "$0" && "$@" up -d --no-deps'
            f" updater {folder} docker compose --project-directory {folder}"
        ),
    ]


def test_a_failed_start_puts_the_old_bundle_back_and_leaves_the_old_updater(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, health="0.4.0")
    assert done.returncode == 4
    assert files_in(folder) == OLD
    assert [line for line in docker_calls(tmp_path, folder) if " run " in line] == []
    assert (folder / ".env").read_text() == WITH_UPDATER


def test_a_bundle_that_cannot_be_fetched_changes_nothing(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, STUB_BUNDLE="")
    assert done.returncode == 1
    assert "could not fetch the release's bundle" in done.stderr
    assert [line for line in docker_calls(tmp_path, folder) if " stop " in line] == []
    assert files_in(folder) == OLD


def test_a_copy_without_the_updater_moves_the_app_and_its_bundle_alone(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path, env=ENV)
    done = upgrade_bundled(tmp_path, folder)
    assert done.returncode == 0, done.stderr
    log = docker_calls(tmp_path, folder)
    assert (log[0], [line for line in log if "updater" in line]) == ("0.5.0|compose pull gantt", [])
    assert (folder / "compose.yaml").read_text() == "new compose.yaml\n"


def test_the_updater_names_where_health_answers(tmp_path: Path) -> None:
    folder = bundled_copy(tmp_path)
    done = upgrade_bundled(tmp_path, folder, VIKHA_HEALTH_URL="http://gantt:8080/health")
    assert done.returncode == 0, done.stderr
    assert [line for line in calls(tmp_path) if line.startswith("curl ") and "--output" not in line] == [
        "curl --silent --fail --max-time 2 --header Host: 127.0.0.1 http://gantt:8080/health"
    ]
