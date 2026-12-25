# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The release command measures how light the release is by itself, joins a measure already going, and merges only
numbers a green measure of the commit under them put on the branch."""

from __future__ import annotations

import pytest
import release_measure
from releases import (
    BEFORE,
    BRANCH,
    HEAD,
    MEASURED,
    NUMBERS,
    PLAIN,
    REMADE,
    Listed,
    MeasuringGh,
    Read,
    commit,
    link,
    looks,
    measured,
    refused,
    started,
    unmeasured,
    workflow_run,
)
from repo import ROOT

START = ["workflow", "run", "footprint.yml", "--ref", BRANCH]
RUNS = ["run", "list", "--workflow", "footprint.yml", "--branch", BRANCH, "--event", "workflow_dispatch"]
RUNS += ["--limit", "100", "--json", "databaseId,headSha,status,conclusion,url,startedAt"]
STARTED = f"Started the measure of the release on {BRANCH}; it takes about ten minutes.\n"
MERGED = "Merged release pull request #103; the release workflow now tags, publishes and builds it.\n"
FOUND = ["pr list", "head"]  # the pull request, read once its head is its branch's own
LOOKS = ["run list", "wait 10", "run list", "wait 10", "run list"]  # before a measure starts
MERGE = [*FOUND, "run list", "pr checks", "pr merge"]  # after a measure, once none of the release's own is going
WHY = "read why on that page, then run the release again"
CANCEL = "run the release again to go on waiting; cancel it on that page only if it hangs"


def run(number: int, conclusion: str = "success", **changes: object) -> dict[str, object]:
    """One run of the measure as `gh run list --json` gives it: on the release's head, ended unless it says otherwise."""
    return workflow_run(number, HEAD, conclusion, **changes)


OLD = run(1, headSha="0" * 40)  # the measure of the release before this one
NEVER_RAN: Read = []
RUNNING: Read = [run(2, "")]
GREEN_RUN: Read = [run(2)]


@pytest.mark.parametrize("before", [NEVER_RAN, [OLD], [run(1, "failure")]])
def test_ac1_a_release_without_its_numbers_starts_the_measure_once_and_links_its_run(
    before: Read, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [*looks(before), before, RUNNING, RUNNING, GREEN_RUN])
    assert gh.release() == 0
    assert gh.calls[2] == RUNS
    assert gh.calls.count(START) == 1
    assert capsys.readouterr().out == (f"{STARTED}Waiting for {link(2)}\nThe measure ended green: {link(2)}\n{MERGED}")


def test_ac2_a_green_measure_is_followed_by_the_merge_of_the_new_head() -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [*looks(NEVER_RAN), RUNNING, GREEN_RUN])
    assert gh.release() == 0
    assert gh.did() == [*FOUND, *LOOKS, "workflow run", "run list", "wait 20", "run list", *MERGE]
    merge = ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", MEASURED, "--body", PLAIN]
    assert gh.calls[-1] == merge


# How a measure can end without being green, and what to do next then.
NOT_GREEN = [
    *((conclusion, WHY) for conclusion in ("failure", "timed_out", "skipped", "neutral", "action_required", "stale")),
    ("cancelled", "run the release again"),
]


@pytest.mark.parametrize(("conclusion", "step"), NOT_GREEN)
def test_ac3_a_measure_that_does_not_end_green_merges_nothing_and_is_never_called_green(
    conclusion: str, step: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()]], [*looks(NEVER_RAN), RUNNING, [run(2, conclusion)]])
    assert gh.release() == 1
    assert "pr merge" not in gh.did()
    said = capsys.readouterr()
    assert said.out == f"{STARTED}Waiting for {link(2)}\n"
    assert said.err == f"release: not merging #103: the measure ended {conclusion}: {link(2)}; {step}\n"


def test_ac3_numbers_a_red_measure_left_on_the_branch_are_measured_again_and_merge_nothing(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[measured()]], [*looks([run(2, "failure")]), [run(3, "")], [run(3, "failure")]])
    assert refused(gh, capsys) == f"release: not merging #103: the measure ended failure: {link(3)}; {WHY}\n"
    assert gh.calls.count(START) == 1


def test_ac2_numbers_a_red_measure_left_are_merged_once_a_new_measure_of_them_is_green() -> None:
    gh = MeasuringGh([[measured()]], [*looks([run(2, "failure")]), [run(3, headSha=MEASURED)]])
    assert gh.release() == 0
    assert gh.did() == [*FOUND, *LOOKS, "workflow run", "run list", *MERGE]


@pytest.mark.parametrize(
    "ready",
    [measured(), measured(commits=[commit(BEFORE), commit(HEAD), commit(MEASURED, NUMBERS)]), unmeasured()],
    ids=["its numbers on the branch", "its numbers on the last of two", "the same numbers, nothing to commit"],
)
def test_ac4_a_release_whose_newest_measure_ended_green_is_not_measured_again(ready: dict[str, object]) -> None:
    gh = MeasuringGh([[ready]], [GREEN_RUN])
    assert gh.release() == 0
    assert gh.did() == [*FOUND, "run list", "pr checks", "pr merge"]


