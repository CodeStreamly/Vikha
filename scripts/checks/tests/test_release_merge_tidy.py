# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The release command ends with the clean-up of the night branches, and only once the release's workflow is green."""

from __future__ import annotations

import os
import subprocess
import time
from collections.abc import Callable
from pathlib import Path

import night_tidy
import node_release
import pytest
import release_merge
from parsing import Json, Unparsed
from program_run import Runner
from releases import HEAD, MERGED, RUN_GREEN, STATE, FakeGh, Read, link, pull, workflow_run

WHERE = ["run", "list", "--workflow", "release", "--branch", "main"]
FIELDS = ["--limit", "1", "--json", "databaseId,headSha,status,conclusion,url,startedAt"]
VIEW = ["pr", "view", "103", "--json", "mergeCommit"]
WAIT = ["wait", "10"]
RUNNING = [workflow_run(77, MERGED, "")]
# What is read of the release's workflow, read by read, until it is green; how many waits there are between the reads.
GREEN_IN_THE_END: dict[str, tuple[list[Read], int]] = {
    "green at once": ([RUN_GREEN], 0),
    "still running at first": ([[workflow_run(77, MERGED, "", status="queued")], RUNNING, RUN_GREEN], 2),
    "not listed at first": ([[], [], RUN_GREEN], 2),
    "gh fails at first": (["HTTP 502", RUN_GREEN], 1),
    "another commit's run is listed at first": ([[workflow_run(77, "0" * 40)], RUN_GREEN], 1),
}
RED = [workflow_run(77, MERGED, "failure")]
GAVE_UP = "gave up after 60 reads of the release workflow's run, 10 s apart: "
# What is read of the release's workflow when it never ends green; why nothing is removed then.
NEVER_GREEN: dict[str, tuple[list[Read], str]] = {
    "red": ([RUNNING, RED], f"the release workflow ended failure: {link(77)}"),
    "cancelled": ([[workflow_run(77, MERGED, "cancelled")]], f"the release workflow ended cancelled: {link(77)}"),
    "never ended": ([RUNNING], f"{GAVE_UP}it is in_progress: {link(77)}"),
    "never listed": ([[]], f"{GAVE_UP}it is not listed"),
    "never read": (["HTTP 502"], f"{GAVE_UP}gh gave no answer about it (HTTP 502)"),
    "not read any more": ([RUNNING, "HTTP 502"], f"{GAVE_UP}gh gave no answer about it (HTTP 502): {link(77)}"),
}


def held_by_no_node(_gh: Runner, _read: Callable[[], Json | Unparsed]) -> bool:
    """The release's Node compared with no list, as none newer there is: `test_node_newest.py` compares it."""
    return False


@pytest.mark.parametrize("read", GREEN_IN_THE_END.values(), ids=list(GREEN_IN_THE_END))
@pytest.mark.parametrize("code", [0, 1])
def test_ac5_a_release_ends_with_the_clean_up_and_its_result_once_the_workflow_is_green(
    read: tuple[list[Read], int], code: int, capsys: pytest.CaptureFixture[str]
) -> None:
    runs, waits = read
    gh = FakeGh([pull()])
    gh.runs, gh.tidy_code = [*runs], code
    assert (gh.release(), gh.tidied) == (code, 1)
    look = [VIEW, [*WHERE, "--commit", MERGED, *FIELDS]]
    assert gh.after == [*look, *([WAIT, *look] * waits)]
    said = capsys.readouterr()
    assert "Merged release pull request #103" in said.out
    again = "release: the release stands; run the same command again to finish the clean-up.\n"
    assert said.err == (again if code else "")


