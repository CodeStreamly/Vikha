# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The upgrade file of the release that lets the team's calendar go, as somebody who runs a copy of their own reads it.

Its step is run here as `deploy/upgrade.sh` runs it, in a copy's folder with invented settings: it names what may be
taken out and changes nothing. Its sql check is run by nothing here: it needs a copy's database.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from repo import ROOT
from upgrade_files import Step, Upgrade, read_upgrade

FILE = ROOT / "deploy/upgrades/0.28.0.json"
SETTINGS = ["TIME_OFF_CALENDAR_ID", "TIME_OFF_ICS_URL"]
FILES = ["secrets/google-calendar-token.json", "secrets/google-oauth-client.json"]
GONE = ["connected in the settings", "calendar-auth", "authorize-calendar"]
STAYS = ["Every time off that came from it stays", "Signing in with Google stays"]


def upgrade() -> Upgrade:
    """The release's upgrade file, read."""
    found = read_upgrade(FILE.read_text(encoding="utf-8"))
    assert isinstance(found, Upgrade), found
    return found


def named_step() -> Step:
    """The step that names what of the calendar is left in the copy's folder."""
    (step,) = upgrade().steps
    return step


def ran(command: str, folder: Path) -> subprocess.CompletedProcess[str]:
    """A step's command run in the folder, as `upgrade.sh` runs a shell one."""
    return subprocess.run(["bash", "-c", command], cwd=folder, capture_output=True, text=True, check=False)


def copy_with(folder: Path, settings: str, files: list[str]) -> Path:
    """A copy's folder with these lines in its `.env` and these secrets."""
    (folder / "secrets").mkdir()
    (folder / ".env").write_text(f"VIKHA_VERSION=0.26.0\n{settings}")
    for name in files:
        (folder / name).write_text("{}\n")
    return folder


@pytest.mark.parametrize("named", [*GONE, *STAYS, *SETTINGS, *FILES, "compose.override.yaml"])
def test_ac5_the_upgrade_file_names_what_is_gone_what_stays_and_what_may_be_taken_out(named: str) -> None:
    assert named in upgrade().summary


def test_ac5_it_says_how_to_end_vikha_s_access_in_google_and_that_going_back_brings_no_key() -> None:
    found = upgrade()
    assert "https://myaccount.google.com/linkedapps" in found.summary
    assert any("dump" in line and "key" in line for line in found.rollback)


def test_ac5_it_says_what_the_update_does_where_the_copy_s_own_settings_still_name_the_service() -> None:
    assert "take that part out before the update" in upgrade().summary
    assert "the update goes back to the old one" in upgrade().summary


def test_ac5_the_step_names_what_is_left_in_the_folder_without_its_values_and_changes_nothing(tmp_path: Path) -> None:
    address = "https://calendar.example/private-1"
    folder = copy_with(tmp_path, f"TIME_OFF_CALENDAR_ID=\n  export TIME_OFF_ICS_URL = {address}\n", FILES)
    before = (folder / ".env").read_text()
    step = named_step()
    assert ran(step.applies_if, folder).returncode == 0
    told = ran(step.do, folder)
    assert told.returncode == 0
    assert [name for name in [*SETTINGS, *FILES] if name not in told.stdout] == []
    assert address not in told.stdout
    assert ran(step.verify, folder).returncode == 0
    assert ((folder / ".env").read_text(), [(folder / name).exists() for name in FILES]) == (before, [True, True])


@pytest.mark.parametrize(("settings", "files"), [("TIME_OFF_ICS_URL=x\n", []), ("", FILES[:1]), ("", FILES[1:])])
def test_ac5_the_step_runs_where_something_of_the_calendar_is_left(
    tmp_path: Path, settings: str, files: list[str]
) -> None:
    assert ran(named_step().applies_if, copy_with(tmp_path, settings, files)).returncode == 0


@pytest.mark.parametrize("settings", ["", "# TIME_OFF_CALENDAR_ID=\n"])
def test_ac5_the_step_is_passed_over_where_nothing_of_the_calendar_is_left(tmp_path: Path, settings: str) -> None:
    assert ran(named_step().applies_if, copy_with(tmp_path, settings, [])).returncode != 0


def test_the_field_that_told_where_a_time_off_came_from_is_no_record_lost() -> None:
    assert upgrade().answers == ("/api/plan plan.timeOff.source",)
