# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A night branch stays for work its last commit does not show, and for work here that went on after the evening push."""

from __future__ import annotations

import night_push
import pytest
from gitrepo import run_git, write_file
from nights import (
    DAY,
    Evening,
    Machine,
    branch_of,
    committed,
    gone,
    landed,
    not_taken,
    only_released,
    released,
    stays,
    version_moved,
)
from worktrees import NAME

NEXT_DAY = "2026-12-25"


def given_up(machine: Machine, name: str, commit: str) -> str:
    """Mark today's night branch of that name as given up at the commit; the mark's name."""
    mark = f"refs/dropped/night/{DAY}/{name}"
    run_git(machine.root, "update-ref", mark, commit)
    return mark


def stashed(machine: Machine) -> str:
    """The main copy's files not committed, new ones too, put aside; the name of the night branch they go to."""
    run_git(machine.root, "stash", "push", "-q", "--include-untracked")
    return f"stash-{run_git(machine.root, 'rev-parse', 'stash@{0}')[:7]}"


def test_ac2_a_new_file_a_stash_keeps_beside_a_changed_one_is_one_main_has_to_take(machine: Evening) -> None:
    write_file(machine.root, "a.txt", "put aside\n")
    write_file(machine.root, "new.txt", "new\n")
    name = stashed(machine)
    machine.send()
    run_git(machine.root, "stash", "drop", "-q")
    released(machine.root, {"a.txt": "2\n"})
    assert machine.left() == stays(name, not_taken("new.txt"))


def test_ac2_an_edit_only_the_index_of_a_stash_held_is_one_main_has_to_take(machine: Evening) -> None:
    text = (machine.root / "a.txt").read_text()
    write_file(machine.root, "a.txt", "mine\n")
    run_git(machine.root, "add", "a.txt")
    write_file(machine.root, "a.txt", text)
    name = stashed(machine)
    machine.send()
    run_git(machine.root, "stash", "drop", "-q")
    assert machine.left() == stays(name, not_taken("a.txt"))


@pytest.mark.parametrize("names", [("new.txt",), ("a.txt", "new.txt")], ids=["a new file only", "a changed one too"])
def test_ac2_a_stash_whose_files_main_took_in_another_form_goes_whatever_a_release_changed(
    machine: Evening, names: tuple[str, ...]
) -> None:
    released(machine.root, {"README.md": "version 1\n"})
    for each in names:
        write_file(machine.root, each, "put aside\n")
    name = stashed(machine)
    machine.send()
    run_git(machine.root, "stash", "drop", "-q")
    released(machine.root, dict.fromkeys(names, "reworded\n"))
    version_moved(machine.root, {"README.md": "version 2\n"})
    tip = machine.on_github()[f"{DAY}/{name}"]
    assert machine.tidy()[1:] == [gone(name, tip)]


def test_ac2_a_stash_of_new_files_only_stays_after_it_is_taken_out(machine: Evening) -> None:
    write_file(machine.root, "new.txt", "new\n")
    name = stashed(machine)
    machine.send()
    run_git(machine.root, "stash", "pop", "-q")
    assert machine.left() == stays(name, not_taken("new.txt"))


def test_ac2_a_file_only_an_earlier_push_of_the_day_brought_is_one_main_has_to_take(machine: Evening) -> None:
    dropped = write_file(machine.place, "dropped.txt", "1\n")
    machine.send()
    dropped.unlink()
    later = write_file(machine.place, "n", "1\n")
    machine.send()
    later.unlink()
    released(machine.root, {"n": "2\n"})
    assert machine.left() == stays("agent-1", not_taken("dropped.txt"))


def test_ac2_a_file_sent_beside_a_commit_made_that_day_and_dropped_later_is_one_main_has_to_take(
    machine: Evening,
) -> None:
    run_git(machine.place, "checkout", "-q", "--detach")
    write_file(machine.place, "n", "1\n")
    machine.send()
    committed(machine.place, {"n": "2\n"})
    dropped = write_file(machine.place, "dropped.txt", "1\n")
    machine.send()
    dropped.unlink()
    committed(machine.place, {"n": "3\n"})
    machine.send()
    run_git(machine.place, "checkout", "-q", "--detach", "main")
    released(machine.root, {"n": "4\n"})
    assert machine.left() == stays("agent-1", not_taken("dropped.txt"))


def test_ac2_a_file_taken_back_from_what_main_made_of_it_is_one_main_has_to_take(machine: Evening) -> None:
    write_file(machine.place, "n", "1\n")
    machine.send()
    released(machine.root, {"a.txt": "two\n"})
    run_git(machine.place, "checkout", "-q", "--detach", "main")
    write_file(machine.place, "a.txt", "one\n")
    write_file(machine.place, "n", "2\n")
    machine.send()
    run_git(machine.place, "checkout", "-q", "a.txt")
    (machine.place / "n").unlink()
    released(machine.root, {"n": "3\n"})
    assert machine.left() == stays("agent-1", not_taken("a.txt"))


@pytest.mark.parametrize("taken", [("n", "m"), ("n",)], ids=["all of the work", "one file of two"])
def test_ac2_what_main_changed_itself_is_never_asked_of_a_copy_that_moved_to_it_between_two_pushes(
    machine: Evening, taken: tuple[str, ...]
) -> None:
    machine.send_new("m")
    released(machine.root, {"main-only.txt": "1\n"})
    run_git(machine.place, "checkout", "-q", "--detach", "main")
    tip = machine.send_new("n")
    for name in ("m", "n"):
        (machine.place / name).unlink()
    version_moved(machine.root, {"main-only.txt": "2\n"})
    released(machine.root, dict.fromkeys(taken, "2\n"))
    line = gone("agent-1", tip) if "m" in taken else stays("agent-1", not_taken("m"))
    assert machine.tidy()[1:] == [line]


