# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An upgrade takes the steps the release's upgrade files give this copy, and only where they apply (#217).

deploy/upgrade.sh asks the new image for the plan (the server's `upgrade-plan`, run here by the docker stub with the
real server under node), runs each step whose read-only check holds on the copy, then its action and its verify, and
the checks after the start. The copy's database is a file of the recorded migration names that the stub's psql
answers from: `SELECT EXISTS` of one name, `SELECT NOT EXISTS ... AND EXISTS` of two, the check that no old name is
left, and `UPDATE` renaming one (or not, with STUB_STUCK set). The rest of the stubs are test_upgrade.py's.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from repo import ROOT
from shellstubs import calls, install
from test_upgrade import DOCKER, ENV, copy_folder

# The old names of the migrations 0.9.0 records under new ones, and the new names, in order.
OLD = (
    "0001_settings",
    "0002_payments",
    "0003_payment_without_date",
    "0004_monthly_fee_by_contract",
    "0005_costs",
    "0006_referrals_are_not_receivables",
    "0007_night_updates",
    "0008_agent_key",
)
NEW = (
    "20261208143533_settings",
    "20261208143534_payments",
    "20261208143535_payment_without_date",
    "20261208143536_monthly_fee_by_contract",
    "20261208143537_costs",
    "20261208143538_referrals_are_not_receivables",
    "20261216202248_night_updates",
    "20261217101344_agent_key",
)
# psql in the copy's db service, answering from STUB_RECORDED (one recorded name a line).
DATABASE = """  *" up -d gantt") echo "${VIKHA_VERSION:-$STUB_PREVIOUS}" > "$STUB_RUNS" ;;
  *" exec -T "*"db psql "*)
    for sql in "$@"; do :; done
    first=$(printf '%s' "$sql" | grep -o "'[^']*'" | sed -n 1p | tr -d "'")
    second=$(printf '%s' "$sql" | grep -o "'[^']*'" | sed -n 2p | tr -d "'")
    has() { grep -qx "$1" "$STUB_RECORDED"; }
    case "$sql" in
      "SELECT EXISTS"*) if has "$first"; then echo t; else echo f; fi ;;
      "SELECT NOT EXISTS"*" AND "*) if ! has "$first" && has "$second"; then echo t; else echo f; fi ;;
      "SELECT NOT EXISTS"*) if grep -q '^000[0-9]_' "$STUB_RECORDED"; then echo f; else echo t; fi ;;
      UPDATE*) [ -n "${STUB_STUCK:-}" ] || sed -i.bak "s/^$second\\$/$first/" "$STUB_RECORDED" ;;
    esac ;;
"""
STUB = DOCKER.replace("  *upgrade-plan*)", DATABASE + "  *upgrade-plan*)")
# /health: ok, with the version `up -d gantt` last started (STUB_RUNS); nothing before.
HEALTH = '#!/bin/sh\necho "{\\"status\\":\\"ok\\",\\"version\\":\\"$(cat "$STUB_RUNS" 2>/dev/null)\\"}"\n'
SERVER = ROOT / "apps/gantt/server"
# The one statement a copy that recorded only 0001_settings is given to run.
RENAME_SETTINGS = "UPDATE schema_migrations SET version = '20261208143533_settings' WHERE version = '0001_settings'"


def upgrade_to_090(
    tmp_path: Path, version: str, names: tuple[str, ...], **extra: str
) -> subprocess.CompletedProcess[str]:
    """A copy on `version` with these migrations recorded, upgraded to 0.9.0 from the checkout."""
    folder = copy_folder(tmp_path, env=ENV.replace("VIKHA_VERSION=0.4.0", f"VIKHA_VERSION={version}"))
    (tmp_path / "recorded").write_text("".join(f"{name}\n" for name in names))
    env = {k: v for k, v in os.environ.items() if k != "VIKHA_VERSION"} | install(
        tmp_path, {"docker": STUB, "curl": HEALTH}
    )
    env |= {"STUB_BACKUPS": str(folder / "backups"), "STUB_RECORDED": str(tmp_path / "recorded")}
    env |= {"STUB_PREVIOUS": version, "STUB_RUNS": str(tmp_path / "runs")}
    env |= {"STUB_SERVER": str(SERVER), "VIKHA_UPGRADE_WAIT": "1"} | extra
    script = [str(ROOT / "deploy/upgrade.sh"), "0.9.0", str(folder)]
    return subprocess.run(["bash", *script], capture_output=True, text=True, env=env, check=False)


