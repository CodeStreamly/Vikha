# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every file about sign-in, rights and money is broken whole, and its tests catch as much of it as its floor says."""

from __future__ import annotations

from pathlib import Path

import mutation_changed as guard
import pytest
import strict_mutation
from gitrepo import run_git, write_file
from mutation_pieces import Pace
from stryker_run import FileResult, Mutant
from stryker_stand_in import make_location, make_package
from test_mutation_changed import reporting

DOOR = "/** Who may enter.\n *\n * @security anyone - an address is compared whole. */\nexport const a = 1;\n"
# Every file of the package below that is held strictly.
STRICT = ["src/domain/rights.ts", "src/interface/door.ts", "src/main.ts"]


def make_strict(tmp_path: Path, runner: str = "vitest") -> Path:
    """A package on main that also holds a tagged file, one a pattern names, its test, and a file of the domain."""
    package = make_package(tmp_path, runner)
    write_file(package, "src/interface/door.ts", DOOR)
    write_file(package, "src/domain/rights.ts", "export const b = 2;\n")
    write_file(package, "src/main.ts", DOOR)
    write_file(package, "test/door.test.ts", "// asks the door\n")
    run_git(package, "add", "--all")
    run_git(package, "commit", "-q", "-m", "door")
    run_git(package, "push", "-q", "origin", "HEAD:refs/heads/kept")
    run_git(package, "update-ref", "refs/remotes/origin/main", "HEAD")
    return package


def make_found(*statuses: str) -> FileResult:
    """What a report says of a file: a mutant with each of these statuses, one a line."""
    mutants: list[Mutant] = [
        {
            "status": status,
            "mutatorName": "Boolean",
            "replacement": "true",
            "location": make_location(line, 3),
        }
        for line, status in enumerate(statuses, 1)
    ]
    return {"mutants": mutants}


def ran(package: Path, monkeypatch: pytest.MonkeyPatch, files: dict[str, FileResult]) -> tuple[list[str], list[str]]:
    """What the check finds when Stryker reports these files, and the files and lines Stryker was given."""
    calls = reporting(package, monkeypatch, {"files": files})
    found = guard.check(Path("stryker.config.json"), Pace(), guard.Asked(whole=True)) or []
    return found, [place for args in calls for place in args[2].split(",")]


@pytest.mark.parametrize(
    "run",
    [([], 0, "src/domain/rights.ts:2-2"), (["--whole"], 1, "src/domain/rights.ts,src/interface/door.ts,src/main.ts")],
)
def test_strict_files_are_broken_whole_only_when_the_run_asks_for_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, run: tuple[list[str], int, str]
) -> None:
    asked, code, given = run
    package = make_strict(tmp_path)
    write_file(package, "src/domain/rights.ts", "export const b = 2;\nexport const c = 3;\n")
    calls = reporting(package, monkeypatch, {"files": {"src/domain/rights.ts": make_found("Survived", "Killed")}})
    assert (guard.main([*asked, "stryker.config.json"]), [args[2] for args in calls]) == (code, [given])


@pytest.mark.parametrize(
    "change",
    [
        ("src/money.ts", "export const a = 1;\nexport const b = a + 1;\n", [*STRICT, "src/money.ts:2-2"]),
        ("src/interface/door.ts", DOOR + "export const c = 3;\n", STRICT),
    ],
)
def test_a_change_anywhere_breaks_every_strict_file_once_and_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, change: tuple[str, str, list[str]]
) -> None:
    file, text, given = change
    package = make_strict(tmp_path)
    write_file(package, file, text)
    assert ran(package, monkeypatch, {}) == ([], given)


