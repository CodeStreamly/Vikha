# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A release's install bundle is self-contained (VK-49): scripts/bundle.sh, then deploy/install.sh from it.

The bundle is built for real into a temporary folder, unpacked into a new copy's folder and installed there; nothing
in the unpacked folder may name this repository's paths. No container, image or network is touched.

The secrets stay the person's, made with no root; who reads them inside Docker is the compose service
`secret-copy`'s work, held by test_copy_secrets.py.
"""

from __future__ import annotations

import os
import re
import stat
import subprocess
import tarfile
from pathlib import Path

from repo import ROOT
from shellstubs import calls as logged
from shellstubs import install
from upgrade_files import read_manifest, read_upgrade

BUNDLE = ROOT / "scripts/bundle.sh"
RELEASE = ROOT / ".github/workflows/release.yml"
# sudo logs what it was asked: the test is not root and cannot give files to other ids.
SUDO = '#!/bin/sh\nprintf "sudo %s\\n" "$*" >> "$STUB_LOG"\n'
FILES = [
    ".env.example",
    "INSTALL.md",
    "backups.sh",
    "compose.yaml",
    "install-checks.sh",
    "install-from.sh",
    "install-vikha.sh",
    "install.sh",
    "upgrade-manifest.json",
    "upgrade.sh",
]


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


def test_the_bundle_and_the_release_carry_the_upgrade_files_joined_into_one_manifest(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    manifest = (folder / "upgrade-manifest.json").read_text()
    assert manifest == (tmp_path / "out/upgrade-manifest.json").read_text()
    kept = [(ROOT / f"deploy/upgrades/{version}.json").read_text() for version in ("0.9.0", "0.28.0")]
    assert read_manifest(manifest) == [read_upgrade(text) for text in kept]


def test_the_bundled_upgrade_reads_backups_beside_it_not_the_repository(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    (folder / "backups.sh").write_text("echo 'backups.sh beside upgrade.sh' >&2\n")
    run = subprocess.run(["bash", "upgrade.sh"], cwd=folder, capture_output=True, text=True, check=False)
    assert run.returncode == 2
    assert run.stderr.splitlines() == [
        "backups.sh beside upgrade.sh",
        "usage: bash upgrade.sh <version, e.g. 0.5.0, or edge build, e.g. edge-1a2b3c4> [<the copy's folder>]",
    ]


def test_ac1_the_install_command_is_an_asset_of_its_own_beside_the_bundle(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    asset = (tmp_path / "out/install-vikha.sh").read_text()
    source = (ROOT / "deploy/install-vikha.sh").read_text()
    assert asset == (folder / "install-vikha.sh").read_text() == source.replace("@VERSION@", "1.5.0")
    assert "\nRELEASED=1.5.0\n" in asset
    upload = next(line for line in RELEASE.read_text().splitlines() if "gh release upload" in line)
    assert 0 < upload.index("vikha-deploy-") < upload.index(" out/install-vikha.sh ")


def jobs() -> dict[str, str]:
    """The text of every job of the release workflow, by its name."""
    parts = re.split(r"^  ([a-z-]+):\n", RELEASE.read_text().split("\njobs:\n")[1], flags=re.MULTILINE)
    return dict(zip(parts[1::2], parts[2::2], strict=True))


def test_the_product_s_newest_release_is_marked_latest_with_the_manifest_s_version() -> None:
    run = next(line.split("run: ", 1)[1] for line in jobs()["latest"].splitlines() if "--latest" in line)
    stub = 'gh() { echo "gh $*"; }\n'
    said = subprocess.run(["bash", "-c", stub + run], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    version = (ROOT / "version.txt").read_text().split()[0]
    assert said == f"gh release edit vikha-v{version} --latest\n"


def test_the_latest_mark_waits_for_the_bundle_and_is_made_after_the_plugin_s_release_too() -> None:
    latest = jobs()["latest"]
    assert "    needs: [release-please, bundle]\n" in latest
    # `!cancelled()`: without it a job whose need was skipped (the bundle, when only the plugin came out) is skipped too.
    condition = next(line for line in latest.splitlines() if line.startswith("    if: "))
    assert "!cancelled()" in condition
    assert "needs.release-please.outputs.released == 'true'" in condition
    assert 'contains(fromJSON(\'["success", "skipped"]\'), needs.bundle.result)' in condition
    assert "released: ${{ steps.release.outputs.releases_created }}" in jobs()["release-please"]


def test_a_failed_latest_mark_stops_neither_the_bundle_nor_the_image() -> None:
    needs = {name: line for name, text in jobs().items() for line in text.splitlines() if line.startswith("    needs:")}
    assert [name for name, line in needs.items() if "latest" in line] == []
    assert [name for name, text in jobs().items() if "--latest" in text] == ["latest"]
    assert set(jobs()) == {"release-please", "image", "bundle", "latest"}


def test_the_notes_open_with_the_guide_s_install_line_and_the_update_command(tmp_path: Path) -> None:
    bundled(tmp_path)
    notes = (tmp_path / "out/notes-head-1.5.0.md").read_text()
    assert "[INSTALL.md](https://github.com/codestreamly/vikha/blob/main/deploy/INSTALL.md#install)" in notes
    assert "bash upgrade.sh 1.5.0" in notes


def test_a_version_that_is_not_a_release_is_refused(tmp_path: Path) -> None:
    run = subprocess.run(
        ["bash", str(BUNDLE), "1.5.0-rc.1", str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert (run.returncode, run.stderr) == (2, "usage: bash scripts/bundle.sh <version, e.g. 0.5.0> <out folder>\n")


def installed(tmp_path: Path) -> Path:
    """The bundle unpacked and installed, `sudo` a stub that logs any call, so a test sees that none was made."""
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
    "VIKHA_DOMAIN=acme.local\n"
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
    assert stat.S_IMODE((secrets / "updater_secret").stat().st_mode) == 0o600
    assert logged(tmp_path) == []
    assert (folder / "team/config.toml").read_text() == "[[people]]\nname = 'Nadia'\n"
    assert run.stdout.splitlines()[-1] == "install: restart the copy to start what was added: docker compose up -d"


def test_a_setting_the_copy_already_has_is_never_overwritten_or_doubled(tmp_path: Path) -> None:
    folder = hand_copy(tmp_path, HAND_ENV + "VIKHA_UPDATER_URL=http://updater:9999\n")
    stubs = install(tmp_path, {"sudo": SUDO})
    subprocess.run(["bash", "install.sh"], cwd=folder, capture_output=True, check=True, env=os.environ | stubs)
    env = (folder / ".env").read_text()
    assert env.count("VIKHA_UPDATER_URL=") == 1
    assert "VIKHA_UPDATER_URL=http://updater:9999\n" in env
    assert "COMPOSE_PROFILES=updater\n" in env


def test_ac1_a_new_copy_names_the_default_address_in_its_env_and_says_to_open_it(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    stubs = install(tmp_path, {"sudo": SUDO})
    run = subprocess.run(
        ["bash", "install.sh"], cwd=folder, check=True, capture_output=True, text=True, env=os.environ | stubs
    )
    last = run.stdout.splitlines()[-1]
    assert last == "install: then start it: docker compose up -d, and open https://vikha.local"
    env = (folder / ".env").read_text().splitlines()
    assert [line for line in env if "VIKHA_DOMAIN=" in line and not line.startswith("#")] == [
        "VIKHA_DOMAIN=vikha.local"
    ]


def test_the_secrets_belong_to_the_person_and_no_one_else_on_the_machine_reads_them(tmp_path: Path) -> None:
    folder = installed(tmp_path)
    secrets = folder / "secrets"
    modes = {p.name: stat.S_IMODE(p.stat().st_mode) for p in [secrets, *secrets.iterdir()]}
    assert modes == {"secrets": 0o700, "db_admin_password": 0o600, "db_password": 0o600, "updater_secret": 0o600}
    assert {p.stat().st_uid for p in [secrets, *secrets.iterdir()]} == {os.getuid()}


def test_install_needs_no_root(tmp_path: Path) -> None:
    installed(tmp_path)
    assert logged(tmp_path) == []


def test_install_refuses_a_folder_without_a_bundle(tmp_path: Path) -> None:
    run = subprocess.run(
        ["bash", str(ROOT / "deploy/install.sh"), str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert run.returncode == 1
    assert "holds no unpacked vikha-deploy bundle" in run.stderr
