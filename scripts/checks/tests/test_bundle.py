"""A release's install bundle is self-contained (VK-49): scripts/bundle.sh, then deploy/install.sh from it.

The bundle is built for real into a temporary folder, unpacked into a new copy's folder and installed there; nothing
in the unpacked folder may name this repository's paths. No container, image or network is touched.
"""

from __future__ import annotations

import subprocess
import tarfile
from pathlib import Path

from repo import ROOT

BUNDLE = ROOT / "scripts/bundle.sh"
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
    assert (folder / "INSTALL.md").read_text().startswith("# Install Vikha 1.5.0 on your own machine\n")
    assert "vikha-v1.5.0/vikha-deploy-1.5.0.tar.gz" in (folder / "INSTALL.md").read_text()
    assert "@VERSION@" not in (folder / ".env.example").read_text() + (folder / "INSTALL.md").read_text()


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


def test_install_makes_the_env_secrets_and_folders_once(tmp_path: Path) -> None:
    folder = bundled(tmp_path)
    subprocess.run(["bash", "install.sh"], cwd=folder, check=True, capture_output=True)
    env = (folder / ".env").read_text()
    assert f"VIKHA_FOLDER={folder.resolve()}\n" in env
    secrets = sorted(p.name for p in (folder / "secrets").iterdir())
    assert secrets == ["db_admin_password", "db_password", "updater_secret"]
    assert len((folder / "secrets/updater_secret").read_text()) == 44
    assert all((folder / name).is_dir() for name in ["team", "finance", "backups"])
    again = subprocess.run(["bash", "install.sh"], cwd=folder, capture_output=True, text=True, check=False)
    assert again.returncode == 1
    assert "this folder is a copy already; nothing was changed" in again.stderr
    assert (folder / ".env").read_text() == env


def test_install_refuses_a_folder_without_a_bundle(tmp_path: Path) -> None:
    run = subprocess.run(
        ["bash", str(ROOT / "deploy/install.sh"), str(tmp_path)], capture_output=True, text=True, check=False
    )
    assert run.returncode == 1
    assert "holds no unpacked vikha-deploy bundle" in run.stderr