LEFT = "some needless night branches may still be on GitHub"
NEXT_FIRST = f"{LEFT}, and this command would release #104 before it removed them"
UNREAD = (
    f"{LEFT}; could not read the open pull requests: HTTP 502; run the same command again only if no release is open: "
    "it would release that one first"
)
# What is open once the clean-up after the command's own merge of #103 did not end well, the workflow, what is said.
OPEN_THEN: dict[str, tuple[Read, Read, str]] = {
    "the next release": ([pull(number=104)], RUN_GREEN, NEXT_FIRST),
    "the next release, the workflow red": ([pull(number=104)], RED, NEXT_FIRST),
    "a list that cannot be read": ("HTTP 502", RUN_GREEN, UNREAD),
    "#103 itself, for a moment": ([pull()], RUN_GREEN, "run the same command again to finish the clean-up"),
}


@pytest.mark.parametrize("found", OPEN_THEN.values(), ids=list(OPEN_THEN))
def test_ac5_a_clean_up_that_failed_never_sends_the_reader_to_release_the_next_one(
    found: tuple[Read, Read, str], capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([pull()])
    gh.then, workflow, said = found
    gh.runs, gh.tidy_code = [workflow], 1
    assert gh.release() == 1
    assert capsys.readouterr().err.splitlines()[-1] == f"release: the release stands; {said}."


@pytest.mark.parametrize("listed", [[pull()], []], ids=["ac5 after a merge", "ac6 no release waiting"])
@pytest.mark.parametrize("read", NEVER_GREEN.values(), ids=list(NEVER_GREEN))
def test_ac5_ac6_nothing_is_removed_when_the_workflow_does_not_end_green(
    listed: list[dict[str, object]], read: tuple[list[Read], str], capsys: pytest.CaptureFixture[str]
) -> None:
    runs, why = read
    again = "the release stands; run the same command again" if listed else "run the same command again"
    gh = FakeGh(listed)
    gh.runs = [*runs]
    assert (gh.release(), gh.tidied) == (1, 0)
    assert capsys.readouterr().err == (
        f"release: no night branch was removed: {why}\n"
        f"release: {again} to finish the clean-up, once that workflow is green.\n"
    )


@pytest.mark.parametrize(
    "answer",
    [
        ("", "HTTP 502\n", " (HTTP 502)"),
        ("not json", "", ""),
        ("[]", "", ""),
        ('{"mergeCommit":null}', "", ""),
        ('{"mergeCommit":{"oid":""}}', "", ""),
    ],
)
def test_ac5_nothing_is_removed_when_gh_does_not_name_the_merge_commit(
    answer: tuple[str, str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    told, refused, why = answer
    gh = FakeGh([pull()])
    gh.merge_commit, gh.refuse_view = told, refused
    assert (gh.release(), gh.tidied) == (1, 0)
    assert gh.after.count(WAIT) == 59
    assert f"{GAVE_UP}gh did not name the merge commit of #103{why}\n" in capsys.readouterr().err


def test_ac5_a_merge_that_is_refused_starts_no_clean_up() -> None:
    gh = FakeGh([pull()], refuse="head branch was modified")
    assert (gh.release(), gh.tidied, gh.after) == (1, 0, [])


LATE = "failed to delete remote branch release-please--branches--main: HTTP 502"


@pytest.mark.parametrize("code", [0, 1])
def test_ac5_a_merge_call_that_failed_after_github_merged_goes_on_to_the_clean_up(
    code: int, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([pull()], refuse=LATE)
    gh.state, gh.tidy_code = '{"state":"MERGED"}', code
    assert (gh.release(), gh.tidied, gh.calls.count(STATE)) == (code, 1, 1)
    said = capsys.readouterr()
    assert "Merged release pull request #103" in said.out
    assert said.err.startswith(f"release: GitHub merged #103, though gh ended with an error: {LATE}\n")


@pytest.mark.parametrize(
    "answer",
    [("HTTP 503", " (HTTP 503)"), ('{"state":null}', ""), ('{"state":""}', ""), ("{", "")],
    ids=["the read fails", "no state", "an empty one", "no JSON"],
)
def test_ac5_a_merge_call_that_failed_is_not_guessed_about_when_github_does_not_say_what_became_of_it(
    answer: tuple[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    told, why = answer
    gh = FakeGh([pull()], refuse=LATE)
    gh.state = told
    assert (gh.release(), gh.tidied, gh.after) == (1, 0, [])
    assert capsys.readouterr().err == (
        f"release: it is not known whether #103 was merged: gh ended with an error: {LATE}; then gh did not name the "
        f"state of #103{why}; run the same command again to finish it\n"
    )


@pytest.mark.parametrize("measure", ["HTTP 502", [workflow_run(9, HEAD, "failure")]], ids=["not read", "red"])
def test_ac5_a_release_its_measure_holds_starts_no_clean_up(measure: Read) -> None:
    gh = FakeGh([pull()])
    gh.measures = [measure]
    assert (gh.release(), gh.tidied, gh.after) == (1, 0, [])


@pytest.mark.parametrize("code", [0, 1])
def test_ac6_with_no_release_waiting_the_newest_run_on_main_decides(
    code: int, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([])
    gh.runs, gh.tidy_code = [[workflow_run(77, "0" * 40)]], code
    assert (gh.release(), gh.tidied, gh.after) == (code, 1, [[*WHERE, *FIELDS]])
    said = capsys.readouterr()
    assert "No release is waiting" in said.out
    assert said.err == ("release: run the same command again to finish the clean-up.\n" if code else "")


WORDS = "no way into https://user:secret@host.invalid/a nor https://host.invalid/a@b"


@pytest.mark.parametrize(
    "refused", ["GitHub does not show #103 as merged; gh said", "could not read the open pull requests"]
)
def test_the_command_tells_gh_s_words_without_the_credential_an_address_in_them_carries(
    refused: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh([pull()], refuse=WORDS) if "merge" in refused else FakeGh(WORDS)

    def command(call: list[str]) -> subprocess.CompletedProcess[str]:
        return gh(call[1:])

    monkeypatch.setattr(time, "sleep", gh.wait)
    monkeypatch.setattr(node_release, "holds_release", held_by_no_node)
    monkeypatch.setattr(release_merge, "command", command)
    assert release_merge.main() == 1
    told = "no way into https://***@host.invalid/a nor https://host.invalid/a@b"
    said = capsys.readouterr().err
    assert f"{refused}: {told}" in said
    assert "secret" not in said


def test_a_list_of_pull_requests_gh_gives_no_reason_for_is_said_to_be_missing(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gh = FakeGh("")
    assert (gh.release(), gh.tidied, gh.after) == (1, 0, [])
    assert capsys.readouterr().err == (
        "release: gave up after 6 reads of the release pull request, 10 s apart: "
        "could not read the open pull requests: gh gave no list; run the release again\n"
    )


def test_the_command_cleans_up_this_repository_with_none_of_the_caller_s_git_settings(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("GIT_DIR", str(tmp_path / "elsewhere"))
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "1")
    seen: list[tuple[Path, str | None, str | None]] = []

    def tidy(root: Path, gh: Runner) -> int:
        seen.append((root, os.environ.get("GIT_DIR"), os.environ.get("GIT_TERMINAL_PROMPT")))
        assert gh(["pr", "list"]).stdout == "[]"
        return 0

    gh = FakeGh([])

    def command(call: list[str]) -> subprocess.CompletedProcess[str]:
        return gh(call[1:])

    def no_sleep(seconds: float) -> None:
        raise AssertionError(f"the release waited {seconds} s for a run that had ended")

    monkeypatch.setattr(time, "sleep", no_sleep)
    monkeypatch.setattr(night_tidy, "tidy", tidy)
    monkeypatch.setattr(node_release, "holds_release", held_by_no_node)
    monkeypatch.setattr(release_merge, "command", command)
    monkeypatch.setattr(release_merge, "ROOT", tmp_path)
    assert (release_merge.main(), seen) == (0, [(tmp_path, None, "0")])
