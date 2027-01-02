# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The tests of the checks start git itself, not the launcher a Mac has in its place, and the same git either way."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from gitrepo import own_git_first, run_git
from repo import ROOT
from shellstubs import install


def test_every_test_finds_git_in_git_s_own_folder_once_on_the_path() -> None:
    folder = run_git(ROOT, "--exec-path")
    assert shutil.which("git") == f"{folder}/git"
    assert os.environ["PATH"].split(os.pathsep).count(folder) == 1


def test_it_is_the_git_the_path_named_before() -> None:
    before = os.environ["PATH"].partition(os.pathsep)[2]
    gits = [str(shutil.which("git", path=path)) for path in (before, own_git_first(before))]
    told = [subprocess.run([git, "--version"], capture_output=True, check=True).stdout for git in gits]
    assert gits[0] != gits[1]
    assert told[0] == told[1]


@pytest.mark.parametrize("answer", ["echo {folder}", "echo {folder}/none", "exit 1"])
def test_where_git_has_no_such_folder_the_path_stays_as_it_was(tmp_path: Path, answer: str) -> None:
    script = answer.format(folder=tmp_path / "empty")
    path = install(tmp_path, {"git": f"#!/bin/sh\n{script}\n"})["PATH"]
    (tmp_path / "empty").mkdir()
    assert own_git_first(path) == path
