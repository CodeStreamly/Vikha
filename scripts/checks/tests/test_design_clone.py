# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commands that push, merge and take a design version work in the designer's clone alone: another repository the
clone holds is neither looked into nor fetched with it."""

from __future__ import annotations

from pathlib import Path

import design_push
import design_release
import pytest
import test_design_pull
from gitrepo import run_git
from programs import held_inside
from test_design_pull import origin_and_clone

own_home = test_design_pull.own_home
BRANCH = "dev/menu-mark"
TAG = "v2026.12.19"


def stage_that_holds_another(tmp_path: Path) -> tuple[Path, Path]:
    """The clone on its stage, whose commit holds another repository; the file that one's program leaves."""
    _, clone = origin_and_clone(tmp_path)
    run_git(clone, "checkout", "-q", "-b", BRANCH)
    ran = held_inside(clone, tmp_path)
    run_git(clone, "add", ".gitmodules")
    run_git(clone, "commit", "-q", "-m", "Menu: the mark")
    ran.unlink(missing_ok=True)  # the commit above looked into it, as a person's own git does
    return clone, ran


def no_reason(_clone: Path, _branch: str) -> None:
    """No reason not to put the clone back: its pull request is merged."""


def downloaded(*_args: str) -> tuple[bool, str]:
    return True, ""


def test_a_stage_is_found_ready_without_looking_into_the_other_repository(tmp_path: Path) -> None:
    clone, ran = stage_that_holds_another(tmp_path)
    assert (design_push.unready(clone, BRANCH), ran.exists()) == (None, False)


def test_the_clone_goes_back_to_main_without_fetching_the_other_repository(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, clone = origin_and_clone(tmp_path)
    run_git(clone, "checkout", "-q", "-b", BRANCH)
    ran = held_inside(clone, tmp_path)  # not committed, so it goes along to main
    monkeypatch.setattr(design_push, "merged_one", no_reason)
    assert (design_push.merge(clone, "menu-mark"), ran.exists()) == (0, False)
    assert run_git(clone, "branch", "--show-current") == "main"


def test_a_version_s_tag_is_fetched_without_the_other_repository(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clone, ran = stage_that_holds_another(tmp_path)
    run_git(tmp_path / "origin.git", "tag", TAG)
    monkeypatch.setattr(design_release, "gh", downloaded)
    tagged = run_git(tmp_path / "origin.git", "rev-parse", "HEAD")
    assert (design_release.downloaded(TAG, clone, tmp_path), ran.exists()) == ((True, tagged), False)