# The commits of a pull request at `MEASURED` when a green measure of `HEAD` is the newest one: none of them says that
# the numbers of its last commit stand on what that run measured.
NOT_MEASURED: dict[str, object] = {
    "the numbers stand on a commit after the measured one": [commit(HEAD), commit(REMADE), commit(MEASURED, NUMBERS)],
    "the numbers stand on a commit before the measured one": [commit(BEFORE), commit(MEASURED, NUMBERS)],
    "another commit is on top of the numbers": [commit(HEAD), commit(REMADE, NUMBERS), commit(MEASURED)],
    "the last commit, on the measured one, is not the numbers'": [commit(HEAD), commit(MEASURED)],
    "the numbers' commit is the only one": [commit(MEASURED, NUMBERS)],
    "the commit under the numbers is not one": ["0", commit(MEASURED, NUMBERS)],
}


@pytest.mark.parametrize("commits", NOT_MEASURED.values(), ids=list(NOT_MEASURED))
def test_ac1_numbers_no_green_measure_of_the_commit_under_them_checked_are_measured_again(commits: object) -> None:
    gh = MeasuringGh([[measured(commits=commits)]], [*looks(GREEN_RUN), [run(3, headSha=MEASURED)]])
    assert gh.release() == 0
    assert gh.calls.count(START) == 1


def test_ac1_after_the_measure_too_numbers_that_stand_on_another_commit_are_not_merged(
    capsys: pytest.CaptureFixture[str],
) -> None:
    others = measured(commits=[commit(REMADE), commit(MEASURED, NUMBERS)])
    gh = MeasuringGh([[unmeasured()], [others]], [*looks(NEVER_RAN), GREEN_RUN])
    assert "its branch was made again while the measure ran" in refused(gh, capsys)


@pytest.mark.parametrize("status", ["queued", "in_progress", "waiting", "pending", "requested"])
def test_ac5_a_measure_already_running_is_waited_for_and_no_second_one_starts(
    status: str, capsys: pytest.CaptureFixture[str]
) -> None:
    going: Read = [run(2, "", status=status)]
    gh = MeasuringGh([[unmeasured()], [measured()]], [going, going, GREEN_RUN])
    assert gh.release() == 0
    assert gh.did() == [*FOUND, "run list", "run list", "wait 20", "run list", *MERGE]
    assert capsys.readouterr().out == (
        f"A measure of the release is already running: waiting for {link(2)}\n"
        f"The measure ended green: {link(2)}\n{MERGED}"
    )


# The runs listed, newest first, while one that is not the first of them goes on, and once that has ended green.
AGAIN: dict[str, tuple[Listed, Listed]] = {
    "a later one was cancelled before it ran": ([run(5, "cancelled"), run(2, "")], [run(5, "cancelled"), run(2)]),
    "the newest run ended red": (
        [run(5, "failure"), run(2, "", startedAt=started(9))],
        [run(5, "failure"), run(2, startedAt=started(9))],
    ),
    "the newest run is green, on the release before": (
        [run(5, headSha="0" * 40), run(3, "cancelled"), run(2, "", status="queued", startedAt=started(9))],
        [run(5, headSha="0" * 40), run(3, "cancelled"), run(2, startedAt=started(9))],
    ),
}


@pytest.mark.parametrize("reads", AGAIN.values(), ids=list(AGAIN))
def test_ac3_an_older_measure_that_is_going_is_joined_and_its_end_is_what_counts(
    reads: tuple[Listed, Listed], capsys: pytest.CaptureFixture[str]
) -> None:
    going, green = reads
    gh = MeasuringGh([[unmeasured()], [measured()]], [going, going, green])
    assert gh.release() == 0
    assert gh.calls.count(START) == 0
    assert f"already running: waiting for {link(2)}\n" in capsys.readouterr().out


@pytest.mark.parametrize(("newest", "re_run", "starts"), [("failure", "success", 0), ("success", "failure", 1)])
def test_ac1_of_the_measures_that_ended_the_one_that_started_last_counts_a_re_run_too(
    newest: str, re_run: str, starts: int
) -> None:
    ended: Read = [run(5, newest), run(2, re_run, startedAt=started(9))]
    gh = MeasuringGh([[unmeasured()]], [*looks(ended), [run(10)]])
    assert gh.release() == 0
    assert gh.calls.count(START) == starts


@pytest.mark.parametrize("unlisted", [1, 2])
def test_ac3_a_measure_started_moments_ago_and_not_yet_listed_is_joined(unlisted: int) -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [*looks(NEVER_RAN)[:unlisted], RUNNING, GREEN_RUN])
    assert gh.release() == 0
    assert gh.calls.count(START) == 0


