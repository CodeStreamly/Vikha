# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The release command judges and merges the pull request only once GitHub shows it as its branch is, before a measure
and after one, and a release that is gone from the list is never taken for no release waiting."""

from __future__ import annotations

import pytest
from releases import (
    HEAD,
    MEASURED,
    MERGED,
    REMADE,
    Listed,
    MeasuringGh,
    commit,
    link,
    looks,
    measured,
    pull,
    refused,
    unmeasured,
    workflow_run,
)

GAVE_UP = "gave up after 6 reads of the release pull request, 10 s apart: "
HELD = f"release: not merging #103: {GAVE_UP}"
GONE = "it is no longer listed among the open release pull requests, and gh did not name the merge commit of #103"
AGAIN = "; run the release again\n"
VIEW = ["pr", "view", "103", "--json", "mergeCommit"]
STALE = f"GitHub still shows its head as {HEAD} while its branch is at {MEASURED}"
READ_SIX_TIMES = ["pr list", "head", *(["wait 10", "pr list", "head"] * 5)]
FINISH = "run the same command again to finish the clean-up"
LEFT = "some needless night branches may still be on GitHub, and this command would release #104 before it removed them"
NEXT = pull(number=104, headRefOid=REMADE, commits=[commit(REMADE)])  # the release made after #103 was merged


def measuring(*pulls: Listed, conclusion: str = "success") -> MeasuringGh:
    """`gh` whose measure of an unmeasured release ends so, the pull requests read after it as given."""
    return MeasuringGh([[unmeasured()], *pulls], [*looks([]), [workflow_run(2, HEAD, conclusion)]])


def after_the_measure(gh: MeasuringGh) -> list[str]:
    """What the command did from the second read of the pull request on."""
    did = gh.did()
    return did[did.index("pr list", 1) :]


@pytest.mark.parametrize(
    "late",
    [[unmeasured()], [], [measured(labels=[])]],
    ids=["ac2 the head of before", "ac4 an empty list", "ac4 no label for a moment"],
)
def test_ac2_ac4_a_read_made_too_early_is_made_again_until_it_shows_the_measure_s_commit(late: Listed) -> None:
    gh = measuring(late, late, [measured()])
    gh.heads = [HEAD, MEASURED]
    assert gh.release() == 0
    assert gh.calls[-1][:7] == ["pr", "merge", "103", "--squash", "--delete-branch", "--match-head-commit", MEASURED]


def test_ac2_the_first_read_too_is_made_again_until_it_shows_the_branch_s_own_head() -> None:
    gh = MeasuringGh([[unmeasured()], [measured()]], [[workflow_run(2, HEAD)]])
    gh.heads = [MEASURED]
    assert gh.release() == 0
    assert gh.did() == ["pr list", "head", "wait 10", "pr list", "head", "run list", "pr checks", "pr merge"]
    assert gh.calls[-1][6:8] == [MEASURED, "--body"]


def test_ac2_a_first_read_that_never_shows_the_branch_s_own_head_measures_and_merges_nothing(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[unmeasured()]], [[workflow_run(2, HEAD)]])
    gh.heads = [MEASURED]
    assert refused(gh, capsys) == f"release: {GAVE_UP}{STALE}{AGAIN}"
    assert gh.did() == READ_SIX_TIMES


@pytest.mark.parametrize("branch", [MEASURED, HEAD[0] + "0" * 39], ids=["another", "one of the same first letter"])
def test_ac2_a_pull_request_that_never_shows_the_measure_s_commit_is_not_merged(
    branch: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = measuring([unmeasured()])
    gh.heads = [HEAD, branch]
    assert refused(gh, capsys) == f"{HELD}{STALE.replace(MEASURED, branch)}{AGAIN}"
    assert after_the_measure(gh) == READ_SIX_TIMES


# Commits a read shows while the head is `MEASURED` already: they do not reach it yet, or none is given.
LAGGING: dict[str, object] = {"those of before": [commit(HEAD)], "none": [], "no list": None, "no commit": ["0"]}
UNREACHED = f"GitHub does not show its commits up to its head {MEASURED} yet"


@pytest.mark.parametrize("commits", LAGGING.values(), ids=list(LAGGING))
def test_ac2_commits_that_lag_behind_the_head_after_the_measure_are_read_again_and_never_merged(
    commits: object, capsys: pytest.CaptureFixture[str]
) -> None:
    late = [measured(commits=commits)]
    assert measuring(late, late, [measured()]).release() == 0
    capsys.readouterr()
    gh = measuring(late)
    assert refused(gh, capsys) == f"{HELD}{UNREACHED}{AGAIN}"
    assert after_the_measure(gh) == READ_SIX_TIMES


@pytest.mark.parametrize("commits", LAGGING.values(), ids=list(LAGGING))
def test_ac2_commits_that_lag_behind_the_head_at_the_first_read_are_read_again_and_measure_nothing(
    commits: object, capsys: pytest.CaptureFixture[str]
) -> None:
    late = [measured(commits=commits)]
    gh = MeasuringGh([late, [measured()]], [[workflow_run(2, HEAD)]])
    assert (gh.release(), "workflow run" in gh.did()) == (0, False)
    capsys.readouterr()
    never = MeasuringGh([late], [[workflow_run(2, HEAD)]])
    assert refused(never, capsys) == f"release: {GAVE_UP}{UNREACHED}{AGAIN}"
    assert never.did() == READ_SIX_TIMES


def test_ac2_a_green_measure_with_nothing_to_commit_is_merged_with_no_wait() -> None:
    gh = measuring([unmeasured()])
    assert gh.release() == 0
    assert after_the_measure(gh) == ["pr list", "head", "run list", "pr checks", "pr merge"]


@pytest.mark.parametrize(("words", "why"), [("HTTP 404", "HTTP 404"), ("", "gh named no commit")])
def test_ac2_a_release_whose_branch_cannot_be_read_is_not_merged(
    words: str, why: str, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = measuring([measured()])
    gh.heads = [HEAD, words]
    assert refused(gh, capsys) == f"{HELD}could not read the head of its branch: {why}{AGAIN}"


def test_the_last_reason_is_told_not_the_first(capsys: pytest.CaptureFixture[str]) -> None:
    gh = measuring([], [unmeasured()])
    gh.heads = [HEAD, MEASURED]
    assert refused(gh, capsys) == f"{HELD}{STALE}{AGAIN}"


@pytest.mark.parametrize("listed", [[], [measured(labels=[])]], ids=["an empty list", "its label gone"])
def test_ac4_a_release_no_longer_listed_after_its_measure_is_said_so_and_ends_with_1(
    listed: Listed, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = measuring(listed)
    gh.refuse_view = "HTTP 502"
    assert (gh.release(), gh.tidied) == (1, 0)
    said = capsys.readouterr()
    assert said.err == f"{HELD}{GONE} (HTTP 502){AGAIN}"
    assert "No release is waiting" not in said.out
    assert "pr merge" not in gh.did()


@pytest.mark.parametrize("conclusion", ["success", "failure"])
@pytest.mark.parametrize("listed", [[], [NEXT]], ids=["none open", "#104 open"])
def test_ac4_a_release_merged_while_it_was_measured_goes_on_as_after_a_merge(
    listed: Listed, conclusion: str, capsys: pytest.CaptureFixture[str]
) -> None:
    newer = " #104 is open now." if listed else ""
    gh = measuring(listed, conclusion=conclusion)
    gh.merged_elsewhere, gh.tidy_code = True, 1
    assert (gh.release(), gh.tidied) == (1, 1)
    assert "pr merge" not in gh.did()
    assert gh.after[:2] == [VIEW, VIEW]
    assert gh.after[2][:8] == ["run", "list", "--workflow", "release", "--branch", "main", "--commit", MERGED]
    said = capsys.readouterr()
    assert said.out.endswith(f"\nRelease pull request #103 was merged while it was measured.{newer}\n")
    assert said.err == f"release: the release stands; {LEFT if listed else FINISH}.\n"


@pytest.mark.parametrize("listed", [[], [NEXT]], ids=["none open", "#104 open"])
def test_ac4_a_clean_up_held_by_a_red_workflow_says_what_is_left_and_never_to_release_another(
    listed: Listed, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = measuring(listed)
    gh.merged_elsewhere, gh.runs = True, [[workflow_run(77, MERGED, "failure")]]
    assert (gh.release(), gh.tidied) == (1, 0)
    alone = f"{FINISH}, once that workflow is green"
    assert capsys.readouterr().err == (
        f"release: no night branch was removed: the release workflow ended failure: {link(77)}\n"
        f"release: the release stands; {LEFT if listed else alone}.\n"
    )


def test_ac6_a_clean_up_that_failed_with_no_release_waiting_names_the_one_opened_since(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = MeasuringGh([[], [NEXT]], [[]])
    gh.tidy_code = 1
    assert (gh.release(), gh.tidied) == (1, 1)
    assert capsys.readouterr().err == f"release: {LEFT}.\n"


def test_ac4_another_release_open_in_place_of_the_measured_one_is_not_merged_in_its_name(
    capsys: pytest.CaptureFixture[str],
) -> None:
    said = refused(measuring([measured(number=104)]), capsys)
    assert said == f"{HELD}{GONE.replace(',', ' (#104 is now),')}{AGAIN}"


def test_ac4_a_red_measure_and_the_release_gone_are_both_said(capsys: pytest.CaptureFixture[str]) -> None:
    said = refused(measuring([], conclusion="failure"), capsys)
    assert said == f"release: not merging #103: the measure ended failure: {link(2)}; {GAVE_UP}{GONE}{AGAIN}"


def test_two_release_pull_requests_after_the_measure_are_not_guessed_between(
    capsys: pytest.CaptureFixture[str],
) -> None:
    said = refused(measuring([pull(), pull(number=104)]), capsys)
    assert said == f"{HELD}2 release pull requests are open, close the wrong one{AGAIN}"
