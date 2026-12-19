# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Dev's threads reach the design repository's main by one command, and nothing else of the clone does."""

from __future__ import annotations

from pathlib import Path

import dialog_push
import pytest
from gitrepo import run_git, write_file
from test_design_pull import GITHUB, origin_and_clone, push_commit

THREAD = "project/dialogs/ask-2026-12-19-dialogs-in-git.json"
BODY = '{"status": "open", "awaiting": "design", "title": "t", "messages": []}\n'


@pytest.fixture(autouse=True)
def own_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A home folder of the test's own, its global git config naming who commits, and nobody else's settings."""
    (tmp_path / "home").mkdir()
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.delenv("GIT_CONFIG_GLOBAL", raising=False)
    run_git(tmp_path, "config", "--global", "user.name", "Dev")
    run_git(tmp_path, "config", "--global", "user.email", "dev@acme.example")


def refuse_main(origin: Path) -> None:
    """The origin refuses every push to main, as the design repository's ruleset may."""
    hook = write_file(origin, "hooks/pre-receive", '#!/bin/sh\ngrep -q " refs/heads/main$" && exit 1\nexit 0\n')
    hook.chmod(0o755)


def refused(clone: Path, capsys: pytest.CaptureFixture[str]) -> str:
    """What the push said when it refused (exit 1); empty when it did not refuse."""
    code = dialog_push.send(clone)
    err = capsys.readouterr().err
    return err if code == 1 else ""


def design_writes_the_thread(origin: Path) -> None:
    """Design commits its own text of the thread's file to the origin's main from a clone of its own."""
    other = origin.parent / "design"
    run_git(origin.parent, "clone", "-q", str(origin), str(other))
    write_file(other, THREAD, "design's\n")
    run_git(other, "add", "--all")
    run_git(other, "commit", "-q", "-m", "design")
    run_git(other, "push", "-q", "origin", "main")


def with_main(tmp_path: Path) -> tuple[Path, Path, str]:
    """The origin, its clone, and the commit the origin's main is at before the test pushes anything."""
    origin, clone = origin_and_clone(tmp_path)
    return origin, clone, run_git(origin, "rev-parse", "main")


def left_behind(_clone: Path) -> str | None:
    """Stands for the catch-up before the commit, so the clone stays behind its origin as if main moved after it."""
    return None


def on_origin(origin: Path, ref: str, path: str = THREAD) -> str:
    """The file as the origin's ref holds it."""
    return run_git(origin, "show", f"{ref}:{path}")


