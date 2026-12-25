# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A night branch goes once no pull request and nothing on this machine rests on it and main took all it changed.

Every branch here is on a bare repository beside the main copy, and every push passes git's own pre-push hook."""

from __future__ import annotations

import shlex
from collections.abc import Mapping
from pathlib import Path

import night_push
import pytest
from gitrepo import run_git, write_file
from night_scan import NIGHT
from nights import (
    DAY,
    ONE_STAYS,
    Files,
    Machine,
    branch_of,
    committed,
    gone,
    landed,
    machine_in,
    not_taken,
    released,
    stays,
    tidied,
)

NONE_LEFT = ["Night branches: none on GitHub, nothing to remove."]


@pytest.fixture(name="machine")
def machine_with_an_origin(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Machine:
    return machine_in(tmp_path, monkeypatch)


def kept(machine: Machine, name: str) -> str:
    """The commit the machine keeps for a removed branch of today."""
    return run_git(machine.root, "rev-parse", f"refs/keep/night/{DAY}/{name}")


def test_ac1_branches_whose_files_main_took_are_removed_and_named_with_their_commits(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    same, other = machine.nights({"same": {"notes.txt": "one\n"}, "other-form": {"a.txt": "two\n"}})
    held = run_git(machine.root, "rev-parse", "origin/main")
    machine.publish({"held": held})
    released(machine.root, {"notes.txt": "one\n", "a.txt": "three\n"})
    assert tidied(machine, capsys) == (
        0,
        ["Night branches: 3 removed, 0 stay.", gone("held", held), gone("other-form", other), gone("same", same)],
    )
    assert machine.on_github() == {}
    assert [kept(machine, name) for name in ("held", "other-form", "same")] == [held, other, same]


# What main took before the branch's commit, what the branch changed since main's first commit, what main took after
# it, and the files main never changed since the branch left it.
RULES: dict[str, tuple[list[Files], Files, list[Files], list[str]]] = {
    "main has the file as the branch does": ([], {"n": "x"}, [{"n": "x"}], []),
    "main changed the file in another form": ([], {"n": "x"}, [{"n": "y"}], []),
    "main changed it before the branch's last commit": ([{"n": "y"}], {"n": "x"}, [], []),
    "main added and removed it again": ([], {"n": "x"}, [{"n": "y"}, {"n": None}], []),
    "main never changed one of the files": ([], {"n": "x", "m": "x"}, [{"n": "x"}], ["m"]),
    "the branch deleted a file main still has": ([], {"a.txt": None}, [{"n": "y"}], ["a.txt"]),
    "both deleted it": ([], {"a.txt": None}, [{"a.txt": None}], []),
    "a renamed file main renamed too": ([], {"a.txt": None, "b": "one\n"}, [{"a.txt": None, "b": "one\n"}], []),
    "a renamed file main has under both names": ([], {"a.txt": None, "b": "one\n"}, [{"b": "one\n"}], ["a.txt"]),
    "a renamed file main did not rename": ([], {"a.txt": None, "b": "one\n"}, [], ["a.txt", "b"]),
    "a name with a space, a quote and a letter beyond ASCII": ([], {'a "b" \u00e9': "x"}, [], ['a "b" \u00e9']),
}


def in_folders(changes: Mapping[str, list[Files]], turn: int) -> Files:
    """What each rule's list changes at this turn, each rule's files in the folder of its name."""
    turns = {folder: files[turn] for folder, files in changes.items() if turn < len(files)}
    return {f"{folder}/{name}": text for folder, files in turns.items() for name, text in files.items()}


def test_ac2_a_branch_stays_while_main_never_changed_one_of_its_files(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    rules = {night_push.safe(title, ""): rule for title, rule in sorted(RULES.items())}
    released(machine.root, {f"{name}/a.txt": "one\n" for name in rules})
    first = run_git(machine.root, "rev-parse", "origin/main")
    released(machine.root, in_folders({name: rule[0] for name, rule in rules.items()}, 0))
    shas = machine.nights({name: in_folders({name: [rule[1]]}, 0) for name, rule in rules.items()}, first)
    commits = dict(zip(rules, shas, strict=True))
    for turn in range(2):
        released(machine.root, in_folders({name: rule[2] for name, rule in rules.items()}, turn))
    missing = {name: ", ".join(f"{name}/{file}" for file in rule[3]) for name, rule in rules.items()}
    lines = [
        stays(name, not_taken(files)) if files else gone(name, commits[name]) for name, files in sorted(missing.items())
    ]
    assert tidied(machine, capsys)[1] == ["Night branches: 6 removed, 5 stay.", *lines]
    assert machine.on_github() == {f"{DAY}/{name}": commits[name] for name, files in missing.items() if files}


def test_ac2_a_change_main_took_before_the_branch_left_it_does_not_count(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    released(machine.root, {"a.txt": "two\n"})
    machine.night("work", {"a.txt": "three\n"})
    assert tidied(machine, capsys) == (0, [ONE_STAYS, stays("work", not_taken("a.txt"))])


def test_ac2_a_file_made_executable_is_a_change_main_has_to_take(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    (machine.root / "a.txt").chmod(0o755)
    machine.night("work", {})
    assert tidied(machine, capsys)[1] == [ONE_STAYS, stays("work", not_taken("a.txt"))]


def test_ac2_the_first_files_are_named_and_the_rest_counted(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    machine.night("work", {f"{number}.txt": "x\n" for number in range(1, 9)})
    why = not_taken("1.txt, 2.txt, 3.txt, 4.txt, 5.txt and 3 more")
    assert tidied(machine, capsys)[1] == [ONE_STAYS, stays("work", why)]


def test_ac2_a_branch_with_no_history_in_common_with_main_stays(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    lone = run_git(machine.root, "commit-tree", "origin/main^{tree}", "-m", "alone")
    machine.publish({"lone": lone})
    assert tidied(machine, capsys)[1] == [ONE_STAYS, stays("lone", "it has no history in common with main")]


def test_ac2_what_the_evening_push_sent_stays_until_nothing_here_rests_on_it(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    root, place = machine.root, machine.place
    write_file(root, "a.txt", "put aside\n")
    run_git(root, "stash", "push", "-q")
    stash = run_git(root, "rev-parse", "stash@{0}")[:7]
    branch_of(root, "Half_Done", {"half.txt": "half\n"})
    clean = root / ".claude/worktrees/agent-2"
    run_git(root, "worktree", "add", "-q", "--detach", str(clean), "main")
    committed(clean, {"done.txt": "done\n"})
    write_file(place, "notes.txt", "one\n")
    assert night_push.send(root, DAY) == 0
    released(root, dict.fromkeys(("a.txt", "half.txt", "done.txt", "notes.txt"), "2\n"))
    capsys.readouterr()
    assert tidied(machine, capsys)[1] == [
        "Night branches: 0 removed, 4 stay.",
        stays("agent-1", "still rests here: the working copy agent-1"),
        stays("agent-2", "still rests here: the working copy agent-2"),
        stays("half-done", "still rests here: the local branch Half_Done"),
        stays(f"stash-{stash}", f"still rests here: the stash {stash}"),
    ]
    (place / "notes.txt").unlink()
    run_git(clean, "checkout", "-q", "--detach", "main")
    run_git(root, "branch", "-D", "Half_Done")
    run_git(root, "stash", "drop", "-q")
    assert tidied(machine, capsys)[1][0] == "Night branches: 4 removed, 0 stay."
    assert machine.on_github() == {}


def test_ac2_a_working_copy_that_cannot_be_read_keeps_every_branch(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    landed(machine, "work")
    write_file(machine.place, ".git", "gitdir: /nowhere\n")
    why = "the working copy agent-1, whose files could not be read (its .git file is not the one git made)"
    assert tidied(machine, capsys)[1] == [ONE_STAYS, stays("work", f"still rests here: {why}")]


def test_ac3_the_printed_command_brings_a_removed_branch_back_at_its_commit(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    (sha,) = landed(machine, "work")
    line = tidied(machine, capsys)[1][1]
    assert machine.on_github() == {}
    program, *words = shlex.split(line.split("to bring it back: ")[1])
    run_git(machine.root, *words)
    assert (program, machine.on_github()) == ("git", {f"{DAY}/work": sha})


def test_ac3_a_second_run_finds_nothing_to_remove(machine: Machine, capsys: pytest.CaptureFixture[str]) -> None:
    landed(machine, "work")
    assert tidied(machine, capsys)[1][0] == "Night branches: 1 removed, 0 stay."
    assert tidied(machine, capsys) == (0, NONE_LEFT)


def test_ac3_a_branch_somebody_deleted_on_github_since_the_last_fetch_is_not_called_removed_by_this_run(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    (sha,) = landed(machine, "work")
    run_git(machine.root, "fetch", "-q", "origin")
    held = run_git(machine.root, "rev-parse", f"refs/remotes/origin/night/{DAY}/work")
    run_git(machine.origin, "update-ref", "-d", f"refs/heads/night/{DAY}/work")
    assert (held, tidied(machine, capsys)) == (sha, (0, NONE_LEFT))


def test_ac3_a_branch_removed_twice_under_one_name_keeps_both_commits(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    (first,) = landed(machine, "work")
    tidied(machine, capsys)
    second = machine.night("work", {"n": "y"})
    released(machine.root, {"n": "z"})
    tidied(machine, capsys)
    assert [kept(machine, "work"), kept(machine, f"work-{first[:7]}")] == [second, first]


NO_NIGHT_BRANCHES = (
    "night/x",
    "nightly/2026-12-24/a",
    "night/2026-12-24/A_b",
    "night/2026-12-24/a/b",
    "night/2026-12-24/a'b",
    'night/2026-12-24/"a"',
    "night/26-12-24/a",
    "my/night/2026-12-24/a",
    "release-please--branches--main",
    "contributor-fix",
)


def test_ac4_a_branch_that_is_no_night_branch_is_never_removed(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    for name in NO_NIGHT_BRANCHES:
        run_git(machine.origin, "branch", name, "main")
    assert tidied(machine, capsys) == (0, NONE_LEFT)
    listed = run_git(machine.origin, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads").splitlines()
    assert listed == sorted(["main", *NO_NIGHT_BRANCHES])


def test_ac4_a_name_with_a_space_which_git_refuses_is_no_night_branch_either() -> None:
    assert NIGHT.fullmatch("refs/heads/night/2026-12-24/a b") is None
