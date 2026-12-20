# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A stage of Dev's design work reaches the design repository as its branch and pull request, and merges only green.

GitHub's CLI is the one thing faked: a recorder of each call that answers as GitHub would.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import design_push
import pytest
from gitrepo import run_git, write_file
from test_design_pull import origin_and_clone, push_commit


@pytest.fixture(autouse=True)
def own_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A home folder of the test's own, its global git config naming who commits, and nobody else's settings."""
    (tmp_path / "home").mkdir()
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.delenv("GIT_CONFIG_GLOBAL", raising=False)
    run_git(tmp_path, "config", "--global", "user.name", "Dev")
    run_git(tmp_path, "config", "--global", "user.email", "dev@acme.example")


MESSAGE = "Folded menu: the mark centred\n\n### What changed visually\n- the mark\n\n### Checks run locally\n- all\n"
GREEN = {
    "number": 7,
    "isCrossRepository": False,
    "headRefOid": "HEAD",  # stands for the clone's branch head, put in by `merged`
    "state": "OPEN",
    "mergeable": "MERGEABLE",
    "statusCheckRollup": [{"conclusion": "SUCCESS"}],
}
BRANCH = "dev/menu-mark"


class FakeGh:
    """GitHub's CLI as the tests need it: each call kept, each answered from a table by its first two words."""

    def __init__(self) -> None:
        self.answers: dict[str, tuple[bool, str]] = {}
        self.calls: list[tuple[str, ...]] = []

    def __call__(self, *args: str) -> tuple[bool, str]:
        self.calls.append(args)
        return self.answers.get(" ".join(args[:2]), (False, "unexpected call"))


@dataclass
class Design:
    """The stand-in design repository, its clone, and the fake CLI put in place of the real one."""

    origin: Path
    clone: Path
    gh: FakeGh
    head: str = ""


