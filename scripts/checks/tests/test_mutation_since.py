# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Where the long check begins: at a commit named by hand, else at the one its last green run came to, and what a run of
a part leaves of the results a whole one kept."""

from __future__ import annotations

from pathlib import Path

import mutation_changed as guard
import pytest
from gitrepo import run_git, write_file
from mutation_kept import begins
from stryker_stand_in import CONFIG, Made, Stryker, make_package, standing
from test_mutation_pieces import MONEY, OWN, RIGHTS, make_change

RECORD = ".git/mutation-green"
MAIN = "refs/remotes/origin/main"
SECOND = "export const a = 1;\nexport const b = a + 1;\n"
CAUGHT = (Made(MONEY, 2, OWN, OWN), Made(RIGHTS, 1, OWN, OWN))


def mutated(stryker: Stryker) -> list[str]:
    """What each run of Stryker was given to mutate."""
    return [call["--mutate"] for call in stryker.calls]


def make_pushed(tmp_path: Path) -> tuple[Path, str]:
    """A package with a second line of src/money.ts committed and pushed, and the commit before it."""
    package = make_package(tmp_path)
    before = run_git(package, "rev-parse", "HEAD")
    write_file(package, MONEY, SECOND)
    run_git(package, "commit", "-q", "-a", "-m", "a second line")
    run_git(package, "update-ref", MAIN, "HEAD")
    return package, before


@pytest.mark.parametrize("main", ["HEAD", "HEAD~1"])
def test_ac1_given_a_commit_it_takes_the_lines_changed_since_whether_they_are_pushed_or_not(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, main: str
) -> None:
    package, before = make_pushed(tmp_path)
    run_git(package, "update-ref", MAIN, main)
    stryker = standing(monkeypatch, package)
    assert (guard.main(["--since", before, CONFIG]), mutated(stryker)) == (0, ["src/money.ts:2-2"])


def test_a_commit_this_copy_does_not_know_is_refused_when_it_is_named_by_hand(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    stryker = standing(monkeypatch, make_pushed(tmp_path)[0])
    with pytest.raises(SystemExit) as ended:
        guard.main(["--since", "1a2b3c4", CONFIG])
    said = "--since 1a2b3c4: this copy knows no such commit" in capsys.readouterr().err
    assert (ended.value.code, said, stryker.calls) == (2, True, [])


def test_ac2_with_no_commit_named_it_begins_at_the_kept_one_and_says_so(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    package, before = make_pushed(tmp_path)
    write_file(package, RECORD, f"{before} {CONFIG}\n")
    stryker = standing(monkeypatch, package)
    assert (guard.main([CONFIG]), mutated(stryker)) == (0, ["src/money.ts:2-2"])
    assert f"{CONFIG}: the lines changed since {before[:12]} (the kept commit)\n" in capsys.readouterr().out


def test_a_config_of_a_package_in_a_folder_is_kept_by_its_path_from_the_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package, _ = make_pushed(tmp_path)
    write_file(package, f"page/{CONFIG}", (package / CONFIG).read_text())
    write_file(package, f"page/{MONEY}", "x\n")
    run_git(package, "add", "--all")
    run_git(package, "commit", "-q", "-m", "a page")
    run_git(package, "update-ref", MAIN, "HEAD")
    before = run_git(package, "rev-parse", "HEAD~1")
    write_file(package, RECORD, f"{before} page/{CONFIG}\n")
    stryker = standing(monkeypatch, package / "page")
    assert (guard.main([CONFIG]), mutated(stryker)) == (0, ["src/money.ts:1-1"])


@pytest.mark.parametrize(
    "case",
    [
        ("", "no commit is kept yet"),
        (f"{'1' * 40} {CONFIG}\n", "the kept commit 111111111111 is not in this copy's history"),
        ("left out", "is not in this copy's history"),
        ("anything else\n", "is no commit and config"),
    ],
)
def test_with_no_kept_commit_to_go_on_from_it_says_why_and_begins_where_the_copy_left_main(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, case: tuple[str, str]
) -> None:
    kept, why = case
    package, _ = make_pushed(tmp_path)
    left_out = run_git(package, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "on no branch")
    write_file(package, RECORD, kept.replace("left out", f"{left_out} {CONFIG}\n"))
    write_file(package, MONEY, f"{SECOND}c\n")
    stryker = standing(monkeypatch, package)
    assert (guard.main([CONFIG]), mutated(stryker)) == (0, ["src/money.ts:3-3"])
    base, said = begins(package, CONFIG)
    assert (base, why in said) == ("origin/main", True)


@pytest.mark.parametrize("order", [([], ["--strict"]), (["--strict"], [])])
def test_a_run_of_the_strict_files_and_a_whole_one_keep_each_other_s_results(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, order: tuple[list[str], list[str]]
) -> None:
    """Also when the strict file changed between them, and so was tried once more."""
    package = make_change(tmp_path)
    write_file(package, MONEY, SECOND)
    stryker = standing(monkeypatch, package, *CAUGHT)
    first, second = order
    ended = [guard.main([*first, CONFIG])]
    write_file(package, RIGHTS, "x\nz\n")
    ended += [guard.main([*options, CONFIG]) for options in (second, [])]
    given = [entry for entries in mutated(stryker) for entry in entries.split(",")]
    assert (ended, sorted(given)) == ([0, 0, 0], ["src/money.ts:2-2", "src/rights.ts", "src/rights.ts"])


def test_a_whole_run_leaves_nothing_in_the_book_of_a_file_the_change_no_longer_touches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    standing(monkeypatch, package, *CAUGHT)
    guard.main([CONFIG])
    (package / RIGHTS).unlink()
    write_file(package, MONEY, SECOND)
    guard.main([CONFIG])
    assert RIGHTS not in (package / "reports/mutation/pieces-stryker.config.json").read_text()


def test_a_run_from_a_commit_named_by_hand_leaves_the_results_of_the_lines_before_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    write_file(package, MONEY, SECOND)
    write_file(package, RIGHTS, "x\n")
    stryker = standing(monkeypatch, package, *CAUGHT)
    first = guard.main([CONFIG])
    run_git(package, "add", MONEY)
    run_git(package, "commit", "-q", "-m", "a second line")
    write_file(package, RIGHTS, "x\nz\n")
    stryker.calls.clear()
    ended = [first, guard.main(["--since", "HEAD", CONFIG]), guard.main([CONFIG])]
    assert (ended, mutated(stryker)) == ([0, 0, 0], [RIGHTS])


def test_a_new_file_looked_at_before_its_commit_is_not_looked_at_again_after_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, *CAUGHT)
    first = guard.main([CONFIG])
    stryker.calls.clear()
    run_git(package, "add", "--all")
    run_git(package, "commit", "-q", "-m", "the change")
    assert (first, guard.main([CONFIG]), stryker.calls) == (0, 0, [])


def test_each_changed_line_is_counted_once_in_what_the_pieces_took(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = make_change(tmp_path)
    stryker = standing(monkeypatch, package, Made(MONEY, 2, OWN), Made(RIGHTS, 1, OWN, OWN))
    assert guard.main([CONFIG]) == 1
    took = (package / "reports/mutation/took-stryker.config.txt").read_text().splitlines()
    assert [row.split()[0] for row in took] == ["6", "0"]
    assert len(stryker.calls) == 2
