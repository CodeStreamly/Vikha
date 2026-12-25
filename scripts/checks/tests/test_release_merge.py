# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An agent releases by merging release-please's pull request, and that pull request only."""

from __future__ import annotations

import json
import subprocess

import pytest
import release_merge

HEAD = "1f3c9a7e5b2d4c6a8e0f1a2b3c4d5e6f7a8b9c0d"
PLAIN = "* a fix ([abc1234](https://example.invalid/c/abc1234))"
CLOSING = "* a fix, closes [#51](https://example.invalid/i/51)"


def pull(**changes: object) -> dict[str, object]:
    """One open pull request as `gh pr list --json` gives it: release-please's, this release's numbers measured onto
    it, unless a field says otherwise."""
    return {
        "number": 103,
        "headRefName": "release-please--branches--main",
        "headRefOid": HEAD,
        "author": {"login": "app/github-actions"},
        "labels": [{"name": "autorelease: pending"}],
        "body": PLAIN,
        "commits": [
            {"messageHeadline": "chore: release main"},
            {"messageHeadline": "chore: the README shows how light the release is"},
        ],
        **changes,
    }


def check(bucket: str, run: int, name: str = "messages") -> dict[str, object]:
    """One required check as `gh pr checks --json` gives it, linked to the workflow run that reported it."""
    return {"name": name, "bucket": bucket, "link": f"https://example.invalid/actions/runs/{run}/job/1"}


GREEN = [check("pass", 1)]
GREEN_AGAIN = [check("pass", 2)]
NONE_LISTED = "no required checks reported on the 'release-please--branches--main' branch"
# The newest run of the measure as `gh run list` lists it, ended green: the numbers on the pull request count.
MEASURE = "https://example.invalid/actions/runs/9"
MEASURED = [{"databaseId": 9, "headSha": HEAD, "status": "completed", "conclusion": "success", "url": MEASURE}]

type Read = list[dict[str, object]] | str
"""One read of the checks: what `gh pr checks` lists, or the words it fails with."""


def answered(args: list[str], reads: list[Read]) -> subprocess.CompletedProcess[str]:
    """gh's answer from the next scripted read, the last one repeating: its list, or the words it fails with."""
    read = reads.pop(0) if len(reads) > 1 else reads[0]
    if isinstance(read, str):
        return subprocess.CompletedProcess(args, 1, "", read)
    return subprocess.CompletedProcess(args, 0, json.dumps(read), "")


class FakeGh:
    """`gh` that lists the given pull requests and a green measure of the release, reads the checks as scripted (the
    last read repeats) and records every call, each wait between two reads among them."""

    def __init__(self, listed: list[dict[str, object]], *checks: Read, refuse: str = "") -> None:
        self.listed = listed
        self.checks = list(checks) or [GREEN]
        self.refuse = refuse
        self.calls: list[list[str]] = []

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        self.calls.append(args)
        if args[:2] == ["pr", "list"]:
            return subprocess.CompletedProcess(args, 0, json.dumps(self.listed), "")
        if args[:2] == ["run", "list"]:
            return subprocess.CompletedProcess(args, 0, json.dumps(MEASURED), "")
        if args[:2] == ["pr", "checks"]:
            return answered(args, self.checks)
        return subprocess.CompletedProcess(args, 1 if self.refuse else 0, "", self.refuse)

    def wait(self, seconds: float) -> None:
        self.calls.append(["wait", str(seconds)])

    def steps(self) -> list[str]:
        """What was done after the pull request was found and its measure read, in order: `checks`, `edit`, `wait`,
        `merge`."""
        done = [call for call in self.calls[1:] if call[:2] != ["run", "list"]]
        return [call[0] if call[0] == "wait" else call[1] for call in done]


