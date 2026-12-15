"""Deletes and moves: what git cannot bring back is put to the owner (`ask`); what may never go is refused."""

from __future__ import annotations

import io
import json
import os
import subprocess
from collections.abc import Iterator
from pathlib import Path

import pytest
import shell_deletes
import shell_guard as guard
from hookcalls import call, output_of, reason_of
from repo import ROOT
from shell_globs import Unlisted


def asked(command: str, cwd: Path = ROOT) -> str:
    """The reason of an ask answer; fails the test when the answer is no ask."""
    output = output_of(guard.decide({**call("Bash", command=command), "cwd": str(cwd)}))
    assert output["permissionDecision"] == "ask"
    return str(output["permissionDecisionReason"])


def denied(command: str) -> str:
    return reason_of(guard.decide(call("Bash", command=command)))


def passes(command: str) -> bool:
    return guard.decide(call("Bash", command=command)) is None


@pytest.fixture(name="loose_file")
def a_loose_file() -> Iterator[str]:
    """A file inside the repository that git does not track, for the length of the test."""
    name = f"loose-probe-{os.getpid()}.txt"
    (ROOT / name).write_text("x\n")
    try:
        yield name
    finally:
        (ROOT / name).unlink()


def test_a_delete_outside_the_repository_asks_and_names_the_file(tmp_path: Path) -> None:
    (tmp_path / "a.log").write_text("x")
    assert f"`{tmp_path.resolve()}/a.log` (outside the repository)" in asked(f"rm {tmp_path}/a.log")
    assert "(outside the repository)" in asked(f"find {tmp_path} -name '*.log' -delete")
    assert "(outside the repository)" in asked(f"rm -f {tmp_path}/*.log")  # a glob outside: never walked, asked
    assert "(outside the repository)" in asked(f"sudo rm -rf {tmp_path}")
    assert passes(f"rm -f {tmp_path}/never-there.txt")  # nothing there, nothing lost


def test_a_move_out_of_the_repository_asks(tmp_path: Path) -> None:
    assert f"`{tmp_path.resolve()}/x.md` (outside the repository)" in asked(f"mv README.md {tmp_path}/x.md")
    (tmp_path / "in.txt").write_text("x")
    assert "(outside the repository)" in asked(f"mv {tmp_path}/in.txt {tmp_path}/out.txt")


def test_a_delete_of_an_untracked_file_asks_and_a_tracked_one_passes(loose_file: str) -> None:
    assert f"(not tracked by git: {loose_file})" in asked(f"rm {loose_file}")
    assert f"not tracked by git: {loose_file}" in asked("rm -f loose-probe-*.txt")  # git matches the glob
    assert passes("rm README.md")  # git has it
    assert passes(f"mv {loose_file} _to_delete/")  # a move that stays inside loses nothing
    assert f"(not tracked by git: {loose_file})" in asked(f"mv README.md {loose_file}")  # it would be overwritten


def test_git_clean_asks_unless_it_only_shows(loose_file: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(shell_deletes, "SHOWN", 10_000)  # every name, so the one this test made is among them
    # scoped to the test's own file: a whole-tree clean also meets whatever else is untracked, a guard among them
    assert loose_file in asked(f"git clean -fd {loose_file}")
    assert ".venv/" not in asked(f"git clean -fd {loose_file} .venv")  # what git ignores stays: not named
    assert ".venv/" in asked("git clean -fdx .venv")  # with `-x` the ignored files go too
    assert passes("git clean -n")
    assert "the hook cannot read" in denied("git -C /tmp clean -fd")


@pytest.mark.parametrize(
    ("command", "why"),
    [
        ("rm -rf /srv/other-repo/.git", "a git repository's own folder"),  # this copy's own: the test below
        ("rm -rf .git", "`.git`"),  # in the main copy the green record inside it is named first; refused either way
        ("rm -rf .git/hooks", ".git/hooks`"),  # like `.git`: the main copy names it a protected file first
        ("rm -rf ~", "holds the repository"),
        ("rm -rf /", "holds the repository"),
        ("rm -rf ..", "holds the repository"),
        ("rm -rf ~/*", "matches"),  # a glob that reaches a folder holding the repository
        ("rm -rf .gi?", "matches"),
        ('rm -rf "$dir"', "the hook cannot read"),
        ("rm `cat list`", "the hook cannot read"),
        ("rm /tmp/{a..c}.log", "the hook cannot spell out"),
        ("ls /tmp | xargs rm", "the hook cannot read"),
        ("find /tmp -name x -exec rm {} ;", "the hook cannot read"),
    ],
)
def test_what_may_never_go_is_refused_even_with_a_yes(command: str, why: str) -> None:
    assert why in denied(command)


def test_a_protected_file_is_still_refused_as_a_write() -> None:
    assert "writes `scripts/quality.sh`" in denied("rm scripts/quality.sh")
    assert "only the owner" in denied("rm .claude/approved-weakenings.json")


def test_git_that_cannot_answer_is_refused(monkeypatch: pytest.MonkeyPatch, loose_file: str, tmp_path: Path) -> None:
    outside = shell_deletes.untracked(f"{tmp_path}/x", str(tmp_path))  # no repository there
    assert isinstance(outside, Unlisted)
    assert "not a git repository" in outside.why
    monkeypatch.setattr(shell_deletes, "GIT_SECONDS", 0)
    assert "git cannot say what it holds" in denied(f"rm {loose_file}")


def test_the_hook_answers_ask_as_claude_code_reads_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "old.log").write_text("x")
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(call("Bash", command=f"rm {tmp_path}/old.log"))))
    assert guard.main(["shell_guard.py", "hook"]) == 0
    output = output_of(capsys.readouterr().out)
    assert output["hookEventName"] == "PreToolUse"
    assert output["permissionDecision"] == "ask"
    assert (
        output["permissionDecisionReason"]
        == f"Delete or move what git cannot bring back? `{tmp_path.resolve()}/old.log` (outside the repository)."
    )


