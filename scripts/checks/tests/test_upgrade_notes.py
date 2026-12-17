# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A release's notes open with an «Upgrade» section, made from the upgrade files: what to do from each older version."""

from __future__ import annotations

from pathlib import Path

import pytest
import upgrade_notes as un
from parsing import Json, Unparsed
from upgrade_data import make_release, make_step, manifest_of

# The commands an agent runs for the invented step of upgrade_data.make_step, written out.
CHECK = (
    "   - Check, it applies when this prints `t`: `docker compose exec -T -e PGOPTIONS='-c"
    " default_transaction_read_only=on' db psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -tAc"
    " \"SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')\"`"
)
DO = (
    "   - Do: `docker compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -tAc"
    " \"UPDATE schema_migrations SET version = '20270101000000_acme' WHERE version = '0001_acme'\"`"
)
VERIFY = (
    "   - Verify, this prints `t`: `docker compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on' db"
    " psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -tAc"
    " \"SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '20270101000000_acme')\"`"
)
UNDO = (
    "   - Undo: `docker compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -tAc"
    " \"UPDATE schema_migrations SET version = '0001_acme' WHERE version = '20270101000000_acme'\"`"
)
REPLACE = (
    "When the copy's `upgrade.sh` did not replace them, replace the bundle's `compose.yaml` with the release's"
    " and the updater's image (`docker compose up -d updater` once `.env` names 1.2.0)."
)


def notes(version: str, *releases: dict[str, Json]) -> list[str]:
    """The Upgrade section of the version's notes, line by line."""
    text = un.main_text(manifest_of(*releases), version)
    assert not isinstance(text, Unparsed)
    return text.splitlines()


def rows(lines: list[str]) -> list[str]:
    """The lines that say what each range of older versions does: after the heading and the introduction."""
    return lines[4 : lines.index("", 4)] if "" in lines[4:] else lines[4:]


def test_a_breaking_release_says_what_each_older_version_does() -> None:
    lines = notes("1.2.0", make_release(), make_release(version="1.5.0"))
    assert lines[:2] == ["## Upgrade", ""]
    assert "Read the copy's version in its folder first, never assume it: `grep '^VIKHA_VERSION=' .env`" in lines[2]
    assert rows(lines) == [
        "- **Older than 1.2.0**: `bash upgrade.sh 1.2.0`, which runs the steps of 1.2.0 below that apply.",
        "- **Older than 1.0.0**: upgrade to 1.0.0 first (`bash upgrade.sh 1.0.0`), then to 1.2.0.",
    ]
    assert "1.5.0" not in "\n".join(lines)


def test_each_range_of_older_versions_gets_only_the_steps_after_it() -> None:
    releases = (make_release(version="1.1.0", min_from=None), make_release(version="1.3.0", min_from="1.1.0"))
    assert rows(notes("1.4.0", *releases)) == [
        "- **1.3.0 or newer**: `bash upgrade.sh 1.4.0`; nothing by hand.",
        (
            "- **1.1.0 or newer, older than 1.3.0**: `bash upgrade.sh 1.4.0`, which runs the steps of 1.3.0 below"
            " that apply."
        ),
        "- **Older than 1.1.0**: `bash upgrade.sh 1.4.0`, which runs the steps of 1.1.0 and 1.3.0 below that apply.",
        "- **Older than 1.1.0**: upgrade to 1.1.0 first (`bash upgrade.sh 1.1.0`), then to 1.4.0.",
    ]


def test_a_required_stop_is_installed_first_by_every_copy_below_it() -> None:
    releases = (make_release(version="1.1.0", min_from=None, stop=True), make_release(version="1.3.0", min_from=None))
    assert rows(notes("1.3.0", *releases)) == [
        "- **1.1.0 or newer**: `bash upgrade.sh 1.3.0`, which runs the steps of 1.3.0 below that apply.",
        "- **Older than 1.1.0**: upgrade to 1.1.0 first (`bash upgrade.sh 1.1.0`): it is a required stop.",
    ]


def test_a_release_with_no_breaking_one_before_it_asks_nothing_by_hand() -> None:
    assert rows(notes("0.3.0", make_release())) == [
        "- **Any older version**: `bash upgrade.sh 0.3.0`; nothing by hand."
    ]


def test_each_step_is_written_out_with_its_exact_commands() -> None:
    lines = notes("1.2.0", make_release())
    assert lines[lines.index("### 1.2.0") :] == [
        "### 1.2.0",
        "",
        "Acme moved.",
        "",
        REPLACE,
        "",
        "1. Rename the recorded migration 0001_acme to 20270101000000_acme. (`rename-acme`)",
        CHECK,
        DO,
        VERIFY,
        UNDO,
        "",
        "Once the copy answers with 1.2.0:",
        "",
        "- Check the file. (`acme-named`) This exits 0: `test -f .env`",
        "",
        "To go back:",
        "",
        "1. Run the `undo` of each step that ran, the last one first.",
    ]


def test_a_shell_step_holds_when_it_exits_0_and_a_release_with_nothing_to_replace_says_nothing_of_it() -> None:
    step = make_step(runs="shell", applies_if="grep -q '^ACME=' .env", do="echo ACME=1 >> .env")
    lines = notes("1.2.0", make_release(steps=[step], replace={"files": [], "updater": False}))
    assert "   - Check, it applies when this exits 0: `grep -q '^ACME=' .env`" in lines
    assert "   - Do: `echo ACME=1 >> .env`" in lines
    assert [line for line in lines if "replace" in line] == []


def test_the_steps_are_said_to_run_by_hand_where_upgrade_sh_reads_no_plan() -> None:
    text = "\n".join(notes("1.2.0", make_release()))
    assert "An `upgrade.sh` that prints no `upgrade: plan` line does not read these steps" in text


def test_main_prints_the_section_of_a_manifest_file(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    manifest = tmp_path / "upgrade-manifest.json"
    manifest.write_text(manifest_of(make_release()))
    assert un.main(["notes", str(manifest), "1.2.0"]) == 0
    assert capsys.readouterr().out.startswith("## Upgrade\n\n")
    manifest.write_text("{}")
    assert un.main(["notes", str(manifest), "1.2.0"]) == 1
    assert capsys.readouterr().err == "upgrade_notes: the manifest: no `releases`\n"
    assert un.main(["notes", str(manifest), "latest"]) == 2
    assert un.main([]) == 2
