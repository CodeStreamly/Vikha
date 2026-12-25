# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which of several runs of the measure the release command follows, and that a run of another commit, or a commit the
branch has left behind, never decides the release."""

from __future__ import annotations

import json

import pytest
import release_measure
from parsing import parse_json
from releases import (
    HEAD,
    MEASURED,
    NUMBERS,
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

OTHER = "0" * 40  # a commit that is none of this release's
CANCEL = "run the release again to go on waiting; cancel it on that page only if it hangs"
ANOTHER = (
    f"release: not merging #103: that run measured another commit ({link(2)}), and this release has no green measure "
    "of its own; run the release again\n"
)


def run(number: int, conclusion: str = "success", **changes: object) -> dict[str, object]:
    """One run of the measure as `gh run list --json` gives it, on the release's head unless it says otherwise."""
    return workflow_run(number, HEAD, conclusion, **changes)


def foreign(conclusion: str) -> dict[str, object]:
    """Run 2, of a commit that is none of this release's, run again after every other run started."""
    return run(2, conclusion, headSha=OTHER, startedAt=started(9))


def starts(gh: MeasuringGh) -> int:
    """How many measures the command started."""
    return gh.did().count("workflow run")


CANCELLED = run(5, "cancelled")


BEFORE = run(1, headSha=OTHER)  # the green measure of the release before this one
BOTH: Listed = [run(3, ""), run(2, "", startedAt=started(9))]  # two going; the one listed second started last
LATE_CANCELLED = run(2, "cancelled", startedAt=started(9))
# What the reads list, one after another, when a measure is going; the last one has the green end that counts.
ENDS: dict[str, list[Read]] = {
    "it is seen at the second look, after a green one of the release before": [
        [BEFORE],
        [run(2, ""), BEFORE],
        [run(2), BEFORE],
    ],
    "another took its place and is followed in its turn": [
        [run(2, "")],
        [run(3, ""), run(2, "cancelled")],
        [CANCELLED, run(3), run(2, "cancelled")],
    ],
    "a later one was cancelled before, and it ends at once": [[CANCELLED, run(2, "")], [CANCELLED, run(2)]],
    "the same, while two reads failed": [[CANCELLED, run(2, "")], "HTTP 502", "HTTP 502", [CANCELLED, run(2)]],
    "another started and was cancelled since": [[run(2, "")], [run(6, "cancelled"), run(2)]],
    "of two going the followed one is cancelled": [BOTH, [run(3, ""), LATE_CANCELLED], [run(3), LATE_CANCELLED]],
    "of two going the one that started last is followed": [
        BOTH,
        [run(3, "cancelled"), run(2, startedAt=started(9))],
    ],
}


AGAIN_AT_9 = {"startedAt": started(9)}  # run 1, red at the looks, once it is run again after the command's own start
# The same when the command starts a measure: of two that ended since, the one that started last counts.
SINCE_THE_START: dict[str, list[Read]] = {
    "two ended since the start": [*looks([]), [run(3, "cancelled"), run(4)]],
    "an old red run was run again since the start": [
        *looks([run(1, "failure", startedAt=started(3))]),
        [run(2, "cancelled"), run(1, "", **AGAIN_AT_9)],
        [run(2, "cancelled"), run(1, **AGAIN_AT_9)],
    ],
}


@pytest.mark.parametrize(
    ("reads", "own"),
    [*((reads, 0) for reads in ENDS.values()), *((reads, 1) for reads in SINCE_THE_START.values())],
    ids=[*ENDS, *SINCE_THE_START],
)
def test_the_end_of_the_followed_measure_or_of_the_one_still_going_is_what_counts(reads: list[Read], own: int) -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [*reads])
    assert (gh.release(), starts(gh)) == (0, own)


@pytest.mark.parametrize("conclusion", ["success", "failure"])
def test_a_re_run_of_another_commit_that_ended_does_not_hide_the_release_s_own_green_measure(conclusion: str) -> None:
    gh = MeasuringGh([[measured()]], [[run(5), foreign(conclusion)]])
    assert (gh.release(), starts(gh)) == (0, 0)


@pytest.mark.parametrize("conclusion", ["success", "failure", "cancelled"])
def test_a_measure_of_another_commit_is_joined_and_then_the_release_s_own_green_one_counts(
    conclusion: str, capsys: pytest.CaptureFixture[str]
) -> None:
    going: Read = [run(5), foreign("")]
    gh = MeasuringGh([[measured()]], [going, going, [run(5), foreign(conclusion)]])
    assert (gh.release(), starts(gh)) == (0, 0)
    assert f"\nThe release has its own green measure: {link(5)}\n" in capsys.readouterr().out


