# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The release command measures how light the release is by itself, and merges only numbers that reached the branch."""

from __future__ import annotations

import subprocess

import pytest
import release_measure
import release_merge
from repo import ROOT
from test_release_merge import HEAD, PLAIN, FakeGh, answered, pull

BRANCH = "release-please--branches--main"
MEASURED = "2b4d6f8a0c1e3a5b7d9f1a3c5e7b9d0f2a4c6e8b"  # the head once the measure has committed its numbers
REMADE = "9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d"  # the head once release-please has made the branch again
START = ["workflow", "run", "footprint.yml", "--ref", BRANCH]
RUNS = ["run", "list", "--workflow", "footprint.yml", "--branch", BRANCH, "--event", "workflow_dispatch"]
RUNS += ["--limit", "1", "--json", "databaseId,headSha,status,conclusion,url"]
STARTED = f"Started the measure of the release on {BRANCH}; it takes about ten minutes.\n"
MERGED = "Merged release pull request #103; the release workflow now tags, publishes and builds it.\n"

type Runs = list[dict[str, object]] | str
"""One read of the measure's runs: what `gh run list` lists, or the words it fails with."""


def link(number: int) -> str:
    return f"https://example.invalid/actions/runs/{number}"


def run(number: int, conclusion: str = "success", **changes: object) -> dict[str, object]:
    """One run of the measure as `gh run list --json` gives it: on the release's head, ended unless it says otherwise."""
    status = "completed" if conclusion else "in_progress"
    ended = {"databaseId": number, "headSha": HEAD, "status": status, "conclusion": conclusion, "url": link(number)}
    return {**ended, **changes}


def unmeasured(head: str = HEAD) -> dict[str, object]:
    """The release's pull request as release-please makes it: its own commit only, no numbers on it."""
    return pull(headRefOid=head, commits=[{"messageHeadline": "chore: release main"}])


OLD = run(1, headSha="0" * 40)  # the measure of the release before this one
NEVER_RAN: Runs = []
RUNNING: Runs = [run(2, "")]
GREEN_RUN: Runs = [run(2)]


class MeasuringGh(FakeGh):
    """`gh` whose release branch is measured: the reads of the pull requests and of the measure's runs are scripted in
    order (the last one repeats), a pull request has the fields asked for only, and the checks are green."""

    def __init__(self, pulls: list[list[dict[str, object]]], runs: list[Runs], refuse_start: str = "") -> None:
        super().__init__([])
        self.pulls = pulls
        self.runs = runs
        self.refuse_start = refuse_start

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        if args[:2] == ["pr", "list"]:
            listed = self.pulls.pop(0) if len(self.pulls) > 1 else self.pulls[0]
            self.listed = [{name: each[name] for name in args[-1].split(",")} for each in listed]
        done = super().__call__(args)
        if args[:2] == ["workflow", "run"]:
            return subprocess.CompletedProcess(args, 1 if self.refuse_start else 0, "", self.refuse_start)
        return answered(args, self.runs) if args[:2] == ["run", "list"] else done

    def did(self) -> list[str]:
        """Every call in order, each by its first two words, a wait by its length."""
        return [" ".join(call[:2]) for call in self.calls]


def refused(gh: MeasuringGh, capsys: pytest.CaptureFixture[str]) -> str:
    """What the release command says on stderr when it exits 1 and has merged nothing."""
    assert release_merge.release(gh, gh.wait) == 1
    assert "pr merge" not in gh.did()
    return capsys.readouterr().err


