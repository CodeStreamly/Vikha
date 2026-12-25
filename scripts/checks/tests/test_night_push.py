# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The night push sends each piece of unfinished work to a branch of its own, and keeps back what may not be public.

Every push here goes to a bare repository beside the main copy, through git's own pre-push hook (`push_gate.py`)."""

from __future__ import annotations

from pathlib import Path

import commit_gate
import night_push
import pytest
from gitrepo import run_git, write_file
from nights import DAY, OUTSIDE, TOKEN, Machine, branch_of, committed, machine_in, old_history

UNLISTED = "The private word list was not checked: VIKHA_PRIVATE_WORDS names no file."


@pytest.fixture(name="machine")
def machine_with_an_origin(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Machine:
    return machine_in(tmp_path, monkeypatch)


def sent(machine: Machine, capsys: pytest.CaptureFixture[str]) -> tuple[int, list[str]]:
    """The night push's exit code and the lines it printed."""
    code = night_push.send(machine.root, DAY)
    return code, capsys.readouterr().out.splitlines()


def first_push(machine: Machine, capsys: pytest.CaptureFixture[str]) -> dict[str, str]:
    """What GitHub holds after the day's first push, of one note not committed in the agent's worktree."""
    write_file(machine.place, "notes.txt", "one\n")
    sent(machine, capsys)
    return machine.on_github()


def state_of(copy: Path) -> tuple[str, str, str]:
    """What must be the same after the night push: the copy's changes, its index and its commit."""
    return run_git(copy, "status", "--porcelain"), run_git(copy, "ls-files", "-s"), run_git(copy, "rev-parse", "HEAD")


def test_ac1_files_not_committed_a_stash_and_a_local_branch_each_arrive_with_no_green_run_and_nothing_moved(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    write_file(machine.root, "stashed.txt", "put aside\n")
    run_git(machine.root, "stash", "push", "-q", "-u")
    stash = run_git(machine.root, "rev-parse", "stash@{0}")
    branch = branch_of(machine.root, "feature/Half_Done", {"half.txt": "half\n"})
    write_file(machine.root, "a.txt", "staged\n")
    run_git(machine.root, "add", "a.txt")
    write_file(machine.root, "a.txt", "staged, then changed\n")
    write_file(machine.place, "fresh.txt", "of the agent\n")
    before = state_of(machine.root), state_of(machine.place)
    assert sent(machine, capsys)[0] == 0
    assert (state_of(machine.root), state_of(machine.place)) == before
    assert commit_gate.shared_trees(machine.root)[1] == []
    assert sorted(machine.on_github()) == [
        f"{DAY}/{name}" for name in ("agent-1", "feature-half-done", "main-copy", f"stash-{stash[:7]}")
    ]
    assert machine.on_github()[f"{DAY}/feature-half-done"] == branch
    assert machine.on_github()[f"{DAY}/stash-{stash[:7]}"] == stash
    assert machine.file("main-copy", "a.txt") == "staged, then changed"
    assert machine.file("agent-1", "fresh.txt") == "of the agent"


def test_ac1_commits_of_a_clean_copy_arrive_as_they_are_and_are_not_sent_again_as_its_branch(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    head = committed(machine.place, {"done.txt": "done\n"})
    assert sent(machine, capsys)[0] == 0
    assert machine.on_github() == {f"{DAY}/agent-1": head}


def test_ac2_work_already_on_github_is_not_sent_again_and_the_day_s_branch_is_added_to(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    first = first_push(machine, capsys)
    assert sent(machine, capsys)[1][:2] == [
        f"Night push {DAY}: 0 sent, 1 already on GitHub, 0 kept on this machine only.",
        f"there  agent-1: night/{DAY}/agent-1",
    ]
    assert machine.on_github() == first
    write_file(machine.place, "notes.txt", "two\n")
    assert sent(machine, capsys)[0] == 0
    assert machine.file("agent-1", "notes.txt") == "two"
    tip = machine.on_github()[f"{DAY}/agent-1"]
    parents = run_git(machine.origin, "rev-parse", f"{tip}^@").split()
    assert parents == [first[f"{DAY}/agent-1"]]


def test_ac2_work_committed_after_the_first_push_of_the_day_is_added_to_the_same_branch(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    first = first_push(machine, capsys)[f"{DAY}/agent-1"]
    head = committed(machine.place, {"notes.txt": "two\n"}, "finished")
    assert sent(machine, capsys)[0] == 0
    tip = machine.on_github()[f"{DAY}/agent-1"]
    assert run_git(machine.origin, "rev-parse", f"{tip}^@").split() == [first, head]
    assert machine.file("agent-1", "notes.txt") == "two"
    assert sent(machine, capsys)[1][0] == f"Night push {DAY}: 0 sent, 0 already on GitHub, 0 kept on this machine only."


def test_ac4_what_may_not_be_public_stays_with_its_reason_and_the_clean_rest_is_sent(
    machine: Machine, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    listed = write_file(machine.origin.parent, "words.txt", "Zephyrcorp\n")
    monkeypatch.setenv("VIKHA_PRIVATE_WORDS", str(listed))
    pieces = {
        "address": ({"a.md": f"{OUTSIDE}\n"}, "a.md: an e-mail address the public main does not hold (1x)"),
        "env": ({".env": "x\n"}, ".env: a secret file (1x)"),
        "secret": ({"s.md": f"{TOKEN}\n"}, "s.md: GitHub token (1x)"),
        "word": ({"w.md": "for Zephyrcorp\n"}, "w.md: a word of the private list (1x)"),
    }
    kept = [f"kept   {name}: {branch_of(machine.root, name, files)[:9]} {why}" for name, (files, why) in pieces.items()]
    run_git(machine.root, "branch", "past", old_history(machine.root, 2))
    why = "commits not built on what GitHub holds: 1 (history from before the repository went public)"
    write_file(machine.place, "notes.txt", f"{TOKEN[:9]} is no token\n")
    code, lines = sent(machine, capsys)
    assert code == 1
    assert lines == [
        f"Night push {DAY}: 1 sent, 0 already on GitHub, 5 kept on this machine only.",
        f"sent   night/{DAY}/agent-1",
        *(kept[:2]),
        f"kept   past: {why}",
        *(kept[2:]),
        "The private word list was checked.",
    ]
    assert list(machine.on_github()) == [f"{DAY}/agent-1"]


def test_the_branch_of_a_copy_that_is_kept_is_no_second_piece(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    committed(machine.place, {"done.txt": "done\n"})
    write_file(machine.place, ".env", "x\n")
    code, lines = sent(machine, capsys)
    assert (code, lines[0]) == (
        1,
        f"Night push {DAY}: 0 sent, 0 already on GitHub, 1 kept on this machine only.",
    )


def test_a_piece_with_many_findings_names_the_first_and_counts_the_rest(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    sha = branch_of(machine.root, "wip", {f"{number}.txt": TOKEN for number in range(1, 9)})[:9]
    shown = "; ".join(f"{sha} {number}.txt: GitHub token (1x)" for number in range(1, 6))
    assert sent(machine, capsys)[1][1] == f"kept   wip: {shown}; and 3 more"


def test_ac5_a_push_the_origin_refuses_is_named_with_all_git_said_and_the_other_pieces_still_go(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    hook = '#!/bin/sh\ncase "$1" in */agent-1) echo quota exceeded >&2; exit 1;; esac\n'
    write_file(machine.origin, "hooks/update", hook).chmod(0o755)
    write_file(machine.place, "notes.txt", "one\n")
    branch_of(machine.root, "wip", {"half.txt": "half\n"})
    code, lines = sent(machine, capsys)
    counted, kept, *rest = lines
    assert (code, counted, rest) == (
        1,
        f"Night push {DAY}: 1 sent, 0 already on GitHub, 1 kept on this machine only.",
        [f"sent   night/{DAY}/wip", UNLISTED],
    )
    assert kept.startswith("kept   agent-1: remote: quota exceeded ")
    assert f"-> night/{DAY}/agent-1 (hook declined) error: failed to push some refs to '{machine.origin}'" in kept
    assert "! [remote rejected] " in kept


def test_ac5_a_branch_github_does_not_show_after_its_push_counts_as_not_sent(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    hook = f"#!/bin/sh\ngit update-ref -d refs/heads/night/{DAY}/agent-1\n"
    write_file(machine.origin, "hooks/post-receive", hook).chmod(0o755)
    write_file(machine.place, "notes.txt", "one\n")
    code, lines = sent(machine, capsys)
    assert (code, lines[1]) == (1, "kept   agent-1: GitHub does not show it after the push")


def test_ac5_a_piece_whose_push_went_through_is_not_called_missing_when_github_is_not_read_after_it(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    hook = "#!/bin/sh\nmv HEAD HEAD-away\n"
    write_file(machine.origin, "hooks/post-receive", hook).chmod(0o755)
    write_file(machine.place, "notes.txt", "one\n")
    code, lines = sent(machine, capsys)
    said = f"fatal: '{machine.origin}' does not appear to be a git repository"
    assert (code, lines[0]) == (1, f"Night push {DAY}: 0 sent, 0 already on GitHub, 1 kept on this machine only.")
    assert lines[1].startswith(f"kept   agent-1: pushed, but GitHub could not be read after it: {said} ")


def test_ac5_nothing_is_done_when_github_does_not_answer(machine: Machine, capsys: pytest.CaptureFixture[str]) -> None:
    write_file(machine.place, "notes.txt", "one\n")
    run_git(machine.root, "remote", "set-url", "origin", str(machine.origin / "nowhere"))
    assert night_push.send(machine.root, DAY) == 2
    out = capsys.readouterr()
    said = f"fatal: '{machine.origin / 'nowhere'}' does not appear to be a git repository"
    assert (out.out, out.err.count("\n")) == ("", 1)
    assert out.err.startswith(f"night push: GitHub did not answer, nothing was sent: {said} ")
    assert machine.on_github() == {}


def test_a_name_is_made_safe_and_two_pieces_never_share_one(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    dashed = branch_of(machine.root, "a-b", {"1.txt": "1\n"})
    nested = branch_of(machine.root, "a/b", {"2.txt": "2\n"})
    nameless = branch_of(machine.root, "_", {"3.txt": "3\n"})
    assert sent(machine, capsys)[0] == 0
    assert machine.on_github() == {
        f"{DAY}/a-b": dashed,
        f"{DAY}/a-b-{nested[:7]}": nested,
        f"{DAY}/{nameless[:7]}": nameless,
    }


def test_a_copy_whose_folder_is_gone_is_skipped_and_its_branch_goes_by_its_own_name(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    head = committed(machine.place, {"done.txt": "done\n"})
    machine.place.rename(machine.place.with_name("moved"))
    assert sent(machine, capsys)[0] == 0
    assert machine.on_github() == {f"{DAY}/worktree-agent-1": head}