@pytest.fixture(name="secret_folder")
def a_folder_with_a_secret() -> Iterator[str]:
    """A folder git does not track, holding a `.env` (which git ignores), for the length of the test. One left by a run
    that was stopped before its cleanup is taken away first, so it never stays in the repository."""
    for left in ROOT.glob("loose-secret-*"):
        for child in (left / ".env", left / "notes.txt"):
            child.unlink(missing_ok=True)
        left.rmdir()
    name = f"loose-secret-{os.getpid()}"
    (ROOT / name).mkdir()
    (ROOT / name / ".env").write_text("TOKEN=x\n")
    (ROOT / name / "notes.txt").write_text("x\n")
    try:
        yield name
    finally:
        (ROOT / name / ".env").unlink()
        (ROOT / name / "notes.txt").unlink()
        (ROOT / name).rmdir()


def test_a_delete_that_takes_a_secret_or_an_owner_file_is_refused(secret_folder: str) -> None:
    assert f"{secret_folder}/.env" in denied(f"rm -rf {secret_folder}")
    assert f"{secret_folder}/.env" in denied("git clean -fdx")
    assert f"{secret_folder}/.env" in denied("git clean -fdX")
    assert f"{secret_folder}/.env" in denied("git clean -fdxe x")  # `-x` in the cluster that carries `-e`
    assert f"{secret_folder}/.env" in denied("git clean -fXe x")


def test_git_pathspec_magic_is_a_target_the_hook_cannot_read() -> None:
    assert "the hook cannot read" in denied("git clean -fdX :/.venv")
    assert "the hook cannot read" in denied("git clean -fdX ':(top).venv'")


def test_the_names_not_shown_are_counted(loose_file: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(shell_deletes, "SHOWN", 0)
    assert f"`{ROOT.resolve()}/{loose_file}` (not tracked by git: and 1 more)" in asked(f"rm {loose_file}")


def test_a_dependency_folder_asks_though_its_packages_have_a_package_json() -> None:
    assert "node_modules/" in asked("rm -rf apps/gantt/web/node_modules")


def test_git_clean_that_keeps_an_ignored_file_back_in_takes_it(secret_folder: str) -> None:
    assert f"{secret_folder}/.env" in denied("git clean -fd -e '!.env'")
    assert f"{secret_folder}/.env" in denied("git clean -fd --exclude='!*.env'")
    assert f"{secret_folder}/.env" in denied(f"git clean -fd -e!.env {secret_folder}")
    assert f"{secret_folder}/.env" in denied("git clean -fde '!.env'")  # `-e` inside a cluster
    assert f"{secret_folder}/.env" in denied("git clean -fd --excl='!.env'")  # any unique prefix of `--exclude`
    assert f"{secret_folder}/.env" in denied("git clean -fd --exclu '!.env'")


def test_a_secret_outside_the_repository_is_never_deleted(tmp_path: Path) -> None:
    (tmp_path / ".env").write_text("TOKEN=x\n")
    assert shell_deletes.judged(f"{tmp_path}/.env", "delete", str(ROOT)) == ("deny", f"`{tmp_path}/.env` (a secret)")


def test_a_worktree_judges_the_main_copy_as_the_repository(tmp_path: Path) -> None:
    main = tmp_path / "main"
    worktree = main / ".claude/worktrees/w"
    worktree.mkdir(parents=True)
    (main / ".gitignore").write_text(".env\n.claude/worktrees/\n")
    (main / "apps").mkdir()
    (main / "apps/.env").write_text("TOKEN=x\n")
    git = ["git", "-C", str(main), "-c", "user.email=dana@acme.example", "-c", "user.name=Dana"]
    for words in (["init", "-q"], ["add", ".gitignore"], ["commit", "-qm", "start"]):
        subprocess.run([*git, *words], check=True)
    assert shell_deletes.judged(f"{main}/apps", "delete", str(worktree)) == (
        "deny",
        f"`{main}/apps` (holds what no agent deletes: apps/.env)",
    )