def test_a_new_thread_is_committed_and_pushed_to_main(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    assert on_origin(origin, "main") == BODY.strip()
    assert run_git(origin, "log", "-1", "--format=%s", "main") == "Dev: ask-2026-12-19-dialogs-in-git.json"
    assert "on main of the design repository" in capsys.readouterr().out


def test_a_message_added_to_an_open_thread_is_pushed(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    answered = BODY.replace("[]", '[{"from": "Dev"}]')
    write_file(clone, THREAD, answered)
    assert dialog_push.send(clone) == 0
    assert on_origin(origin, "main") == answered.strip()


def test_a_clone_behind_its_origin_catches_up_before_the_thread_is_committed(tmp_path: Path) -> None:
    origin, clone = origin_and_clone(tmp_path)
    theirs = push_commit(origin, "main", "design's work")
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    assert run_git(origin, "rev-parse", "main~1") == theirs


def test_when_main_moved_between_the_fetch_and_the_push_the_thread_is_rebased_onto_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    origin, clone = origin_and_clone(tmp_path)
    theirs = push_commit(origin, "main", "design's work")
    monkeypatch.setattr(dialog_push, "unshared", left_behind)
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    assert run_git(origin, "rev-parse", "main~1") == theirs
    assert on_origin(origin, "main") == BODY.strip()


def test_when_main_refuses_the_thread_goes_to_its_own_branch_and_main_stays_the_origin_s(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    origin, clone = origin_and_clone(tmp_path)
    refuse_main(origin)
    before = run_git(origin, "rev-parse", "main")
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    assert on_origin(origin, "dev/dialogs-in-git") == BODY.strip()
    assert [run_git(origin, "rev-parse", "main"), run_git(clone, "rev-parse", "main")] == [before, before]
    assert "on the branch dev/dialogs-in-git" in capsys.readouterr().out


def test_when_the_branch_is_refused_too_it_says_so(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    write_file(origin, "hooks/pre-receive", "#!/bin/sh\nexit 1\n").chmod(0o755)
    write_file(clone, THREAD, BODY)
    assert "main refused" in refused(clone, capsys)


def test_a_thread_design_changed_meanwhile_is_not_forced(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    origin, clone = origin_and_clone(tmp_path)
    monkeypatch.setattr(dialog_push, "unshared", left_behind)
    design_writes_the_thread(origin)
    write_file(clone, THREAD, BODY)
    said = refused(clone, capsys)
    assert on_origin(origin, "main") == "design's"
    assert "the rebase failed" in said
    assert run_git(clone, "status", "--porcelain") == ""


@pytest.mark.parametrize(
    "path",
    [
        "bundle.js",
        "project/dialogs/README.json",
        "project/dialogs/canvas-2026-12-19-drop.json",
        "project/dialogs/archive/ask-2026-12-19-old.json",
        "project/dialogs/ask-2026-12-19-Upper.json",
    ],
)
def test_any_change_but_dev_s_threads_stops_the_push(
    tmp_path: Path, path: str, capsys: pytest.CaptureFixture[str]
) -> None:
    origin, clone, before = with_main(tmp_path)
    write_file(clone, THREAD, BODY)
    write_file(clone, path, BODY)
    said = refused(clone, capsys)
    assert run_git(origin, "rev-parse", "main") == before
    assert f"and {path} is not one" in said


def test_a_deleted_thread_is_not_pushed(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _, clone = origin_and_clone(tmp_path)
    write_file(clone, THREAD, BODY)
    assert dialog_push.send(clone) == 0
    (clone / THREAD).unlink()
    assert f"and {THREAD} is not one (D)" in refused(clone, capsys)


@pytest.mark.parametrize("body", ["not json", "[]", '{"messages": "none"}'])
def test_a_file_that_is_not_a_thread_is_not_pushed(
    tmp_path: Path, body: str, capsys: pytest.CaptureFixture[str]
) -> None:
    _, clone = origin_and_clone(tmp_path)
    write_file(clone, THREAD, body)
    assert f"{THREAD} is not a thread" in refused(clone, capsys)


def test_a_clone_off_main_is_left_alone(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _, clone = origin_and_clone(tmp_path)
    run_git(clone, "checkout", "-q", "-b", "elsewhere")
    write_file(clone, THREAD, BODY)
    assert "is not on main" in refused(clone, capsys)


def test_a_clone_of_another_repository_is_never_pushed(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _, clone = origin_and_clone(tmp_path, "https://github.com/someone/Vikha-design.git")
    write_file(clone, THREAD, BODY)
    assert "is not the design repository" in refused(clone, capsys)


def test_with_no_thread_changed_nothing_is_pushed(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone, before = with_main(tmp_path)
    assert dialog_push.send(clone) == 0
    assert run_git(origin, "rev-parse", "main") == before
    assert "no thread of Dev's to push" in capsys.readouterr().out


def test_a_commit_git_refuses_is_reported(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _, clone = origin_and_clone(tmp_path)
    run_git(tmp_path, "config", "--global", "--unset", "user.email")
    run_git(tmp_path, "config", "--global", "user.useConfigOnly", "true")
    write_file(clone, THREAD, BODY)
    assert "git commit failed" in refused(clone, capsys)


def test_a_clone_with_a_commit_of_its_own_pushes_nothing(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone, before = with_main(tmp_path)
    write_file(clone, "bundle.js", "not Dev's")
    run_git(clone, "add", "--all")
    run_git(clone, "commit", "-q", "-m", "a local commit")
    write_file(clone, THREAD, BODY)
    said = refused(clone, capsys)
    assert run_git(origin, "rev-parse", "main") == before
    assert "cannot come up to its origin's main" in said


def test_a_thread_design_wrote_before_the_catch_up_stops_it(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    design_writes_the_thread(origin)
    write_file(clone, THREAD, BODY)
    assert "a file changed there" in refused(clone, capsys)


def test_an_origin_out_of_reach_stops_before_any_commit(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    origin, clone = origin_and_clone(tmp_path)
    run_git(tmp_path, "config", "--global", "--unset-all", f"url.{origin}.insteadOf")
    run_git(tmp_path, "config", "--global", f"url.{tmp_path / 'gone.git'}.insteadOf", GITHUB)
    write_file(clone, THREAD, BODY)
    assert "git fetch failed" in refused(clone, capsys)
    assert run_git(clone, "status", "--porcelain", "--untracked-files=all") == f"?? {THREAD}"


def test_just_before_a_push_a_commit_beyond_dev_s_threads_is_refused(tmp_path: Path) -> None:
    _, clone = origin_and_clone(tmp_path)
    write_file(clone, "bundle.js", "slipped in")
    run_git(clone, "add", "--all")
    run_git(clone, "commit", "-q", "-m", "slipped in")
    assert dialog_push.to(clone, "main") == (
        False,
        "the commit to push changes bundle.js, which is not a thread of Dev's",
    )


def test_just_before_a_push_a_config_that_could_run_a_program_is_refused(tmp_path: Path) -> None:
    _, clone = origin_and_clone(tmp_path)
    run_git(clone, "config", "core.sshCommand", "touch ran")
    done, said = dialog_push.to(clone, "main")
    assert [done, "its config sets core.sshcommand" in said] == [False, True]


def test_main_pushes_from_the_clone_the_rules_name(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    origin, clone = origin_and_clone(tmp_path)
    write_file(clone, THREAD, BODY)
    monkeypatch.setattr(dialog_push, "clone_path", lambda: clone)
    assert dialog_push.main() == 0
    assert on_origin(origin, "main") == BODY.strip()
