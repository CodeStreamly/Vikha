# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""main has taken a file of a night branch when it has it as the branch does, or when a commit of its own that is no
release's changed the file since the commit that brought it left main."""

from __future__ import annotations

import pytest
from gitrepo import run_git, write_file
from nights import Evening, Files, committed, gone, not_taken, only_released, released, stays, version_moved


def test_ac2_a_release_s_own_commit_takes_nobody_s_work_and_an_ordinary_one_does(machine: Evening) -> None:
    released(machine.root, {"README.md": "version 1\n", "CHANGELOG.md": "1\n"})
    lines, log = machine.nights(
        {"lines": {"README.md": "version 1\nmore\n"}, "log": {"CHANGELOG.md": "mine\n", "n": "1\n"}}
    )
    version_moved(machine.root, {"README.md": "version 2\n", "CHANGELOG.md": "2\n1\n"})
    log_too = only_released("CHANGELOG.md").removeprefix("main has not taken ")
    assert machine.tidy() == [
        "Night branches: 0 removed, 2 stay.",
        stays("lines", only_released("README.md")),
        stays("log", f"{not_taken('n')}; {log_too}"),
    ]
    released(machine.root, {"README.md": "version 2\nmore, reworded\n", "CHANGELOG.md": "3\n", "n": "2\n"})
    assert machine.tidy()[1:] == [gone("lines", lines), gone("log", log)]


# What main made of `m`, sent in the day's first push, before the copy moved to that main; what a release's own commit
# made of it after the second push.
LANDED: dict[str, tuple[Files, Files]] = {
    "as it was sent": ({"m": "1\n"}, {}),
    "in a later form": ({"m": "2\n"}, {}),
    "in a later form a release changed since": ({"m": "2\n"}, {"m": "3\n"}),
    "and was deleted again": ({"m": None}, {}),
}


@pytest.mark.parametrize(("before", "after"), LANDED.values(), ids=list(LANDED))
def test_ac2_a_file_of_the_first_push_counts_from_where_that_push_left_main(
    machine: Evening, before: Files, after: Files
) -> None:
    machine.send_new("m")
    released(machine.root, {"m": "on main\n"})
    released(machine.root, before)
    (machine.place / "m").unlink()
    run_git(machine.place, "checkout", "-q", "--detach", "main")
    tip = machine.send_new("n")
    (machine.place / "n").unlink()
    version_moved(machine.root, after)
    released(machine.root, {"n": "2\n"})
    assert machine.tidy()[1:] == [gone("agent-1", tip)]


@pytest.mark.parametrize("before", [{}, {"a.txt": "mine\n"}], ids=["main lacks it", "main took it as it was sent"])
def test_ac2_an_edit_a_later_push_has_back_in_main_s_form_is_one_main_has_to_take(
    machine: Evening, before: Files
) -> None:
    write_file(machine.place, "a.txt", "mine\n")
    machine.send()
    released(machine.root, before)
    run_git(machine.place, "checkout", "-q", "a.txt")
    run_git(machine.place, "checkout", "-q", "--detach", "main")
    tip = machine.send_new("n")
    (machine.place / "n").unlink()
    released(machine.root, {"n": "2\n"})
    line = gone("agent-1", tip) if before else stays("agent-1", not_taken("a.txt"))
    assert machine.tidy()[1:] == [line]


def test_ac2_an_edit_the_branch_reverted_itself_is_one_main_has_to_take(machine: Evening) -> None:
    text = (machine.root / "a.txt").read_text()
    run_git(machine.root, "checkout", "-q", "--detach", machine.night("work", {"a.txt": "mine\n"}))
    tip = committed(machine.root, {"a.txt": text})
    run_git(machine.root, "checkout", "-q", "main")
    machine.publish({"work": tip})
    assert machine.left() == stays("work", not_taken("a.txt"))


def test_ac2_a_file_the_branch_deleted_is_taken_when_only_a_release_deleted_it_on_main(machine: Evening) -> None:
    tip = machine.night("work", {"a.txt": None})
    version_moved(machine.root, {"a.txt": None})
    assert machine.tidy()[1:] == [gone("work", tip)]


def test_ac2_a_merge_that_took_main_s_side_of_a_file_whole_leaves_nothing_of_it_to_take(machine: Evening) -> None:
    mine = machine.night("work", {"a.txt": "mine\n"})
    released(machine.root, {"a.txt": "two\n"})
    run_git(machine.root, "checkout", "-q", "--detach", mine)
    run_git(machine.root, "merge", "-q", "-X", "theirs", "-m", "main's side", "main")
    tip = committed(machine.root, {"n": "1\n"})
    run_git(machine.root, "checkout", "-q", "main")
    machine.publish({"work": tip})
    assert machine.left() == stays("work", not_taken("n"))
    released(machine.root, {"n": "1\n"})
    assert machine.tidy()[1:] == [gone("work", tip)]


def test_ac2_a_file_main_added_and_deleted_since_is_taken_unless_a_release_deleted_it(machine: Evening) -> None:
    ordinary, _ = machine.nights({"ordinary": {"n": "1\n"}, "released": {"m": "1\n"}})
    released(machine.root, {"n": "1\n"})
    released(machine.root, {"n": None})
    version_moved(machine.root, {"m": "2\n"})
    version_moved(machine.root, {"m": None})
    assert machine.tidy()[1:] == [gone("ordinary", ordinary), stays("released", only_released("m"))]


def test_ac2_a_file_main_has_as_the_branch_made_it_is_taken_whoever_changed_it(machine: Evening) -> None:
    tip = machine.night("same", {"README.md": "version 2\n"})
    version_moved(machine.root, {"README.md": "version 2\n"})
    assert machine.tidy()[1:] == [gone("same", tip)]


def test_ac2_a_file_main_moved_to_another_name_since_is_taken(machine: Evening) -> None:
    tip = machine.night("moved", {"a.txt": "mine\n"})
    released(machine.root, {"a.txt": None, "b.txt": (machine.root / "a.txt").read_text()})
    assert machine.tidy()[1:] == [gone("moved", tip)]


def test_ac2_what_main_did_to_a_name_before_a_stash_of_a_new_file_was_made_does_not_count(machine: Evening) -> None:
    released(machine.root, {"new.txt": "of old\n"})
    released(machine.root, {"new.txt": None})
    write_file(machine.root, "new.txt", "new\n")
    run_git(machine.root, "stash", "push", "-q", "--include-untracked")
    name = f"stash-{run_git(machine.root, 'rev-parse', 'stash@{0}')[:7]}"
    machine.send()
    run_git(machine.root, "stash", "drop", "-q")
    assert machine.left() == stays(name, not_taken("new.txt"))
