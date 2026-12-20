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


def pull(**changes: object) -> dict[str, object]:
    """One open pull request as `gh pr list --json` gives it: release-please's, unless a field says otherwise."""
    return {
        "number": 103,
        "headRefName": "release-please--branches--main",
        "headRefOid": HEAD,
        "author": {"login": "app/github-actions"},
        "labels": [{"name": "autorelease: pending"}],
        "body": PLAIN,
        **changes,
    }


class FakeGh:
    """`gh` that lists the given pull requests and records every other call."""

    def __init__(self, listed: list[dict[str, object]], *, refuse: str = "") -> None:
        self.listed = listed
        self.refuse = refuse
        self.calls: list[list[str]] = []

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        self.calls.append(args)
        if args[:2] == ["pr", "list"]:
            return subprocess.CompletedProcess(args, 0, json.dumps(self.listed), "")
        return subprocess.CompletedProcess(args, 1 if self.refuse else 0, "", self.refuse)


def test_the_release_pull_request_is_merged_squashed_at_the_commit_that_was_checked(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh([pull()])
    assert release_merge.release(gh) == 0
    merge = ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", HEAD, "--body", PLAIN]
    assert gh.calls[-1] == merge
    assert "Merged release pull request #103" in capsys.readouterr().out


def test_a_release_pull_request_opened_by_the_release_app_is_merged_too() -> None:
    gh = FakeGh([pull(author={"login": "app/vikha-releases"})])
    assert release_merge.release(gh) == 0
    assert gh.calls[-1][:3] == ["pr", "merge", "103"]


def test_a_release_closes_no_issue_its_commits_only_refer_to() -> None:
    listed = (
        "* night ([6d2c967](https://x.invalid/c/6d2c967)), closes [#51](https://x.invalid/i/51)\nFixes #7, resolved #8"
    )
    gh = FakeGh([pull(body=listed)])
    assert release_merge.release(gh) == 0
    told = "* night ([6d2c967](https://x.invalid/c/6d2c967)), refs [#51](https://x.invalid/i/51)\nrefs #7, refs #8"
    assert gh.calls[1] == ["pr", "edit", "103", "--body", told]
    assert gh.calls[2][-2:] == ["--body", told]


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
    assert release_merge.release(gh) == 0
    assert [call[:2] for call in gh.calls] == [["pr", "list"]]
    assert "No release is waiting" in capsys.readouterr().out


def test_two_release_pull_requests_are_not_guessed_between(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull(), pull(number=104)])
    assert release_merge.release(gh) == 1
    assert [call[:2] for call in gh.calls] == [["pr", "list"]]
    assert "2 release pull requests are open" in capsys.readouterr().err


def test_a_refused_merge_says_why(capsys: pytest.CaptureFixture[str]) -> None:
    gh = FakeGh([pull()], refuse="head branch was modified")
    assert release_merge.release(gh) == 1
    assert "head branch was modified" in capsys.readouterr().err


def test_an_answer_that_is_not_a_list_merges_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(args, 0, "not json", "")

    assert release_merge.release(gh) == 1
    assert "could not read the open pull requests" in capsys.readouterr().err