@pytest.mark.parametrize("before", [NEVER_RAN, [OLD], [run(1, "failure")]])
def test_ac1_a_release_without_its_numbers_starts_the_measure_once_and_links_its_run(
    before: Runs, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()], [pull(headRefOid=MEASURED)]], [before, before, RUNNING, RUNNING, GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.calls[1:3] == [RUNS, START]
    assert gh.calls.count(START) == 1
    assert capsys.readouterr().out == (f"{STARTED}Waiting for {link(2)}\nThe measure ended green: {link(2)}\n{MERGED}")


def test_ac2_a_green_measure_is_followed_by_the_merge_of_the_new_head() -> None:
    gh = MeasuringGh([[unmeasured()], [pull(headRefOid=MEASURED)]], [NEVER_RAN, RUNNING, GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    measure = ["run list", "workflow run", "run list", "wait 20", "run list"]
    assert gh.did() == ["pr list", *measure, "pr list", "pr checks", "pr merge"]
    merge = ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", MEASURED, "--body", PLAIN]
    assert gh.calls[-1] == merge


def test_ac2_a_green_measure_with_nothing_to_commit_is_followed_by_the_merge_of_the_same_head() -> None:
    gh = MeasuringGh([[unmeasured()]], [NEVER_RAN, GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.calls.count(START) == 1
    assert gh.calls[-1][5:7] == ["--match-head-commit", HEAD]


@pytest.mark.parametrize("conclusion", ["failure", "cancelled", "timed_out"])
def test_ac3_a_measure_that_ends_red_merges_nothing(conclusion: str, capsys: pytest.CaptureFixture[str]) -> None:
    gh = MeasuringGh([[unmeasured()]], [NEVER_RAN, RUNNING, [run(2, conclusion)]])
    said = refused(gh, capsys)
    assert said == f"release: not merging #103: the measure ended {conclusion}: {link(2)}\n"


def test_ac3_numbers_a_red_measure_left_on_the_branch_are_measured_again_and_merge_nothing(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[pull(headRefOid=MEASURED)]], [[run(2, "failure")], [run(3, "")], [run(3, "failure")]])
    assert refused(gh, capsys) == f"release: not merging #103: the measure ended failure: {link(3)}\n"
    assert gh.calls.count(START) == 1


def test_ac2_numbers_a_red_measure_left_are_merged_once_a_new_measure_of_them_is_green() -> None:
    gh = MeasuringGh([[pull(headRefOid=MEASURED)]], [[run(2, "failure")], [run(3, headSha=MEASURED)]])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.did() == ["pr list", "run list", "workflow run", "run list", "pr list", "pr checks", "pr merge"]


@pytest.mark.parametrize(
    "measured",
    [pull(headRefOid=MEASURED), unmeasured()],
    ids=["its numbers committed on the branch", "the same numbers as recorded, nothing to commit"],
)
def test_ac4_a_release_whose_newest_measure_ended_green_is_not_measured_again(measured: dict[str, object]) -> None:
    gh = MeasuringGh([[measured]], [GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.did() == ["pr list", "run list", "pr checks", "pr merge"]


def test_ac4_numbers_under_a_later_commit_are_measured_again() -> None:
    subject, later = {"messageHeadline": release_measure.SUBJECT}, {"messageHeadline": "chore: release main"}
    gh = MeasuringGh([[pull(commits=[subject, later])], [pull()]], [[OLD], GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.calls.count(START) == 1


@pytest.mark.parametrize("status", ["queued", "in_progress", "waiting", "pending", "requested"])
def test_ac5_a_measure_already_running_is_waited_for_and_no_second_one_starts(
    status: str, capsys: pytest.CaptureFixture[str]
) -> None:
    going: Runs = [run(2, "", status=status)]
    gh = MeasuringGh([[unmeasured()], [pull(headRefOid=MEASURED)]], [going, going, GREEN_RUN])
    assert release_merge.release(gh, gh.wait) == 0
    measure = ["run list", "run list", "wait 20", "run list"]
    assert gh.did() == ["pr list", *measure, "pr list", "pr checks", "pr merge"]
    assert capsys.readouterr().out == (
        f"A measure of the release is already running: waiting for {link(2)}\n"
        f"The measure ended green: {link(2)}\n{MERGED}"
    )


@pytest.mark.parametrize("conclusion", ["success", "failure"], ids=["nothing to commit", "its commit refused"])
def test_ac6_a_branch_made_again_while_the_measure_ran_is_not_merged(
    conclusion: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()], [unmeasured(REMADE)]], [NEVER_RAN, [run(2, conclusion)]])
    assert refused(gh, capsys) == (
        "release: not merging #103: its branch was made again while the measure ran, so the numbers did not reach it "
        f"({link(2)}); run the release again\n"
    )


@pytest.mark.parametrize(("first", "starts"), [(NEVER_RAN, 1), (RUNNING, 0)])
def test_ac7_a_measure_that_does_not_end_in_time_merges_nothing(
    first: Runs, starts: int, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()]], [first, RUNNING])
    assert refused(gh, capsys) == (
        f"release: not merging #103: gave up after 120 reads of the measure, 20 s apart: {link(2)}\n"
    )
    assert gh.calls.count(START) == starts
    assert gh.did().count("wait 20") == 119


def test_ac7_a_started_run_that_is_never_listed_is_given_up(capsys: pytest.CaptureFixture[str]) -> None:
    said = refused(MeasuringGh([[unmeasured()]], [[OLD]]), capsys)
    assert said.endswith("gave up after 120 reads of the measure, 20 s apart: its run was never listed\n")


def test_a_read_that_fails_while_the_measure_runs_is_waited_over() -> None:
    reads: list[Runs] = [NEVER_RAN, "HTTP 502", RUNNING, "HTTP 502", GREEN_RUN]
    gh = MeasuringGh([[unmeasured()], [pull(headRefOid=MEASURED)]], reads)
    assert release_merge.release(gh, gh.wait) == 0
    assert gh.did().count("wait 20") == 3


@pytest.mark.parametrize(
    ("read", "why"),
    [
        ("HTTP 502", "HTTP 502"),
        ([run(2, databaseId="2")], "gh listed a run without its id, commit, status, conclusion or link"),
        ([run(2, url=None)], "gh listed a run without its id, commit, status, conclusion or link"),
    ],
)
def test_runs_that_cannot_be_read_before_the_start_start_nothing(
    read: Runs, why: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()]], [read])
    assert refused(gh, capsys) == f"release: not merging #103: could not read the measure's runs: {why}\n"
    assert gh.did() == ["pr list", "run list"]


def test_a_refused_start_says_why_and_waits_for_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    gh = MeasuringGh([[unmeasured()]], [NEVER_RAN], refuse_start="HTTP 403")
    assert refused(gh, capsys) == "release: not merging #103: gh could not start the measure: HTTP 403\n"
    assert gh.did() == ["pr list", "run list", "workflow run"]


def test_two_release_pull_requests_after_the_measure_are_not_guessed_between(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[unmeasured()], [pull(), pull(number=104)]], [NEVER_RAN, GREEN_RUN])
    assert "2 release pull requests are open" in refused(gh, capsys)


def test_the_numbers_are_known_by_the_subject_the_workflow_commits_them_under() -> None:
    workflow = (ROOT / ".github/workflows/footprint.yml").read_text(encoding="utf-8")
    assert f"\n  SUBJECT: '{release_measure.SUBJECT}'\n" in workflow