def test_the_release_pull_request_is_merged_squashed_at_the_commit_that_was_checked(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh([pull()])
    assert release_merge.release(gh, gh.wait) == 0
    merge = ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", HEAD, "--body", PLAIN]
    assert gh.calls[-1] == merge
    assert "Merged release pull request #103" in capsys.readouterr().out


def test_a_release_pull_request_opened_by_the_release_app_is_merged_too() -> None:
    gh = FakeGh([pull(author={"login": "app/vikha-releases"})])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.calls[-1][:3] == ["pr", "merge", "103"]


def test_a_release_closes_no_issue_its_commits_only_refer_to() -> None:
    listed = (
        "* night ([6d2c967](https://x.invalid/c/6d2c967)), closes [#51](https://x.invalid/i/51)\nFixes #7, resolved #8"
    )
    gh = FakeGh([pull(body=listed)], GREEN, GREEN_AGAIN)
    assert release_merge.release(gh, gh.wait) == 0
    told = "* night ([6d2c967](https://x.invalid/c/6d2c967)), refs [#51](https://x.invalid/i/51)\nrefs #7, refs #8"
    assert ["pr", "edit", "103", "--body", told] in gh.calls
    assert gh.calls[-1][-2:] == ["--body", told]


@pytest.mark.parametrize(
    "other",
    [
        pull(headRefName="worktree-feature"),
        pull(author={"login": "someone"}),
        pull(labels=[]),
        pull(labels=[{"name": "autorelease: tagged"}]),
        pull(headRefOid=""),
        pull(number="103"),
    ],
)
def test_any_other_pull_request_is_never_merged(other: dict[str, object], capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([other])
    assert release_merge.release(gh, gh.wait) == 0
    assert [call[:2] for call in gh.calls] == [["pr", "list"]]
    assert "No release is waiting" in capsys.readouterr().out


def test_two_release_pull_requests_are_not_guessed_between(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(), pull(number=104)])
    assert release_merge.release(gh, gh.wait) == 1
    assert [call[:2] for call in gh.calls] == [["pr", "list"]]
    assert "2 release pull requests are open" in capsys.readouterr().err


@pytest.mark.parametrize("words", ["head branch was modified", "the base branch policy prohibits the merge"])
def test_a_refused_merge_says_why(words: str, capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull()], refuse=words)
    assert release_merge.release(gh, gh.wait) == 1
    assert gh.steps() == ["checks", "merge"]
    assert f"gh refused to merge #103: {words}" in capsys.readouterr().err


def test_no_check_ever_listed_is_given_up_without_an_edit_too(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull()], NONE_LISTED)
    assert release_merge.release(gh, gh.wait) == 1
    assert "merge" not in gh.steps()
    assert "still waiting for a required check to be listed" in capsys.readouterr().err


def test_an_answer_that_is_not_a_list_merges_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(args, 0, "not json", "")

    assert release_merge.release(gh, lambda _: None) == 1
    assert "could not read the open pull requests" in capsys.readouterr().err


OTHER, OTHER_RUNNING = check("pass", 3, "other"), check("pending", 3, "other")
RED_BEFORE = [check("fail", 1)]
AT_ONCE = "checks edit checks merge"
AFTER_ONE_WAIT = "checks edit checks wait checks merge"
AFTER_TWO_WAITS = "checks edit checks wait checks wait checks merge"
# A pull request whose text is edited: what is read of its checks, read by read, and what is done until it is merged.
MERGED_AFTER_THE_EDIT: dict[str, tuple[list[Read], str]] = {
    "the check the edit restarted is waited for until it is green": (
        [GREEN, [check("pending", 2)], GREEN_AGAIN],
        AFTER_ONE_WAIT,
    ),
    "a green check from before the edit is not trusted": (
        [GREEN, GREEN, [*GREEN, check("pending", 2)], GREEN_AGAIN],
        AFTER_TWO_WAITS,
    ),
    "a check the edit does not restart only has to be green": (
        [[*GREEN, OTHER], [*GREEN_AGAIN, OTHER]],
        AT_ONCE,
    ),
    "a check the edit does not restart is waited for while it runs": (
        [[*GREEN, OTHER_RUNNING], [*GREEN_AGAIN, OTHER_RUNNING], [*GREEN_AGAIN, OTHER]],
        AFTER_ONE_WAIT,
    ),
    "a red check from before the edit does not stop the release": (
        [RED_BEFORE, RED_BEFORE, GREEN_AGAIN],
        AFTER_ONE_WAIT,
    ),
    "a check skipped after the edit counts as green": (
        [GREEN, [check("skipping", 2)]],
        AT_ONCE,
    ),
    "no required check reported before the edit means none is old": (
        [NONE_LISTED, NONE_LISTED, [check("pending", 1)], GREEN],
        AFTER_TWO_WAITS,
    ),
    "an empty list of checks before the edit means none is old": (
        [[], [], [check("pending", 1)], GREEN],
        AFTER_TWO_WAITS,
    ),
    "the restarted check is waited for when only another is listed after the edit": (
        [NONE_LISTED, [OTHER], [OTHER, *GREEN]],
        AFTER_ONE_WAIT,
    ),
    "a green check is trusted at once when none was listed before the edit": (
        [NONE_LISTED, GREEN, [check("pending", 2)]],
        AT_ONCE,
    ),
}