@pytest.fixture(name="design")
def design_repository(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Design:
    """A design repository and its clone on main, with GitHub's CLI faked and answering nothing yet."""
    origin, clone = origin_and_clone(tmp_path)
    fake = FakeGh()
    monkeypatch.setattr(design_push, "gh", fake)
    return Design(origin, clone, fake)


def on_stage(clone: Path, message: str = MESSAGE) -> None:
    """The clone on `dev/menu-mark` with one commit of the stage, its message as given."""
    run_git(clone, "checkout", "-q", "-b", BRANCH)
    write_file(clone, "project/src/web/web-shell.css", ".mark { align-items: center; }\n")
    run_git(clone, "add", "--all")
    run_git(clone, "commit", "-q", "-m", message)


def pushed(design: Design, capsys: pytest.CaptureFixture[str]) -> tuple[int, str]:
    """The exit code of `push menu-mark` and what it wrote, error first."""
    code = design_push.push(design.clone, "menu-mark")
    out = capsys.readouterr()
    return code, out.err or out.out


def merged(design: Design, view: object, capsys: pytest.CaptureFixture[str]) -> tuple[int, str]:
    """The exit code of `merge menu-mark` when GitHub shows the pull request as `view`, and what it wrote.

    The clone is on its stage first; a `headRefOid` of "HEAD" in the view becomes that stage's commit."""
    on_stage(design.clone)
    run_git(design.clone, "push", "-q", "origin", BRANCH)
    design.head = run_git(design.clone, "rev-parse", "HEAD")
    design.gh.answers["pr view"] = (True, json.dumps(view).replace('"HEAD"', f'"{design.head}"'))
    code = design_push.merge(design.clone, "menu-mark")
    out = capsys.readouterr()
    return code, out.err or out.out


def test_a_stage_is_pushed_to_its_branch_and_its_pull_request_opened_from_its_commit(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    on_stage(design.clone)
    design.gh.answers["pr create"] = (True, "https://github.com/x/pull/7")
    assert pushed(design, capsys) == (
        0,
        f"{BRANCH} is pushed and its pull request is open: https://github.com/x/pull/7\n",
    )
    assert run_git(design.origin, "log", "-1", "--format=%s", BRANCH) == "Folded menu: the mark centred"
    assert design.gh.calls[0][:8] == ("pr", "create", "--base", "main", "--head", BRANCH, "--title", MESSAGE[:29])


def test_a_pull_request_github_would_not_open_is_said(design: Design, capsys: pytest.CaptureFixture[str]) -> None:
    on_stage(design.clone)
    design.gh.answers["pr create"] = (False, "HTTP 403")
    assert pushed(design, capsys) == (
        1,
        "design push: the branch is pushed, but its pull request was not opened: HTTP 403\n",
    )


NOT_UPDATED = "design push: the branch is pushed, but its open pull request's description was not updated"


@pytest.mark.parametrize(
    "case",
    [
        ((True, "https://github.com/x/pull/7"), (0, f"{BRANCH} is pushed and its pull request is open: {BRANCH}\n")),
        ((False, "HTTP 403"), (1, f"{NOT_UPDATED}: HTTP 403\n")),
    ],
)
def test_a_pull_request_already_open_takes_its_title_and_description_from_the_new_last_commit_or_says_why_not(
    design: Design, capsys: pytest.CaptureFixture[str], case: tuple[tuple[bool, str], tuple[int, str]]
) -> None:
    edit, outcome = case
    on_stage(design.clone)
    design.gh.answers["pr create"] = (False, f"a pull request for branch {BRANCH} already exists")
    design.gh.answers["pr edit"] = edit
    assert pushed(design, capsys) == outcome
    assert design.gh.calls[1][:5] == ("pr", "edit", BRANCH, "--title", MESSAGE[:29])
    assert design.gh.calls[1][5] == "--body"


@pytest.mark.parametrize(
    "case",
    [
        ("main", "is not on dev/menu-mark"),
        ("dirty", "holds changes not committed on dev/menu-mark"),
        ("no sections", "has no «What changed visually» section"),
        ("behind", "is not built on the origin's main"),
    ],
)
def test_a_stage_that_is_not_ready_is_refused_and_nothing_is_pushed(
    design: Design, capsys: pytest.CaptureFixture[str], case: tuple[str, str]
) -> None:
    setup, why = case
    if setup != "main":
        on_stage(design.clone, "no sections" if setup == "no sections" else MESSAGE)
    if setup == "dirty":
        write_file(design.clone, "notes.txt", "x\n")
    if setup == "behind":
        push_commit(design.origin, "main", "design moved on")
    code, text = pushed(design, capsys)
    assert (code, why in text, design.gh.calls) == (1, True, [])
    assert BRANCH not in run_git(design.origin, "branch", "--list")


def test_a_branch_the_origin_refuses_is_said_and_no_pull_request_is_opened(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    on_stage(design.clone)
    push_commit(design.origin, BRANCH, "someone else's")
    code, text = pushed(design, capsys)
    assert (code, "git push failed" in text, design.gh.calls) == (1, True, [])


def test_a_green_pull_request_is_merged_its_branch_deleted_and_the_clone_put_back_on_main(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    design.gh.answers["pr merge"] = (True, "")
    expected = f"{BRANCH} is merged into the design repository's main, and the clone is back on main.\n"
    assert merged(design, GREEN, capsys) == (0, expected)
    assert design.gh.calls[-1] == ("pr", "merge", "7", "--merge", "--match-head-commit", design.head)
    assert BRANCH not in run_git(design.origin, "branch", "--list")
    assert run_git(design.clone, "symbolic-ref", "--short", "HEAD") == "main"


def test_a_check_cancelled_by_a_newer_run_of_it_that_passed_does_not_hold_the_merge(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    design.gh.answers["pr merge"] = (True, "")
    runs = [
        {"name": "a11y", "startedAt": "2026-12-19T21:48:00Z", "conclusion": "CANCELLED"},
        {"name": "a11y", "startedAt": "2026-12-19T21:55:00Z", "conclusion": "SUCCESS"},
    ]
    expected = f"{BRANCH} is merged into the design repository's main, and the clone is back on main.\n"
    assert merged(design, {**GREEN, "statusCheckRollup": runs}, capsys) == (0, expected)


@pytest.mark.parametrize(
    "case",
    [
        ({**GREEN, "state": "MERGED"}, "no open pull request"),
        ([GREEN], "not one of the design repository's own branches"),
        ({**GREEN, "isCrossRepository": True}, "not one of the design repository's own branches"),
        ({**GREEN, "headRefOid": "0" * 40}, "the pull request's head is not the clone's branch as it is"),
        ({**GREEN, "mergeable": "CONFLICTING"}, "not mergeable (CONFLICTING)"),
        ({**GREEN, "mergeable": "UNKNOWN"}, "has not worked out yet whether it merges"),
        ({**GREEN, "statusCheckRollup": []}, "no check has reported yet"),
        ({**GREEN, "statusCheckRollup": "none"}, "no check has reported yet"),
        ({**GREEN, "statusCheckRollup": [{"conclusion": "SUCCESS"}, {"conclusion": None}]}, "(running)"),
        ({**GREEN, "statusCheckRollup": [{"conclusion": "FAILURE"}]}, "(FAILURE)"),
        ({**GREEN, "statusCheckRollup": [{"state": "PENDING"}]}, "(PENDING)"),
        (
            {
                **GREEN,
                "statusCheckRollup": [
                    {"name": "a11y", "startedAt": "2026-12-19T21:50:00Z", "conclusion": "SUCCESS"},
                    {"name": "a11y", "startedAt": "2026-12-19T21:55:00Z", "conclusion": "FAILURE"},
                ],
            },
            "(FAILURE)",
        ),
    ],
)
def test_a_pull_request_not_open_mergeable_and_green_is_not_merged(
    design: Design, capsys: pytest.CaptureFixture[str], case: tuple[object, str]
) -> None:
    view, why = case
    design.gh.answers["pr merge"] = (True, "")
    code, text = merged(design, view, capsys)
    assert (code, why in text, [call[:2] for call in design.gh.calls]) == (1, True, [("pr", "view")])


def test_a_merge_github_refuses_is_said_and_the_clone_is_left_as_it_was(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    design.gh.answers["pr merge"] = (False, "base branch policy")
    assert merged(design, GREEN, capsys) == (1, "design merge: gh pr merge failed: base branch policy\n")
    assert run_git(design.clone, "symbolic-ref", "--short", "HEAD") == BRANCH


def test_a_stage_the_clone_does_not_hold_is_not_merged_and_github_is_not_asked(
    design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    assert design_push.merge(design.clone, "menu-mark") == 1
    assert (capsys.readouterr().err, design.gh.calls) == (f"design merge: the clone has no branch {BRANCH}\n", [])


def test_a_folder_that_is_no_clone_of_the_design_repository_is_left_alone(
    tmp_path: Path, design: Design, capsys: pytest.CaptureFixture[str]
) -> None:
    codes = [design_push.push(tmp_path / "none", "x"), design_push.merge(tmp_path / "none", "x")]
    assert (codes, design.gh.calls) == ([1, 1], [])
    assert "no clone of the design repository" in capsys.readouterr().err


@pytest.mark.parametrize("argv", [[], ["push"], ["pull", "x"], ["push", "Menu Mark"], ["push", "../x"]])
def test_a_command_line_other_than_push_or_merge_and_a_topic_is_refused(
    argv: list[str], capsys: pytest.CaptureFixture[str]
) -> None:
    assert design_push.main(argv) == 2
    assert "usage: design_push.py push|merge <topic>" in capsys.readouterr().err


def test_the_command_line_runs_on_the_designer_s_clone(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[Path, str]] = []

    def merge(clone: Path, topic: str) -> int:
        seen.append((clone, topic))
        return 0

    monkeypatch.setattr(design_push, "clone_path", lambda: tmp_path)
    monkeypatch.setattr(design_push, "merge", merge)
    assert design_push.main(["merge", "menu-mark"]) == 0
    assert seen == [(tmp_path, "menu-mark")]


def test_github_s_cli_is_asked_about_the_design_repository_and_its_answer_or_error_comes_back(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    bin_dir = tmp_path / "bin"
    tool = write_file(bin_dir, "gh", '#!/bin/sh\n[ "$1" = fail ] && { echo refused >&2; exit 1; }\necho "$@"\n')
    tool.chmod(0o755)
    monkeypatch.setenv("PATH", f"{bin_dir}:/usr/bin:/bin")
    assert design_push.gh("pr", "view") == (True, "pr view --repo CodeStreamly/Vikha-design")
    assert design_push.gh("fail") == (False, "refused")
