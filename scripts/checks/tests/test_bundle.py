# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A release's install bundle is self-contained (VK-49): scripts/bundle.sh, then deploy/install.sh from it.

The bundle is built for real into a temporary folder, unpacked into a new copy's folder and installed there; nothing
in the unpacked folder may name this repository's paths. No container, image or network is touched.

The secrets' owners are checked as the chown calls install.sh makes, not by a container reading them: Compose
bind-mounts a `file:` secret as the host file, with its owner and mode, and ignores the long syntax's uid, gid and
mode outside Swarm (docker/compose pkg/compose/create.go and secrets.go), so the numeric owner and the mode are what
decides whether postgres (uid 999) and the app (uid and gid 10001) can read it.
"""

from __future__ import annotations

import os
import stat
import subprocess
import tarfile
from pathlib import Path

from repo import ROOT
from shellstubs import calls as logged
from shellstubs import install

BUNDLE = ROOT / "scripts/bundle.sh"
# sudo logs what it was asked: the test is not root and cannot give files to other ids.
SUDO = '#!/bin/sh\nprintf "sudo %s\\n" "$*" >> "$STUB_LOG"\n'
FILES = [".env.example", "INSTALL.md", "backups.sh", "compose.yaml", "install.sh", "upgrade.sh"]


def bundled(tmp_path: Path, version: str = "1.5.0") -> Path:
    """The bundle of the version, unpacked into a new copy's folder."""
    out = tmp_path / "out"
    subprocess.run(["bash", str(BUNDLE), version, str(out)], check=True, capture_output=True)
    folder = tmp_path / "copy"
    folder.mkdir()
    with tarfile.open(out / f"vikha-deploy-{version}.tar.gz") as archive:
        archive.extractall(folder, filter="data")
    return folder