@pytest.mark.parametrize(("reads", "steps"), MERGED_AFTER_THE_EDIT.values(), ids=list(MERGED_AFTER_THE_EDIT))
def test_an_edited_release_is_merged_once_the_checks_the_edit_left_are_green(reads: list[Read], steps: str) -> None:
    gh = FakeGh([pull(body=CLOSING)], *reads)
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.steps() == steps.split()


def test_a_check_the_edit_does_not_restart_stops_the_release_when_it_is_red(capsys: pytest.CaptureFixture[str]) -> None:
    red = check("fail", 3, "other")
    gh = FakeGh([pull(body=CLOSING)], [*GREEN, red], [*GREEN_AGAIN, red])
    assert release_merge.release(gh, gh.wait) == 1
    assert gh.steps() == ["checks", "edit", "checks"]
    assert "the required check other ended red" in capsys.readouterr().err


@pytest.mark.parametrize("bucket", ["fail", "cancel"])
def test_a_check_that_ends_red_stops_the_release_and_is_named(bucket: str, capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(body=CLOSING)], GREEN, [check("pending", 2)], [check(bucket, 2)])
    assert release_merge.release(gh, gh.wait) == 1
    assert gh.steps() == ["checks", "edit", "checks", "wait", "checks"]
    assert "not merging #103: the required check messages ended red" in capsys.readouterr().err


@pytest.mark.parametrize("bucket", ["pass", "skipping"])
def test_a_body_that_needs_no_edit_is_merged_after_one_read_of_the_checks(bucket: str) -> None:
    gh = FakeGh([pull()], [check(bucket, 1)])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.steps() == ["checks", "merge"]


def test_a_check_still_running_is_waited_for_without_an_edit_too() -> None:
    gh = FakeGh([pull()], [check("pending", 1)], GREEN)
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.steps() == ["checks", "wait", "checks", "merge"]


@pytest.mark.parametrize(
    ("read", "waiting"),
    [
        ([check("pending", 2)], "still waiting for messages"),
        (GREEN, "still waiting for messages"),
        ("HTTP 502", "still waiting for an answer about the checks (HTTP 502)"),
        (NONE_LISTED, "still waiting for messages"),
    ],
)
def test_a_check_that_never_ends_is_given_up_after_sixty_reads(
    read: Read, waiting: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([pull(body=CLOSING)], GREEN, read)
    assert release_merge.release(gh, gh.wait) == 1
    assert "merge" not in gh.steps()
    assert [call for call in gh.calls if call[0] == "wait"] == [["wait", "10"]] * 59
    assert f"gave up after 60 reads of the checks, 10 s apart, {waiting}" in capsys.readouterr().err


def test_checks_that_cannot_be_read_before_the_edit_leave_the_pull_request_as_it_is(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh([pull(body=CLOSING)], "HTTP 502")
    assert release_merge.release(gh, gh.wait) == 1
    assert gh.steps() == ["checks"]
    assert "could not read the checks of #103: HTTP 502" in capsys.readouterr().err


def test_a_refused_edit_says_why_and_merges_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(body=CLOSING)], refuse="HTTP 403")
    assert release_merge.release(gh, gh.wait) == 1
    assert gh.steps() == ["checks", "edit"]
    assert "gh could not edit #103: HTTP 403" in capsys.readouterr().err