def merged(machine: Machine, commit: str, text: str) -> str:
    """The commit merged with main, a.txt made this text by hand in the merge; the merge's hash, the copy on main."""
    run_git(machine.root, "checkout", "-q", "--detach", commit)
    run_git(machine.root, "merge", "-q", "--no-commit", "main")
    merge = committed(machine.root, {"a.txt": text})
    run_git(machine.root, "checkout", "-q", "main")
    return merge


def test_ac2_a_file_only_a_merge_made_differ_from_all_its_parents_is_one_main_has_to_take(machine: Evening) -> None:
    start = machine.night("work", {"n": "1\n"})
    released(machine.root, {"a.txt": "two\n"})
    resolved = merged(machine, start, "by hand\n")
    released(machine.root, {"m": "1\n"})
    tip = merged(machine, resolved, "two\n")
    machine.publish({"work": tip})
    version_moved(machine.root, {"a.txt": "two, released\n"})
    released(machine.root, {"n": "2\n"})
    assert machine.left() == stays("work", only_released("a.txt"))
    released(machine.root, {"a.txt": "three\n"})
    assert machine.tidy()[1:] == [gone("work", tip)]


def test_ac2_a_local_branch_that_went_on_after_the_push_still_rests_on_what_it_sent(machine: Evening) -> None:
    branch_of(machine.root, "feature", {"n": "1\n"})
    machine.send()
    run_git(machine.root, "checkout", "-q", "feature")
    committed(machine.root, {"m": "1\n"})
    run_git(machine.root, "checkout", "-q", "main")
    released(machine.root, {"n": "2\n"})
    assert machine.left() == stays("feature", "still rests here: the local branch feature")


def test_ac2_a_working_copy_that_committed_further_still_rests_on_what_it_sent(machine: Evening) -> None:
    run_git(machine.place, "checkout", "-q", "--detach")
    committed(machine.place, {"n": "1\n"})
    committed(machine.place, {"n": "2\n"})
    machine.send()
    committed(machine.place, {"m": "1\n"})
    released(machine.root, {"n": "3\n"})
    assert machine.left() == stays("agent-1", "still rests here: the working copy agent-1")


def test_ac2_a_working_copy_whose_file_was_edited_after_the_push_still_rests_on_it(machine: Evening) -> None:
    machine.send_new("n")
    write_file(machine.place, "n", "2\n")
    released(machine.root, {"n": "3\n"})
    assert machine.left() == stays("agent-1", "still rests here: the working copy agent-1")


def test_ac2_a_working_copy_whose_folder_is_away_still_rests_on_its_commit(machine: Evening) -> None:
    run_git(machine.place, "checkout", "-q", "--detach")
    committed(machine.place, {"n": "1\n"})
    machine.send()
    released(machine.root, {"n": "2\n"})
    machine.place.rename(machine.place.with_name("away"))
    why = "still rests here: the working copy agent-1, whose folder is away"
    assert machine.left() == stays("agent-1", why)


def test_ac1_a_working_copy_whose_folder_is_away_and_that_has_no_commit_holds_no_branch(machine: Evening) -> None:
    (sha,) = landed(machine, "work")
    run_git(machine.place, "checkout", "-q", "--orphan", "alone")
    machine.place.rename(machine.place.with_name("away"))
    assert machine.tidy()[1:] == [gone("work", sha)]


def test_ac1_a_working_copy_with_other_files_not_committed_lets_its_branch_go(machine: Evening) -> None:
    sha = machine.send_new("n")
    released(machine.root, {"n": "2\n"})
    (machine.place / "n").rename(machine.place / "other.txt")
    assert machine.tidy()[1:] == [gone("agent-1", sha)]


def test_ac1_a_file_being_edited_in_one_copy_holds_no_branch_of_another_piece(machine: Evening) -> None:
    (sha,) = landed(machine, "work")
    for copy in (machine.root, machine.place):
        write_file(copy, "n", "being edited\n")
    assert machine.tidy()[1:] == [gone("work", sha)]


def test_ac1_an_earlier_evening_goes_once_a_later_one_of_the_same_work_is_there(machine: Evening) -> None:
    earlier = machine.send_new("n")
    later = f"night/{NEXT_DAY}/agent-1"
    write_file(machine.place, "n", "2\n")
    assert night_push.send(machine.root, NEXT_DAY) == 0
    machine.capsys.readouterr()
    assert machine.tidy()[1:] == [
        gone("agent-1", earlier),
        f"stays   {later}: still rests here: the working copy agent-1",
    ]


def test_a_branch_whose_work_was_given_up_goes_with_its_mark_and_stays_once_brought_back(machine: Evening) -> None:
    commit = machine.night("thrown-away", {"helper.txt": "1\n"})
    mark = given_up(machine, "thrown-away", commit)
    assert machine.tidy()[1:] == [gone("thrown-away", commit)]
    assert run_git(machine.root, "for-each-ref", "--format=%(refname)", mark) == ""
    machine.publish({"thrown-away": commit})
    assert machine.left() == stays("thrown-away", not_taken("helper.txt"))


def test_a_branch_that_went_on_after_it_was_given_up_stays(machine: Evening) -> None:
    given_up(machine, "went-on", run_git(machine.root, "rev-parse", "main"))
    machine.night("went-on", {"helper.txt": "1\n"})
    assert machine.left() == stays("went-on", not_taken("helper.txt"))


def test_a_branch_given_up_while_its_working_copy_is_still_here_stays(machine: Evening) -> None:
    commit = machine.send_new("helper.txt")
    given_up(machine, NAME, commit)
    assert machine.left() == stays(NAME, f"still rests here: the working copy {NAME}")