def test_a_test_changed_or_removed_is_reason_enough(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_strict(tmp_path)
    (package / "test/door.test.ts").unlink()
    assert ran(package, monkeypatch, {})[1] == STRICT


def test_a_new_file_with_the_tag_is_strict_at_once(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_strict(tmp_path)
    write_file(package, "src/interface/gate.ts", DOOR)
    assert "src/interface/gate.ts" in ran(package, monkeypatch, {})[1]


def test_a_file_the_config_leaves_out_is_not_strict(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_strict(tmp_path)
    config = (package / "stryker.config.json").read_text()
    write_file(package, "stryker.config.json", config.replace('"src/**/*.ts"', '"src/**/*.ts", "!src/main.ts"'))
    write_file(package, "test/more.test.ts", "// one more\n")
    assert ran(package, monkeypatch, {})[1] == ["src/domain/rights.ts", "src/interface/door.ts"]


def test_with_a_command_runner_only_the_strict_files_that_changed_are_broken_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_strict(tmp_path, runner="command")
    write_file(package, "src/interface/door.ts", DOOR + "export const c = 3;\n")
    write_file(package, "test/door.test.ts", "// asks nothing\n")
    assert ran(package, monkeypatch, {})[1] == ["src/interface/door.ts"]


@pytest.mark.parametrize("runner", ["command", "vitest"])
def test_a_whole_run_waits_for_a_mutant_as_long_as_a_run_by_pieces_so_that_a_busy_machine_catches_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, runner: str
) -> None:
    package = make_strict(tmp_path, runner)
    write_file(package, "src/interface/door.ts", DOOR + "export const c = 3;\n")
    calls = reporting(package, monkeypatch, {"files": {}})
    guard.main(["--whole", "stryker.config.json"])
    guard.main(["stryker.config.json"])
    assert ["--timeoutMS 60000" in " ".join(args) for args in calls] == [True, True]


@pytest.mark.parametrize(
    "run",
    [
        (["--strict"], ["src/interface/door.ts:5-5"]),
        ([], ["src/interface/door.ts:5-5", "src/money.ts:2-2"]),
        (["--whole", "--strict"], STRICT),
    ],
)
def test_the_lines_of_the_strict_files_can_be_taken_without_the_ordinary_ones(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, run: tuple[list[str], list[str]]
) -> None:
    asked, given = run
    package = make_strict(tmp_path)
    write_file(package, "src/interface/door.ts", DOOR + "export const c = 3;\n")
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    calls = reporting(package, monkeypatch, {"files": {}})
    guard.main([*asked, "stryker.config.json"])
    assert calls[0][2].split(",") == given


def test_a_change_of_ordinary_files_alone_has_nothing_strict_to_try(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_strict(tmp_path)
    write_file(package, "src/money.ts", "export const a = 1;\nexport const b = a + 1;\n")
    calls = reporting(package, monkeypatch, {"files": {}})
    assert (guard.main(["--strict", "stryker.config.json"]), calls) == (0, [])


def test_nothing_changed_runs_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_strict(tmp_path)
    assert ran(package, monkeypatch, {}) == ([], [])


@pytest.mark.parametrize(
    ("caught", "said"),
    [
        (("src/interface/door.ts", 95, 5), None),
        (("src/interface/door.ts", 94, 6), "src/interface/door.ts: 94 of 100 breaks caught, its floor is 95 %"),
        (("src/domain/rights.ts", 100, 0), None),
        (("src/domain/rights.ts", 99, 1), "src/domain/rights.ts: 99 of 100 breaks caught, its floor is 100 %"),
        (("src/interface/door.ts", 0, 0), None),
    ],
)
def test_each_file_is_held_to_its_own_floor(caught: tuple[str, int, int], said: str | None) -> None:
    assert strict_mutation.under_floor(*caught) == said


def test_the_whole_shared_package_is_held_as_a_domain(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    write_file(tmp_path, "packages/domain/src/roles.ts", DOOR)
    monkeypatch.chdir(tmp_path / "packages/domain")
    assert strict_mutation.under_floor("src/roles.ts", 99, 1) == (
        "src/roles.ts: 99 of 100 breaks caught, its floor is 100 %"
    )


def test_a_file_that_is_not_strict_is_judged_by_its_changed_lines_alone(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_strict(tmp_path)
    write_file(package, "test/more.test.ts", "// one more\n")
    assert ran(package, monkeypatch, {"src/money.ts": make_found("Killed", "Survived")})[0] == []


def test_a_file_under_its_floor_names_each_place_no_test_noticed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_strict(tmp_path)
    write_file(package, "test/more.test.ts", "// one more\n")
    assert ran(package, monkeypatch, {"src/domain/rights.ts": make_found("Timeout", "NoCoverage")})[0] == [
        "src/domain/rights.ts: 1 of 2 breaks caught, its floor is 100 %",
        "src/domain/rights.ts:2:3 Boolean NoCoverage, replaced by true",
    ]


def test_a_place_missed_on_a_changed_line_is_named_once(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    package = make_strict(tmp_path)
    write_file(package, "src/domain/rights.ts", "export const b = 2;\nexport const c = 3;\n")
    assert ran(package, monkeypatch, {"src/domain/rights.ts": make_found("Killed", "Survived")})[0] == [
        "src/domain/rights.ts:2:3 Boolean Survived, replaced by true",
        "src/domain/rights.ts: 1 of 2 breaks caught, its floor is 100 %",
    ]


def test_the_floors_are_the_owner_s() -> None:
    kept = strict_mutation.LIST.validate_json(strict_mutation.KEPT.read_text())
    assert (kept["domain"], kept["file"]) == (100, 95)
