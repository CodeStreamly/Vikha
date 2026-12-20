# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A new copy is brought back from an old copy's folder by `install.sh --from` (#366).

install.sh runs for real in a temporary folder that holds what it reads from a bundle (`.env.example` with the
version written in, `compose.yaml`); the old copy is a folder made here with invented settings. No container,
image or network is touched: loading the dump into the database is INSTALL.md's step, run by the agent.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from repo import ROOT

INSTALL = ROOT / "deploy/install.sh"


def new_copy(tmp_path: Path) -> Path:
    """A new copy's folder with the bundle's files install.sh reads, at version 1.6.0."""
    folder = tmp_path / "copy"
    folder.mkdir()
    example = (ROOT / "deploy/.env.example").read_text(encoding="utf-8").replace("@VERSION@", "1.6.0")
    (folder / ".env.example").write_text(example)
    (folder / "compose.yaml").write_text((ROOT / "deploy/compose.yaml").read_text(encoding="utf-8"))
    return folder


def old_copy(tmp_path: Path) -> Path:
    """An old copy's folder: its settings, secrets, team, finance and two dumps."""
    old = tmp_path / "old"
    for name in ["secrets", "team", "finance", "backups"]:
        (old / name).mkdir(parents=True)
    (old / ".env").write_text(
        f"VIKHA_VERSION=1.5.0\nVIKHA_FOLDER={old}\nVIKHA_DOMAIN=acme.local\nJIRA_PROJECT=ACME\nCOMPOSE_PROFILES=updater\n"
    )
    for name, text in {"db_password": "cGFzcw==", "db_admin_password": "YWRtaW4=", "workspace.key": "a2V5"}.items():
        (old / "secrets" / name).write_text(text)
    (old / "team/config.toml").write_text('timezone = "Europe/Lisbon"\n')
    (old / "finance/payments.json").write_text("[]\n")
    (old / "backups/gantt-2026-12-20-182018-stop.dump").write_text("newest")
    (old / "backups/gantt-2026-12-20.dump").write_text("older")
    os.utime(old / "backups/gantt-2026-12-20.dump", (1_797_000_000, 1_797_000_000))
    return old


def run(folder: Path, *args: str) -> subprocess.CompletedProcess[str]:
    """install.sh in the folder, with its arguments."""
    return subprocess.run(["bash", str(INSTALL), *args], cwd=folder, capture_output=True, text=True, check=False)


def test_a_new_copy_sets_no_tracker_so_the_page_can_set_it(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    assert run(folder).returncode == 0
    env = (folder / ".env").read_text()
    set_here = [line for line in env.splitlines() if line.startswith(("ATLASSIAN_SITE=", "JIRA_PROJECT="))]
    assert set_here == ["ATLASSIAN_SITE=", "JIRA_PROJECT="]


def test_ac1_the_agent_asks_the_four_questions_first_each_with_its_default() -> None:
    guide = (ROOT / "deploy/INSTALL.md").read_text(encoding="utf-8")
    first = guide[guide.index("- **Ask first, in one message**") : guide.index("- **Decide alone**")]
    assert "1. Where: the copy's folder (default `~/vikha`)." in first
    assert "2. New, or brought back from an old copy's folder (then: which folder)." in first
    assert "3. The address (default `vikha-team.local`)." in first
    assert "4. The port (default `63300`;" in first
    assert "bash install.sh --from <the old copy's folder>" in guide


def test_ac2_a_copy_from_an_old_folder_takes_its_secrets_team_finance_and_dumps(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    assert run(folder, "--from", str(old)).returncode == 0
    secrets = sorted(path.name for path in (folder / "secrets").iterdir())
    assert secrets == ["db_admin_password", "db_password", "updater_secret", "workspace.key"]
    assert (folder / "secrets/workspace.key").read_text() == "a2V5"
    assert (folder / "secrets/workspace.key").stat().st_mode & 0o777 == 0o600
    assert (folder / "team/config.toml").read_text() == 'timezone = "Europe/Lisbon"\n'
    assert (folder / "finance/payments.json").read_text() == "[]\n"
    assert sorted(path.name for path in (folder / "backups").iterdir()) == [
        "gantt-2026-12-20-182018-stop.dump",
        "gantt-2026-12-20.dump",
    ]


def test_ac2_the_old_settings_come_with_this_folder_and_this_bundle_s_version(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    run(folder, "--from", str(old))
    env = (folder / ".env").read_text()
    assert "VIKHA_VERSION=1.6.0\n" in env
    assert f"VIKHA_FOLDER={folder.resolve()}\n" in env
    assert "VIKHA_DOMAIN=acme.local\nJIRA_PROJECT=ACME\n" in env
    assert "VIKHA_UPDATER_URL=http://updater:8090\n" in env
    assert "VIKHA_VERSION=1.5.0" not in env


def test_ac2_a_secret_is_the_person_s_alone_from_the_moment_it_is_written(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (old / "secrets/db_password").chmod(0o644)
    (old / "secrets").chmod(0o755)
    (old / "team").chmod(0o000)
    try:
        stopped = run(folder, "--from", str(old))
    finally:
        (old / "team").chmod(0o755)
    assert stopped.returncode == 1
    assert (folder / "secrets/db_password").stat().st_mode & 0o777 == 0o600
    assert (folder / "secrets").stat().st_mode & 0o777 == 0o700


def test_ac4_a_secret_that_is_a_link_is_refused(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    elsewhere = tmp_path / "elsewhere"
    elsewhere.write_text("not a secret of the copy")
    (old / "secrets/confluence.env").symlink_to(elsewhere)
    result = run(folder, "--from", str(old))
    assert (result.returncode, result.stderr) == (1, f"install: {old}/secrets/confluence.env is not a plain file\n")
    assert not (folder / "secrets/confluence.env").exists()


def test_ac3_it_names_the_newest_dump_and_the_commands_that_load_it(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    said = run(folder, "--from", str(old)).stdout
    assert "docker compose up -d --wait db\n" in said
    assert "backups/gantt-2026-12-20-182018-stop.dump\n" in said
    assert "restore_into" in said


def test_ac4_an_old_folder_that_holds_no_copy_is_refused_and_nothing_is_made(tmp_path: Path) -> None:
    folder = new_copy(tmp_path)
    empty = tmp_path / "empty"
    empty.mkdir()
    result = run(folder, "--from", str(empty))
    assert (result.returncode, result.stderr) == (1, f"install: {empty} holds no copy (.env and secrets/)\n")
    assert sorted(path.name for path in folder.iterdir()) == [".env.example", "compose.yaml"]


def test_ac4_a_folder_that_is_a_copy_already_takes_nothing_from_the_old_one(tmp_path: Path) -> None:
    folder, old = new_copy(tmp_path), old_copy(tmp_path)
    (folder / ".env").write_text("VIKHA_DOMAIN=kept.local\n")
    result = run(folder, "--from", str(old))
    assert (result.returncode, result.stderr) == (
        1,
        f"install: {folder.resolve()} is a copy already; --from needs a new folder\n",
    )
    assert (folder / ".env").read_text() == "VIKHA_DOMAIN=kept.local\n"