@pytest.mark.parametrize("conclusion", ["success", "failure"])
@pytest.mark.parametrize("own", [[], [run(5, "failure")]], ids=["none of its own", "its own red"])
def test_a_measure_of_another_commit_is_said_so_when_the_release_has_no_green_one(
    conclusion: str, own: Listed, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()]], [[*own, foreign("")], [*own, foreign(conclusion)]])
    assert refused(gh, capsys) == ANOTHER
    assert starts(gh) == 0


# The reads of the runs when run 7, of the commit under the numbers, is still going once the run waited for has ended.
STILL_GOING: dict[str, list[Read]] = {
    "the only one of its own, whatever conclusion it carries": [
        [foreign("")],
        [foreign("failure")],
        [run(7, status="in_progress"), foreign("failure")],
    ],
    "beside a green one of its own": [
        [run(5), foreign("")],
        [run(5), foreign("failure")],
        [run(7, ""), run(5), foreign("failure")],
    ],
    "after the green one that was waited for": [[run(5, "")], [run(5)], [run(7, ""), run(5)]],
}


@pytest.mark.parametrize("reads", STILL_GOING.values(), ids=list(STILL_GOING))
def test_a_release_whose_own_measure_is_still_going_is_not_merged_though_its_numbers_are_there(
    reads: list[Read], capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [*reads])
    said = f"its own measure is still going: {link(7)}; run the release again to go on waiting"
    assert refused(gh, capsys) == f"release: not merging #103: {said}\n"
    assert starts(gh) == 0


@pytest.mark.parametrize(
    "ends", [[[foreign("")], [foreign("failure")]], [[run(5, "")], [run(5)]]], ids=["another commit's", "its own"]
)
def test_a_release_is_not_merged_when_the_runs_cannot_be_read_once_the_measure_has_ended(
    ends: list[Read], capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([[measured()]], [*ends, "HTTP 502"])
    why = "could not read the measure's runs: HTTP 502; run the release again"
    assert refused(gh, capsys) == f"release: not merging #103: {why}\n"


def test_a_measure_of_another_commit_that_stays_going_is_never_replaced_and_is_to_be_cancelled_by_hand(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[measured()]], [[run(5), foreign("")]])
    gave_up = f"gave up after 120 reads of the measure, 20 s apart: {link(2)}; {CANCEL}"
    assert refused(gh, capsys) == f"release: not merging #103: {gave_up}\n"
    assert starts(gh) == 0


def test_a_measure_started_on_a_branch_made_again_just_before_counts_on_the_commit_it_measured() -> None:
    numbers = measured(commits=[commit(REMADE), commit(MEASURED, NUMBERS)])
    gh = MeasuringGh([[unmeasured()], [numbers]], [*looks([]), [run(2, headSha=REMADE)]])
    assert (gh.release(), starts(gh)) == (0, 1)


# The pull request before and after the joined run 2, and the reads of the runs, when run 5 is the release's own.
OWN_GREEN: dict[str, tuple[list[Listed], list[Read]]] = {
    "a third one is going by then": (
        [[measured()]],
        [
            [run(5), foreign("")],
            [run(5), foreign("failure")],
            [run(7, "", headSha=OTHER), run(5), foreign("failure")],
        ],
    ),
    "the branch was made again and measured": (
        [[unmeasured()], [unmeasured(REMADE)]],
        [[run(2, "")], [run(5, headSha=REMADE), run(2, "failure")]],
    ),
}


@pytest.mark.parametrize(("pulls", "reads"), OWN_GREEN.values(), ids=list(OWN_GREEN))
def test_the_release_s_own_green_measure_counts_once_the_joined_one_has_ended(
    pulls: list[Listed], reads: list[Read], capsys: pytest.CaptureFixture[str]
) -> None:
    gh = MeasuringGh([*pulls], [*reads])
    assert (gh.release(), starts(gh)) == (0, 0)
    assert f"\nThe release has its own green measure: {link(5)}\n" in capsys.readouterr().out


def test_a_measure_cancelled_right_after_its_start_is_told_apart_from_an_old_cancelled_one(
    capsys: pytest.CaptureFixture[str],
) -> None:
    old = run(1, "cancelled", startedAt=started(9))
    gh = MeasuringGh([[unmeasured()]], [*looks([old]), [old], [run(2, "cancelled"), old]])
    said = f"the measure ended cancelled: {link(2)}; run the release again"
    assert refused(gh, capsys) == f"release: not merging #103: {said}\n"
    assert starts(gh) == 1


@pytest.mark.parametrize("changes", [{}, {"commits": None}], ids=["the commits of before", "no list of them"])
def test_only_the_head_itself_counts_as_measured_when_the_commits_do_not_reach_it(changes: dict[str, object]) -> None:
    left_behind = parse_json(json.dumps(measured(headRefOid=REMADE, **changes)))
    assert isinstance(left_behind, dict)
    assert [release_measure.reached(left_behind, head) for head in (HEAD, MEASURED, REMADE)] == [False, False, True]