def recorded(tmp_path: Path) -> list[str]:
    """The migration names the stub's database holds."""
    return (tmp_path / "recorded").read_text().splitlines()


def said(done: subprocess.CompletedProcess[str]) -> list[str]:
    """What the upgrade said about its plan and each step, in order."""
    return [line for line in done.stdout.splitlines() if line.startswith("upgrade: ") and "0.9.0/" in line]


def first(names: tuple[str, ...], count: int) -> tuple[str, ...]:
    """The first `count` of the names."""
    return tuple(name for index, name in enumerate(names) if index < count)


def renamed(count: int) -> list[str]:
    """The lines of the steps that rename the first `count` old names."""
    pairs = zip(first(OLD, count), first(NEW, count), strict=True)
    return [f"upgrade: 0.9.0/rename-{old}: Rename the recorded migration {old} to {new}." for old, new in pairs]


def test_a_copy_on_0_7_0_renames_its_six_migrations_and_skips_the_two_it_never_had(tmp_path: Path) -> None:
    done = upgrade_to_090(tmp_path, "0.7.0", first(OLD, 6))
    assert done.returncode == 0, done.stderr
    assert recorded(tmp_path) == list(first(NEW, 6))
    assert said(done) == [
        *renamed(6),
        "upgrade: 0.9.0/rename-0007_night_updates: not needed",
        "upgrade: 0.9.0/rename-0008_agent_key: not needed",
        "upgrade: 0.9.0/no-old-migration-names: Check that no migration is recorded under an old name.",
    ]
    assert "upgrade: plan 9 steps and checks from the release's upgrade files" in done.stdout


def test_a_copy_on_0_8_0_renames_its_seven_migrations(tmp_path: Path) -> None:
    done = upgrade_to_090(tmp_path, "0.8.0", first(OLD, 7))
    assert done.returncode == 0, done.stderr
    assert recorded(tmp_path) == list(first(NEW, 7))
    assert said(done) == [
        *renamed(7),
        "upgrade: 0.9.0/rename-0008_agent_key: not needed",
        "upgrade: 0.9.0/no-old-migration-names: Check that no migration is recorded under an old name.",
    ]


def test_every_check_runs_read_only_and_every_action_is_its_step_s_statement(tmp_path: Path) -> None:
    upgrade_to_090(tmp_path, "0.8.0", first(OLD, 1))
    queries = [line.split(" db psql ")[0].split(" exec -T")[1] for line in calls(tmp_path) if " db psql " in line]
    assert sorted(set(queries)) == ["", " -e PGOPTIONS=-c default_transaction_read_only=on"]
    actions = [line.split(" -c ")[-1] for line in calls(tmp_path) if " db psql " in line and " -tAc " not in line]
    assert actions == [RENAME_SETTINGS]


def test_a_copy_below_the_floor_is_sent_to_another_version_first_and_nothing_changes(tmp_path: Path) -> None:
    done = upgrade_to_090(tmp_path, "0.4.0", first(OLD, 2))
    assert done.returncode == 1
    assert "0.9.0 needs a copy on 0.4.1 or newer; this one runs 0.4.0: upgrade to 0.4.1 first" in done.stderr
    assert [line for line in calls(tmp_path) if " stop " in line or " db psql " in line] == []
    assert (recorded(tmp_path), list((tmp_path / "copy/backups").iterdir())) == (list(first(OLD, 2)), [])


def test_a_step_whose_action_does_not_take_rolls_the_copy_back_before_the_new_image_starts(tmp_path: Path) -> None:
    done = upgrade_to_090(tmp_path, "0.8.0", first(OLD, 7), STUB_STUCK="1")
    assert done.returncode == 4
    assert "upgrade: 0.9.0/rename-0001_settings failed" in done.stderr
    assert [line for line in calls(tmp_path) if line.startswith("0.9.0|") and " up -d gantt" in line] == []
    assert "VIKHA_VERSION=0.8.0" in (tmp_path / "copy/.env").read_text()


def test_a_check_after_the_start_that_fails_rolls_the_copy_back(tmp_path: Path) -> None:
    done = upgrade_to_090(tmp_path, "0.8.0", (*first(OLD, 7), "0009_acme_extra"))
    assert done.returncode == 4
    assert "upgrade: 0.9.0/no-old-migration-names failed" in done.stderr
    assert "VIKHA_VERSION=0.8.0" in (tmp_path / "copy/.env").read_text()
