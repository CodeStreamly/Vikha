# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The clean-up of the night branches believes only what GitHub shows, and removes nothing when git or GitHub fails."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import night_push
import night_tidy
import pytest
from gitrepo import run_git, write_file
from night_taken import Branch
from nights import DAY, ONE_STAYS, Machine, gone, landed, machine_in, no_pulls, stays, tidied
from tasks_board import Runner

PULLS = ["pr", "list", "--state", "open", "--limit", "1000", "--json", "number,headRefName"]
SILENT = "ssh: no route to the host\n\nfatal: Could not read from remote repository.\n"
UNREAD = "ssh: no route to the host fatal: Could not read from remote repository."  # the same on the report's one line


@pytest.fixture(name="machine")
def machine_with_an_origin(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Machine:
    return machine_in(tmp_path, monkeypatch)


def silent_from(monkeypatch: pytest.MonkeyPatch, reads: int) -> None:
    """GitHub answers this many questions about its branches, then no more; fetches and pushes still reach it."""
    called, asked = night_push.called, [0]

    def answered(root: Path, *args: str) -> tuple[bool, str]:
        asked[0] += args[0] == "ls-remote"
        return (False, SILENT) if args[0] == "ls-remote" and asked[0] > reads else called(root, *args)

    monkeypatch.setattr(night_tidy, "called", answered)


def listing(code: int, out: str, err: str = "") -> Runner:
    """`gh` that gives this answer to the one call it may get: the open pull requests, every one of them."""

    def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
        assert args == PULLS
        return subprocess.CompletedProcess(args, code, out, err)

    return gh


def test_a_branch_an_open_pull_request_is_made_from_stays_and_the_others_go(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    _, free = landed(machine, "asked", "free")
    pulls = [{"number": 7, "headRefName": "asked"}, {"number": 12, "headRefName": f"night/{DAY}/asked"}]
    assert tidied(machine, capsys, listing(0, json.dumps(pulls))) == (
        0,
        [
            "Night branches: 1 removed, 1 stays.",
            stays("asked", "the pull request #12 made from it is open"),
            gone("free", free),
        ],
    )


# What gh answers when it is asked for the open pull requests; why they are not known then.
UNKNOWN = {
    "gh fails": (listing(1, "", "HTTP 502:\n bad gateway\n"), "HTTP 502: bad gateway"),
    "gh fails after a list": (listing(1, "[]", "HTTP 502\n"), "HTTP 502"),
    "gh gives no JSON": (listing(0, ""), "gh gave no list"),
    "one has no branch": (listing(0, '[{"number": 1}]'), "gh listed one without its number or branch"),
    "one is no pull request": (listing(0, "[1]"), "gh listed one without its number or branch"),
    "as many as were asked for": (
        listing(0, f"[{', '.join(['{"number": 1, "headRefName": "x"}'] * 1000)}]"),
        "gh listed 1000 of them, the most it was asked for, so there may be more",
    ),
}


def test_nothing_is_removed_when_the_open_pull_requests_are_not_known(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    (sha,) = landed(machine, "work")
    said = {}
    for name, (gh, _) in UNKNOWN.items():
        code = night_tidy.tidy(machine.root, gh)
        said[name] = (code, *capsys.readouterr())
    told = "night branches: the open pull requests are not known, nothing was removed: "
    assert said == {name: (1, "", f"{told}{why}\n") for name, (_, why) in UNKNOWN.items()}
    assert machine.on_github() == {f"{DAY}/work": sha}


def test_a_branch_that_moved_on_github_after_it_was_judged_stays(
    machine: Machine, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    away, _, same = landed(machine, "away", "moved", "same")
    keep = night_tidy.keep

    def meanwhile(root: Path, branch: Branch) -> None:
        keep(root, branch)
        run_git(machine.origin, "update-ref", f"refs/heads/night/{DAY}/moved", same)
        run_git(machine.origin, "update-ref", "-d", f"refs/heads/night/{DAY}/away")

    monkeypatch.setattr(night_tidy, "keep", meanwhile)
    assert tidied(machine, capsys) == (
        0,
        [
            "Night branches: 2 removed, 1 stays.",
            gone("away", away),
            stays("moved", "it moved on GitHub meanwhile"),
            gone("same", same),
        ],
    )
    assert machine.on_github() == {f"{DAY}/moved": same}


def test_a_branch_that_moves_between_the_last_look_and_the_delete_stays_and_the_others_go(
    machine: Machine, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    first, _, last = landed(machine, "a", "b", "c")
    called = night_push.called

    def meanwhile(root: Path, *args: str) -> tuple[bool, str]:
        if args[0] == "push":
            run_git(machine.origin, "update-ref", f"refs/heads/night/{DAY}/b", last)
        return called(root, *args)

    monkeypatch.setattr(night_tidy, "called", meanwhile)
    lines = [gone("a", first), stays("b", "it moved on GitHub meanwhile"), gone("c", last)]
    assert tidied(machine, capsys) == (0, ["Night branches: 2 removed, 1 stays.", *lines])
    assert machine.on_github() == {f"{DAY}/b": last}


def test_a_delete_github_refuses_is_reported_with_git_s_words_and_the_others_still_go(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    _, free = landed(machine, "a", "a-b")
    hook = '#!/bin/sh\n[ "${1##*/}" != a ] || { echo it is protected >&2; exit 1; }\n'
    write_file(machine.origin, "hooks/update", hook).chmod(0o755)
    declined = f"remote: error: hook declined to update refs/heads/night/{DAY}/a"
    refused = f"remote: it is protected {declined} ! [remote rejected] night/{DAY}/a (hook declined)"
    assert tidied(machine, capsys) == (
        1,
        [
            "Night branches: 1 removed, 1 stays.",
            stays("a", f"still on GitHub after its delete: {refused}"),
            gone("a-b", free),
        ],
    )


def test_all_git_said_is_told_when_none_of_it_names_the_branch_nor_comes_from_github(
    machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    landed(machine, "work")
    hook = "#!/bin/sh\nprintf 'the checks cannot  run:\\n\\nno python here\\n' >&2\nexit 1\n"
    write_file(machine.root, ".git/hooks/pre-push", hook).chmod(0o755)
    said = f"the checks cannot run: no python here error: failed to push some refs to '{machine.origin}'"
    assert tidied(machine, capsys) == (1, [ONE_STAYS, stays("work", f"still on GitHub after its delete: {said}")])


@pytest.mark.parametrize(
    "words",
    [("", "git said nothing"), ("to https://dana:invented@host.invalid/a", "to https://***@host.invalid/a")],
    ids=["nothing said", "an address with a password"],
)
def test_a_branch_github_still_shows_after_a_delete_it_took_counts_as_not_removed(
    words: tuple[str, str], machine: Machine, capsys: pytest.CaptureFixture[str]
) -> None:
    said, told = words
    (sha,) = landed(machine, "work")
    hook = f"#!/bin/sh\ngit update-ref refs/heads/night/{DAY}/work {sha}\n"
    write_file(machine.origin, "hooks/post-receive", hook).chmod(0o755)
    write_file(machine.root, ".git/hooks/pre-push", f"#!/bin/sh\necho '{said}'\n").chmod(0o755)
    why = f"still on GitHub after its delete: {told}"
    assert tidied(machine, capsys) == (1, [ONE_STAYS, stays("work", why)])


def test_no_delete_is_asked_for_when_github_falls_silent_before_it_nor_called_done_when_after_it(
    machine: Machine, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    (sha,) = landed(machine, "work")
    silent_from(monkeypatch, 0)
    assert tidied(machine, capsys) == (1, [ONE_STAYS, stays("work", f"not asked to go: {UNREAD}")])
    assert machine.on_github() == {f"{DAY}/work": sha}
    silent_from(monkeypatch, 1)
    why = f"asked to go at {sha}, not confirmed: {UNREAD}"
    assert tidied(machine, capsys) == (1, [ONE_STAYS, stays("work", why)])
    assert machine.on_github() == {}


# What git is told before the clean-up, so that a call of it fails; what the clean-up says then.
FAILING = {
    "the fetch": (
        ["remote", "set-url", "origin", "/nowhere"],
        "night branches: GitHub did not answer, nothing was removed: ",
        "fatal: '/nowhere' does not appear to be a git repository",
    ),
    "the files main changed": (
        ["config", "log.diffMerges", "nonsense"],
        "night branches: git failed, nothing was removed: Command ",
        " exit status 128. fatal: ",
    ),
    "the commit kept here": (
        ["update-ref", f"refs/keep/night/{DAY}", "HEAD"],
        "night branches: git failed, nothing was removed: Command ",
        f"cannot lock ref 'refs/keep/night/{DAY}/work'",
    ),
}


@pytest.mark.parametrize("failing", FAILING.values(), ids=list(FAILING))
def test_nothing_is_removed_when_git_fails_before_the_delete_and_git_s_words_are_told(
    machine: Machine, capsys: pytest.CaptureFixture[str], failing: tuple[list[str], str, str]
) -> None:
    told, said, words = failing
    (sha,) = landed(machine, "work")
    run_git(machine.root, *told)
    assert night_tidy.tidy(machine.root, no_pulls) == 1
    out = capsys.readouterr()
    assert (out.out, out.err[: len(said)]) == ("", said)
    assert words in out.err
    assert out.err.count("\n") == 1
    assert machine.on_github() == {f"{DAY}/work": sha}