def test_the_bundle_holds_the_copy_files_flat_with_the_version_written_in(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    assert sorted(p.name for p in folder.iterdir()) == FILES
    assert "VIKHA_VERSION=1.5.0\n" in (folder / ".env.example").read_text()
    assert "@VERSION@" not in (folder / ".env.example").read_text()
    # The instructions an agent reads in the repository are the bundle's, word for word: they name no version.
    assert (folder / "INSTALL.md").read_text() == (ROOT / "deploy/INSTALL.md").read_text()
    assert "@VERSION@" not in (folder / "INSTALL.md").read_text()


def test_the_bundled_upgrade_reads_backups_beside_it_not_the_repository(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    (folder / "backups.sh").write_text("echo 'backups.sh beside upgrade.sh' >&2\n")
    run = subprocess.run(["bash", "upgrade.sh"], cwd=folder, capture_output=True, text=True, check=False)
    assert (run.returncode, run.stderr) == (
        2,
        "backups.sh beside upgrade.sh\nusage: bash upgrade.sh <version, e.g. 0.5.0> [<the copy's folder>]\n",
    )


def test_the_notes_open_with_the_install_and_update_commands(tmp_path: Path) -> None:
    bundled(tmp_path)
    notes = (tmp_path / "out/notes-head-1.5.0.md").read_text()
    assert "releases/download/vikha-v1.5.0/vikha-deploy-1.5.0.tar.gz | tar -xz && bash install.sh" in notes
    assert "bash upgrade.sh 1.5.0" in notes


def test_a_version_that_is_not_a_release_is_refused(tmp_path: Path) -> None:
    run = subprocess.run(
        ["bash", str(BUNDLE), "1.5.0-rc.1", str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert (run.returncode, run.stderr) == (2, "usage: bash scripts/bundle.sh <version, e.g. 0.5.0> <out folder>\n")


def installed(tmp_path: Path) -> Path:
    """The bundle unpacked and installed, `sudo` a stub that logs what it was asked instead of running it."""
    folder = bundled(tmp_path)
    stubs = install(tmp_path, {"sudo": SUDO})
    subprocess.run(["bash", "install.sh"], cwd=folder, check=True, capture_output=True, env=os.environ | stubs)
    return folder


def test_install_makes_the_env_secrets_and_folders_once(tmp_path: Path) -> None:
    folder = installed(tmp_path)
    env = (folder / ".env").read_text()
    assert f"VIKHA_FOLDER={folder.resolve()}\n" in env
    secrets = sorted(p.name for p in (folder / "secrets").iterdir())
    assert secrets == ["db_admin_password", "db_password", "updater_secret"]
    assert len((folder / "secrets/updater_secret").read_text()) == 44
    assert all((folder / name).is_dir() for name in ["team", "finance", "backups"])


def test_a_second_run_on_a_complete_copy_changes_nothing_and_needs_no_root(tmp_path: Path) -> None:
    folder = installed(tmp_path)
    env = (folder / ".env").read_text()
    secret = (folder / "secrets/updater_secret").read_text()
    stubs = install(tmp_path, {"sudo": SUDO})
    before = len(logged(tmp_path))
    again = subprocess.run(
        ["bash", "install.sh"], cwd=folder, capture_output=True, text=True, check=False, env=os.environ | stubs
    )
    assert (again.returncode, again.stdout) == (0, "install: this copy has everything; nothing was changed\n")
    assert (folder / ".env").read_text() == env
    assert (folder / "secrets/updater_secret").read_text() == secret
    assert len(logged(tmp_path)) == before


HAND_ENV = (
    "VIKHA_VERSION=0.5.0\nVIKHA_PORT=63300\nATLASSIAN_SITE=https://acme.atlassian.net\nCOMPOSE_PROJECT_NAME=vikha\n"
)


def hand_copy(tmp_path: Path, env: str = HAND_ENV) -> Path:
    """A copy set up by hand before the updater: its .env, its database secrets and data, then the bundle beside."""
    folder = bundled(tmp_path)
    (folder / ".env").write_text(env)
    (folder / "secrets").mkdir()
    for name, text in [("db_password", "kept-pw"), ("db_admin_password", "kept-admin")]:
        (folder / "secrets" / name).write_text(text)
        (folder / "secrets" / name).chmod(0o644)
    (folder / "team").mkdir()
    (folder / "team/config.toml").write_text("[[people]]\nname = 'Nadia'\n")
    return folder


def test_a_copy_set_up_by_hand_gets_only_what_the_updater_needs(tmp_path: Path) -> None:
    folder = hand_copy(tmp_path)
    stubs = install(tmp_path, {"sudo": SUDO})
    run = subprocess.run(
        ["bash", "install.sh"], cwd=folder, capture_output=True, text=True, check=False, env=os.environ | stubs
    )
    assert run.returncode == 0, run.stderr
    assert (folder / ".env").read_text() == (
        HAND_ENV + "\n# The updater, the Settings button's «Update to …», added by install.sh.\n"
        f"COMPOSE_PROFILES=updater\nVIKHA_FOLDER={folder.resolve()}\nVIKHA_UPDATER_URL=http://updater:8090\n"
    )
    secrets = folder.resolve() / "secrets"
    assert [(secrets / n).read_text() for n in ["db_password", "db_admin_password"]] == ["kept-pw", "kept-admin"]
    assert stat.S_IMODE((secrets / "db_password").stat().st_mode) == 0o644
    assert len((secrets / "updater_secret").read_text()) == 44
    assert stat.S_IMODE((secrets / "updater_secret").stat().st_mode) == 0o400
    assert logged(tmp_path) == [f"sudo chown 10001:10001 {secrets}/updater_secret"]
    assert (folder / "team/config.toml").read_text() == "[[people]]\nname = 'Nadia'\n"
    assert run.stdout.splitlines()[-1] == "install: restart the copy to start what was added: docker compose up -d"


def test_a_refused_sudo_leaves_no_secret_behind_and_the_next_run_finishes(tmp_path: Path) -> None:
    folder = hand_copy(tmp_path)
    refused = install(tmp_path, {"sudo": "#!/bin/sh\nexit 1\n"})
    run = subprocess.run(
        ["bash", "install.sh"], cwd=folder, capture_output=True, text=True, check=False, env=os.environ | refused
    )
    assert run.returncode == 1
    assert not (folder / "secrets/updater_secret").exists()
    stubs = install(tmp_path, {"sudo": SUDO})
    subprocess.run(["bash", "install.sh"], cwd=folder, capture_output=True, check=True, env=os.environ | stubs)
    assert logged(tmp_path) == [f"sudo chown 10001:10001 {folder.resolve()}/secrets/updater_secret"]
    assert (folder / ".env").read_text().count("COMPOSE_PROFILES=") == 1


def test_a_setting_the_copy_already_has_is_never_overwritten_or_doubled(tmp_path: Path) -> None:
    folder = hand_copy(tmp_path, HAND_ENV + "VIKHA_UPDATER_URL=http://updater:9999\n")
    stubs = install(tmp_path, {"sudo": SUDO})
    subprocess.run(["bash", "install.sh"], cwd=folder, capture_output=True, check=True, env=os.environ | stubs)
    env = (folder / ".env").read_text()
    assert env.count("VIKHA_UPDATER_URL=") == 1
    assert "VIKHA_UPDATER_URL=http://updater:9999\n" in env
    assert "COMPOSE_PROFILES=updater\n" in env


def test_install_names_the_one_address_to_open(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    stubs = install(tmp_path, {"sudo": SUDO})
    run = subprocess.run(
        ["bash", "install.sh"], cwd=folder, check=True, capture_output=True, text=True, env=os.environ | stubs
    )
    last = run.stdout.splitlines()[-1]
    assert last == "install: then start it: docker compose up -d, and open https://vikha-team.local"
    assert "\n# VIKHA_DOMAIN=vikha-team.local\n" in (folder / ".env").read_text()


def test_the_secrets_are_readable_by_no_one_on_the_machine_but_their_owners(tmp_path: Path) -> None:
    folder = installed(tmp_path)
    secrets = folder / "secrets"
    modes = {p.name: stat.S_IMODE(p.stat().st_mode) for p in [secrets, *secrets.iterdir()]}
    assert modes == {"secrets": 0o750, "db_admin_password": 0o400, "db_password": 0o440, "updater_secret": 0o400}


def test_each_secret_is_given_to_the_container_users_that_read_it(tmp_path: Path) -> None:
    folder = installed(tmp_path)
    secrets = folder.resolve() / "secrets"
    assert logged(tmp_path) == [
        f"sudo chown 999:999 {secrets}/db_admin_password",
        f"sudo chown 999:10001 {secrets}/db_password",
        f"sudo chown 10001:10001 {secrets}/updater_secret",
        f"sudo chgrp 10001 {secrets}",
    ]


def test_the_app_image_runs_as_the_uid_and_gid_the_secrets_are_given_to() -> None:
    dockerfile = (ROOT / "apps/gantt/Dockerfile").read_text()
    assert "groupadd --system --gid 10001 gantt && useradd --system --uid 10001 --gid 10001 gantt" in dockerfile


def test_install_refuses_a_folder_without_a_bundle(tmp_path: Path) -> None:
    run = subprocess.run(
        ["bash", str(ROOT / "deploy/install.sh"), str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert run.returncode == 1
    assert "holds no unpacked vikha-deploy bundle" in run.stderr