def test_ac3_a_run_that_has_not_ended_is_waited_for_whatever_conclusion_it_carries() -> None:
    before: Read = [run(2, status="in_progress")]
    gh = MeasuringGh([[unmeasured()], [measured()]], [before, before, before, GREEN_RUN])
    assert gh.release() == 0
    assert gh.did().count("wait 20") == 2


@pytest.mark.parametrize("conclusion", ["success", "failure"], ids=["nothing to commit", "its commit refused"])
def test_ac6_a_branch_made_again_while_the_measure_ran_is_not_merged(
    conclusion: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()], [unmeasured(REMADE)]], [*looks(NEVER_RAN), [run(2, conclusion)]])
    assert refused(gh, capsys) == (
        "release: not merging #103: its branch was made again while the measure ran, so the numbers did not reach it "
        f"({link(2)}); run the release again\n"
    )


@pytest.mark.parametrize(("first", "starts"), [(looks(NEVER_RAN), 1), ([RUNNING], 0)])
def test_ac7_a_measure_that_does_not_end_in_time_merges_nothing(
    first: list[Read], starts: int, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()]], [*first, RUNNING])
    assert refused(gh, capsys) == (
        f"release: not merging #103: gave up after 120 reads of the measure, 20 s apart: {link(2)}; {CANCEL}\n"
    )
    assert gh.calls.count(START) == starts
    assert gh.did().count("wait 20") == 119


def test_ac7_a_started_run_that_is_never_listed_is_given_up(capsys: pytest.CaptureFixture[str]) -> None:
    said = refused(MeasuringGh([[unmeasured()]], [[OLD]]), capsys)
    never = "its run was never listed; run the release again"
    assert said.endswith(f"gave up after 120 reads of the measure, 20 s apart: {never}\n")


@pytest.mark.parametrize("first", [[], looks(NEVER_RAN)], ids=["joined", "started"])
def test_ac7_a_measure_last_seen_running_is_given_up_with_its_link(
    first: list[Read], capsys: pytest.CaptureFixture[str]
) -> None:
    said = refused(MeasuringGh([[unmeasured()]], [*first, RUNNING, "HTTP 502"]), capsys)
    assert said.endswith(f"gave up after 120 reads of the measure, 20 s apart: {link(2)}; {CANCEL}\n")


def test_a_read_that_fails_while_the_measure_runs_is_waited_over() -> None:
    reads: list[Read] = [*looks(NEVER_RAN), "HTTP 502", RUNNING, "HTTP 502", GREEN_RUN]
    gh = MeasuringGh([[unmeasured()], [measured()]], reads)
    assert gh.release() == 0
    assert gh.did().count("wait 20") == 3


@pytest.mark.parametrize(
    ("read", "why"),
    [
        ("HTTP 502", "HTTP 502"),
        ([run(3), run(2, databaseId="2")], "gh listed a run without its id, commit, status, conclusion, link or start"),
        ([run(2, url=None)], "gh listed a run without its id, commit, status, conclusion, link or start"),
    ],
)
def test_runs_that_cannot_be_read_before_the_start_start_nothing(
    read: Read, why: str, capsys: pytest.CaptureFixture[str]
) -> None:
    unread = f"release: not merging #103: could not read the measure's runs: {why}; run the release again\n"
    gh = MeasuringGh([[unmeasured()]], [read])
    assert refused(gh, capsys) == unread
    assert gh.did() == [*FOUND, "run list"]
    second = MeasuringGh([[unmeasured()]], [NEVER_RAN, read, NEVER_RAN])
    assert refused(second, capsys) == unread
    assert second.did() == [*FOUND, *LOOKS[:3]]


def test_a_refused_start_says_why_and_waits_for_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    gh = MeasuringGh([[unmeasured()]], [NEVER_RAN], refuse_start="HTTP 403")
    why = "gh could not start the measure: HTTP 403; run the release again"
    assert refused(gh, capsys) == f"release: not merging #103: {why}\n"
    assert gh.did() == [*FOUND, *LOOKS, "workflow run"]


def test_the_numbers_are_known_by_the_subject_the_workflow_commits_them_under() -> None:
    workflow = (ROOT / ".github/workflows/footprint.yml").read_text(encoding="utf-8")
    assert release_measure.SUBJECT == NUMBERS
    assert f"\n  SUBJECT: '{NUMBERS}'\n" in workflow


def test_the_workflow_pushes_also_when_it_has_nothing_to_commit_so_a_branch_made_again_ends_it_red() -> None:
    workflow = (ROOT / ".github/workflows/footprint.yml").read_text(encoding="utf-8")
    job = workflow.partition("\n  record:\n")[2]
    step = job.partition("- name: Commit them onto the release's pull request\n")[2].partition("- name:")[0]
    assert (job.count("actions/checkout@"), "ref:" in job, "continue-on-error" in job) == (1, False, False)
    assert [line.strip() for line in step.splitlines() if "git diff" in line or "exit" in line or "push" in line] == [
        'git diff --cached --quiet || git commit --message "${SUBJECT}"',
        'git push origin "HEAD:refs/heads/${RELEASE_BRANCH}"',
    ]
