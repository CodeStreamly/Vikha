# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every breaking release's upgrade file reads into steps an agent can follow, and a wrong one says what is wrong."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import upgrade_check as uc
import upgrade_files as uf
from parsing import Json, Unparsed
from repo import ROOT
from upgrade_data import make_release, make_step, manifest_of, write_files

UPGRADES = ROOT / "deploy/upgrades"
OLD_NAMES = [
    "0001_settings",
    "0002_payments",
    "0003_payment_without_date",
    "0004_monthly_fee_by_contract",
    "0005_costs",
    "0006_referrals_are_not_receivables",
    "0007_night_updates",
    "0008_agent_key",
]


def test_the_repository_s_upgrade_files_have_no_problem() -> None:
    assert uc.problems(UPGRADES) == []


def test_the_0_9_0_file_renames_each_old_migration_name_in_its_own_step() -> None:
    upgrade = uf.read_upgrade((UPGRADES / "0.9.0.json").read_text())
    assert not isinstance(upgrade, Unparsed)
    assert (upgrade.version, upgrade.min_from, upgrade.stop, upgrade.updater) == ("0.9.0", "0.4.1", False, True)
    assert [step.id for step in upgrade.steps] == [f"rename-{name}" for name in OLD_NAMES]
    first = upgrade.steps[0]
    assert (first.runs, first.applies_if, first.do) == (
        "sql",
        "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_settings')",
        "UPDATE schema_migrations SET version = '20261208143533_settings' WHERE version = '0001_settings'",
    )
    assert [check.id for check in upgrade.post_checks] == ["no-old-migration-names"]


def test_a_valid_file_reads_every_field() -> None:
    upgrade = uf.read_upgrade(json.dumps(make_release(min_from=None, stop=True)))
    assert upgrade == uf.Upgrade(
        version="1.2.0",
        breaking=True,
        min_from=None,
        stop=True,
        summary="Acme moved.",
        steps=(
            uf.Step(
                id="rename-acme",
                runs="sql",
                what="Rename the recorded migration 0001_acme to 20270101000000_acme.",
                applies_if="SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
                do="UPDATE schema_migrations SET version = '20270101000000_acme' WHERE version = '0001_acme'",
                verify="SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '20270101000000_acme')",
                undo="UPDATE schema_migrations SET version = '0001_acme' WHERE version = '20270101000000_acme'",
            ),
        ),
        files=("compose.yaml",),
        updater=True,
        post_checks=(uf.Check(id="acme-named", runs="shell", what="Check the file.", check="test -f .env"),),
        rollback=("Run the `undo` of each step that ran, the last one first.",),
    )


def test_the_answers_a_release_changes_on_purpose_are_read() -> None:
    upgrade = uf.read_upgrade(json.dumps(make_release(answers=["/api/plan plan.payments.label"])))
    assert isinstance(upgrade, uf.Upgrade)
    assert upgrade.answers == ("/api/plan plan.payments.label",)


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"version": 12}, "`version` is not a text"),
        ({"breaking": "yes"}, "`breaking` is not true or false"),
        ({"min_from": 1}, "`min_from` is neither a version nor null"),
        ({"steps": {}}, "`steps` is not a list"),
        ({"steps": ["x"]}, "a step is not an object"),
        ({"steps": [{"id": "x", "runs": "python"}]}, "`runs` is `python`, not sql or shell"),
        ({"post_checks": [1]}, "a post check is not an object"),
        ({"replace": []}, "`replace` is not an object"),
        ({"rollback": [""]}, "a line of `rollback` is not a text"),
        ({"summary": ""}, "`summary` is not a text"),
        ({"answers": "/api/plan"}, "`answers` is not a list"),
    ],
)
def test_a_wrong_field_is_named(changes: dict[str, Json], expected: str) -> None:
    assert uf.read_upgrade(json.dumps(make_release(**changes))) == Unparsed(expected)


def test_a_missing_field_and_text_that_is_no_json_are_named() -> None:
    document = make_release()
    del document["post_checks"]
    assert uf.read_upgrade(json.dumps(document)) == Unparsed("no `post_checks`")
    assert uf.read_upgrade("[]") == Unparsed("the file is not an object")
    assert uf.read_upgrade("{") == Unparsed("not JSON: Expecting property name enclosed in double quotes at 1")


@pytest.mark.parametrize(
    ("document", "expected"),
    [
        (make_release(breaking=False), "1.2.0.json: `breaking` is false; only a breaking release has a file"),
        (make_release(version="1.2"), "1.2.json: `version` 1.2 is not a release's version"),
        (make_release(min_from="1.2.0"), "1.2.0.json: `min_from` 1.2.0 is not older than 1.2.0"),
        (make_release(min_from="1.x"), "1.2.0.json: `min_from` 1.x is not a release's version"),
        (make_release(steps=[]), "1.2.0.json: it has no step; a breaking release says what to do"),
        (make_release(steps=[make_step(), make_step()]), "1.2.0.json: two steps are named rename-acme"),
        (make_release(summary=None), "1.2.0.json: `summary` is not a text"),
    ],
)
def test_a_wrong_file_is_named_with_its_problem(tmp_path: Path, document: dict[str, Json], expected: str) -> None:
    assert uc.problems(write_files(tmp_path, document)) == [expected]


def test_a_release_any_older_copy_may_take_at_once_has_no_floor_to_check(tmp_path: Path) -> None:
    assert uc.problems(write_files(tmp_path, make_release(min_from=None))) == []


def test_a_file_is_named_after_its_version(tmp_path: Path) -> None:
    (tmp_path / "1.3.0.json").write_text(json.dumps(make_release()))
    assert uc.problems(tmp_path) == ["1.3.0.json: its `version` is 1.2.0; name the file 1.2.0.json"]


@pytest.mark.parametrize("unsafe", ['echo "x"', "echo $HOME", "echo `id`", "echo a\necho b"])
def test_a_command_that_cannot_be_quoted_as_it_is_written_is_refused(tmp_path: Path, unsafe: str) -> None:
    check: Json = {"id": "named", "runs": "shell", "what": "Check.", "check": unsafe}
    document = make_release(steps=[make_step(do=unsafe)], post_checks=[check])
    assert uc.problems(write_files(tmp_path, document)) == [
        "1.2.0.json: step rename-acme: `do` holds a double quote, a dollar sign, a backquote or a new line",
        "1.2.0.json: post check named: `check` holds a double quote, a dollar sign, a backquote or a new line",
    ]


def test_the_releases_of_a_manifest_are_read_in_version_order() -> None:
    read = uf.read_manifest(manifest_of(make_release(version="1.10.0"), make_release()))
    assert not isinstance(read, Unparsed)
    assert [upgrade.version for upgrade in read] == ["1.2.0", "1.10.0"]
    assert uf.read_manifest(manifest_of(make_release(version=3))) == Unparsed("`version` is not a text")
    assert uf.read_manifest("{}") == Unparsed("no `releases`")
    assert uf.read_manifest("[") == Unparsed("not JSON: Expecting value at 1")


def test_main_reports_the_problems_of_a_folder(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert uc.main([str(write_files(tmp_path, make_release()))]) == 0
    (tmp_path / "1.2.0.json").write_text("{}")
    assert uc.main([str(tmp_path)]) == 1
    assert capsys.readouterr().err == "1.2.0.json: no `version`\n"
    assert uc.main([]) == 0  # the repository's own deploy/upgrades
    assert uc.main([str(tmp_path), str(tmp_path)]) == 2
