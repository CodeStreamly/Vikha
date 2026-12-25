# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""An agent releases by merging release-please's pull request, and that pull request only."""

from __future__ import annotations

import subprocess

import pytest
import release_merge
from releases import CLOSING, GREEN, GREEN_AGAIN, HEAD, NONE_LISTED, PLAIN, FakeGh, Read, check, pull


def test_the_release_pull_request_is_merged_squashed_at_the_commit_that_was_checked(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh([pull()])
    assert gh.release() == 0
    merge = ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", HEAD, "--body", PLAIN]
    assert gh.calls[-1] == merge
    assert "Merged release pull request #103" in capsys.readouterr().out


def test_a_release_pull_request_opened_by_the_release_app_is_merged_too() -> None:
    gh = FakeGh([pull(author={"login": "app/vikha-releases"})])
    assert gh.release() == 0
    assert gh.calls[-1][:3] == ["pr", "merge", "103"]


def test_a_release_closes_no_issue_its_commits_only_refer_to() -> None:
    listed = (
        "* night ([6d2c967](https://x.invalid/c/6d2c967)), closes [#51](https://x.invalid/i/51)\nFixes #7, resolved #8"
    )
    gh = FakeGh([pull(body=listed)], GREEN, GREEN_AGAIN)
    assert gh.release() == 0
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
    assert gh.release() == 0
    assert [call[:2] for call in gh.calls] == [["pr", "list"]]
    assert "No release is waiting" in capsys.readouterr().out


def test_two_release_pull_requests_are_not_guessed_between(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(), pull(number=104)])
    assert gh.release() == 1
    assert [call[:2] for call in gh.calls] == [["pr", "list"], *([["wait", "10"], ["pr", "list"]] * 5)]
    assert "2 release pull requests are open, close the wrong one; run the release again" in capsys.readouterr().err


@pytest.mark.parametrize("words", ["head branch was modified", "the base branch policy prohibits the merge"])
@pytest.mark.parametrize("state", ["OPEN", "CLOSED"])
def test_a_merge_call_that_failed_on_a_release_github_does_not_show_as_merged_says_why_and_cleans_nothing_up(
    state: str, words: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([pull()], refuse=words)
    gh.state = f'{{"state":"{state}"}}'
    assert (gh.release(), gh.tidied) == (1, 0)
    assert gh.steps() == ["checks", "merge", "view"]
    told = f"GitHub does not show #103 as merged; gh said: {words}; run the same command again"
    assert capsys.readouterr().err == f"release: {told}\n"


def test_no_check_ever_listed_is_given_up_without_an_edit_too(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull()], NONE_LISTED)
    assert gh.release() == 1
    assert "merge" not in gh.steps()
    assert "still waiting for a required check to be listed" in capsys.readouterr().err


def test_an_answer_that_is_not_a_list_merges_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(args, 0, "not json", "")

    assert release_merge.release(gh, lambda _: None, lambda _: 0) == 1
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
    assert gh.release() == 0
    assert gh.steps() == steps.split()


def test_a_check_the_edit_does_not_restart_stops_the_release_when_it_is_red(capsys: pytest.CaptureFixture[str]) -> None:
    red = check("fail", 3, "other")
    gh = FakeGh([pull(body=CLOSING)], [*GREEN, red], [*GREEN_AGAIN, red])
    assert gh.release() == 1
    assert gh.steps() == ["checks", "edit", "checks"]
    assert "the required check other ended red" in capsys.readouterr().err


@pytest.mark.parametrize("bucket", ["fail", "cancel"])
def test_a_check_that_ends_red_stops_the_release_and_is_named(bucket: str, capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(body=CLOSING)], GREEN, [check("pending", 2)], [check(bucket, 2)])
    assert gh.release() == 1
    assert gh.steps() == ["checks", "edit", "checks", "wait", "checks"]
    assert "not merging #103: the required check messages ended red" in capsys.readouterr().err


@pytest.mark.parametrize("bucket", ["pass", "skipping"])
def test_a_body_that_needs_no_edit_is_merged_after_one_read_of_the_checks(bucket: str) -> None:
    gh = FakeGh([pull()], [check(bucket, 1)])
    assert gh.release() == 0
    assert gh.steps() == ["checks", "merge"]


def test_a_check_still_running_is_waited_for_without_an_edit_too() -> None:
    gh = FakeGh([pull()], [check("pending", 1)], GREEN)
    assert gh.release() == 0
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
    assert gh.release() == 1
    assert "merge" not in gh.steps()
    assert [call for call in gh.calls if call[0] == "wait"] == [["wait", "10"]] * 59
    assert f"gave up after 60 reads of the checks, 10 s apart, {waiting}" in capsys.readouterr().err


def test_checks_that_cannot_be_read_before_the_edit_leave_the_pull_request_as_it_is(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh([pull(body=CLOSING)], "HTTP 502")
    assert gh.release() == 1
    assert gh.steps() == ["checks"]
    assert "could not read the checks of #103: HTTP 502" in capsys.readouterr().err


def test_a_refused_edit_says_why_and_merges_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(body=CLOSING)], refuse="HTTP 403")
    assert gh.release() == 1
    assert gh.steps() == ["checks", "edit"]
    assert "gh could not edit #103: HTTP 403" in capsys.readouterr().err
