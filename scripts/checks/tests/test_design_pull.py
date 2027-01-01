# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The designer's clone is brought up to its origin by one command, and only a clone of the design repository is."""

from __future__ import annotations

from pathlib import Path

import design_pull
import pytest
from gitrepo import new_repo, run_git, write_file
from programs import another_repository, held_inside

GITHUB = "https://github.com/CodeStreamly/Vikha-design.git"


@pytest.fixture(autouse=True)
def own_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A home folder of the test's own, so its global git config is the test's and nobody else's."""
    (tmp_path / "home").mkdir()
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.delenv("GIT_CONFIG_GLOBAL", raising=False)


def origin_and_clone(tmp_path: Path, url: str = GITHUB) -> tuple[Path, Path]:
    """A repository standing for the design repository, and a clone of it whose origin is named by `url`.

    Git reaches the stand-in through `url.<path>.insteadOf` in the home's global config, as the owner's own settings
    would be, so the clone's local config holds only what a fresh clone holds."""
    work = new_repo(tmp_path / "work")
    origin = tmp_path / "origin.git"
    run_git(tmp_path, "clone", "-q", "--bare", str(work), str(origin))
    clone = tmp_path / "Vikha-Design"
    run_git(tmp_path, "clone", "-q", str(origin), str(clone))
    run_git(clone, "remote", "set-url", "origin", url)
    run_git(tmp_path, "config", "--global", f"url.{origin}.insteadOf", url)
    return origin, clone


def push_commit(origin: Path, branch: str, text: str) -> str:
    """A commit made in another clone beside the origin and pushed to the origin's branch; its hash."""
    other = origin.parent / f"other-{branch.replace('/', '-')}"
    if not other.exists():
        run_git(origin.parent, "clone", "-q", str(origin), str(other))
        run_git(other, "checkout", "-q", "-B", branch)
    write_file(other, "bundle.js", text)
    run_git(other, "add", "--all")
    run_git(other, "commit", "-q", "-m", text)
    run_git(other, "push", "-q", "origin", branch)
    return run_git(other, "rev-parse", "HEAD")


def test_the_clone_takes_what_the_origin_gained(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "new version")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == head
    assert (clone / "bundle.js").read_text() == "new version"
    assert f"at {head[:12]}" in capsys.readouterr().out


def test_a_branch_the_designer_has_not_merged_yet_is_fetched_too(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "claude/thread", "on a branch")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "origin/claude/thread") == head


def test_a_clone_already_current_is_left_as_it_is(tmp_path: Path) -> None:
    _, clone = origin_and_clone(tmp_path)
    before = run_git(clone, "rev-parse", "HEAD")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == before


def test_a_missing_clone_is_refused_with_its_path(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert design_pull.pull(tmp_path / "nowhere") == 1
    assert f"no clone of the design repository at {tmp_path / 'nowhere'}" in capsys.readouterr().err


@pytest.mark.parametrize(
    "url",
    [
        "https://github.com/someone/Vikha-design.git",
        "https://example.com/CodeStreamly/Vikha-design.git",
        "ext::sh -c touch% /tmp/x",
    ],
)
def test_a_clone_of_another_repository_is_not_touched(
    tmp_path: Path, url: str, capsys: pytest.CaptureFixture[str]
) -> None:
    origin, clone = origin_and_clone(tmp_path, url)
    before = run_git(clone, "rev-parse", "HEAD")
    push_commit(origin, "main", "not design")
    assert design_pull.pull(clone) == 1
    assert run_git(clone, "rev-parse", "HEAD") == before
    assert "is not the design repository" in capsys.readouterr().err


@pytest.mark.parametrize(
    "url",
    ["https://github.com/CodeStreamly/Vikha-design", "git@github.com:CodeStreamly/Vikha-design.git"],
)
def test_every_way_of_writing_the_design_repository_is_accepted(tmp_path: Path, url: str) -> None:
    origin, clone = origin_and_clone(tmp_path, url)
    head = push_commit(origin, "main", "by another address")
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == head


@pytest.mark.parametrize(
    "setting",
    [("core.sshCommand", "touch ran"), ("credential.helper", "!touch ran"), ("include.path", "other.gitconfig")],
)
def test_a_clone_whose_config_could_run_a_program_is_not_fetched(
    tmp_path: Path, setting: tuple[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    key, value = setting
    origin, clone = origin_and_clone(tmp_path)
    before = run_git(clone, "rev-parse", "HEAD")
    push_commit(origin, "main", "not taken")
    run_git(clone, "config", key, value)
    assert design_pull.pull(clone) == 1
    assert run_git(clone, "rev-parse", "HEAD") == before
    assert f"its config sets {key.lower()}, which is not a plain clone's" in capsys.readouterr().err


def test_git_settings_of_the_caller_s_environment_never_reach_git(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "taken in spite of GIT_DIR")
    monkeypatch.setenv("GIT_DIR", str(tmp_path / "elsewhere"))
    assert design_pull.pull(clone) == 0
    assert run_git(clone, "rev-parse", "HEAD") == head


def test_the_clone_s_hooks_never_run_outside_the_sandbox(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    push_commit(origin, "main", "with a hook waiting")
    ran = tmp_path / "hook-ran"
    hook = write_file(clone, ".git/hooks/post-merge", f"#!/bin/sh\ntouch {ran}\n")
    hook.chmod(0o755)
    assert design_pull.pull(clone) == 0
    assert not ran.exists()


@pytest.mark.parametrize("named", [("core.hooksPath", ".githooks"), ("vikha.person", "pm-1")])
def test_a_clone_that_names_its_hooks_folder_or_its_person_is_fetched_and_runs_no_hook(
    tmp_path: Path, named: tuple[str, str]
) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "with the design's own hooks")
    ran = tmp_path / "hook-ran"
    for name in ("post-merge", "reference-transaction"):
        write_file(clone, f".githooks/{name}", f"#!/bin/sh\ntouch {ran}\n").chmod(0o755)
    run_git(clone, "config", *named)
    assert design_pull.pull(clone) == 0
    assert not ran.exists()
    assert run_git(clone, "rev-parse", "HEAD") == head


def test_a_clone_with_its_own_commit_is_not_merged(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    push_commit(origin, "main", "theirs")
    write_file(clone, "local.txt", "mine")
    run_git(clone, "add", "--all")
    run_git(clone, "commit", "-q", "-m", "mine")
    mine = run_git(clone, "rev-parse", "HEAD")
    assert design_pull.pull(clone) == 1
    assert run_git(clone, "rev-parse", "HEAD") == mine
    assert "design pull: git pull --ff-only failed" in capsys.readouterr().err


def test_the_clone_is_the_folder_the_rules_name_whatever_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VIKHA_DESIGN_CLONE", "/somewhere/else")
    assert design_pull.clone_path() == Path.home() / "Projects/CodeStreamly/Vikha-Design"


def test_main_pulls_the_clone_the_rules_name(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "from main()")
    monkeypatch.setattr(design_pull, "clone_path", lambda: clone)
    assert design_pull.main() == 0
    assert run_git(clone, "rev-parse", "HEAD") == head


def test_the_clone_is_fetched_without_another_repository_it_holds(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    head = push_commit(origin, "main", "new version")
    ran = held_inside(clone, tmp_path)
    assert (design_pull.pull(clone), ran.exists()) == (0, False)
    assert run_git(clone, "rev-parse", "HEAD") == head


def test_the_clone_s_own_config_is_read_whatever_its_git_folder_names(tmp_path: Path) -> None:
    _, clone = origin_and_clone(tmp_path)
    other, _ = another_repository(tmp_path)
    write_file(clone, ".git/commondir", f"{other}/.git\n")
    found, _ = design_pull.git(clone, "config", "--get", "remote.origin.uploadpack")
    assert found is False


@pytest.mark.parametrize("pointer", [".git/commondir", ".git"])
def test_a_clone_whose_git_folder_names_another_is_left_alone(
    tmp_path: Path, pointer: str, capsys: pytest.CaptureFixture[str]
) -> None:
    _, clone = origin_and_clone(tmp_path)
    other, ran = another_repository(tmp_path)
    if pointer == ".git":
        (clone / ".git").rename(tmp_path / "moved")
    write_file(clone, pointer, f"{'gitdir: ' if pointer == '.git' else ''}{other}/.git\n")
    assert (design_pull.pull(clone), ran.exists()) == (1, False)
    assert capsys.readouterr().err == f"design pull: {clone} is left alone: its git folder names another one\n"
