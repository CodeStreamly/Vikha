# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Trying the working copy in a team's copy: refused for a folder that holds none, the image built from the working
tree, the copy's `.env` set to run it with nothing else changed, and the copy started again; nothing touched on a failure.

The shell is a fake that records what it was asked and answers as told: no Docker runs here, and git only
where a test asks what a copy's changes are.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import pytest
import try_in_copy
from gitrepo import new_repo, run_git
from programs import held_inside

ENV = "VIKHA_VERSION=0.12.2\nVIKHA_DOMAIN=acme.local\n# VIKHA_AUTO_UPDATE=off\n"
COMPOSE = "name: vikha\nservices: {}\n"


@dataclass
class FakeShell:
    """Answers `git` as told, and every program run with the exit given for its first word after `docker`."""

    status: str = ""
    failing: str = ""
    ran: list[tuple[list[str], Path]] = field(default_factory=list)

    def read(self, call: list[str], folder: Path) -> str:
        """`abc1234` for the commit, a fixed moment for the clock, the status as told."""
        del folder
        answers = {"rev-parse": "abc1234\n", "-u": "2026-12-07T09:30:00Z\n"}
        return answers.get(call[1], self.status)

    def run(self, call: list[str], folder: Path) -> int:
        """Records the run; 1 for the program told to fail."""
        self.ran.append((call, folder))
        return 1 if call[1] == self.failing else 0


def a_copy(folder: Path, env: str = ENV, compose: str = COMPOSE) -> Path:
    """A copy's folder holding these files, in a working tree whose version.txt says 0.12.3."""
    (folder.parent / "version.txt").write_text("0.12.3\n", "utf-8")
    folder.mkdir()
    (folder / "compose.yaml").write_text(compose, "utf-8")
    (folder / ".env").write_text(env, "utf-8")
    return folder


def test_the_copy_runs_the_working_copy_built_here_its_night_update_as_the_team_set_it(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    copy, shell = a_copy(tmp_path / "copy"), FakeShell(status=" M apps/gantt/server/src/main.ts\n")
    assert try_in_copy.try_in(copy, shell, tmp_path) == 0
    base = ["docker", "build", "-f", "apps/gantt/Dockerfile", "--build-arg", "VIKHA_BUILD=abc1234+changes"]
    stamp = ["--build-arg", "VIKHA_VERSION=0.12.3", "--build-arg", "VIKHA_BUILT_AT=2026-12-07T09:30:00Z"]
    assert shell.ran == [
        ([*base, *stamp, "-t", "ghcr.io/codestreamly/vikha:local", "."], tmp_path),
        ([*base, *stamp, "--target", "updater", "-t", "ghcr.io/codestreamly/vikha:local-updater", "."], tmp_path),
        (["docker", "compose", "up", "-d", "--wait"], copy),
    ]
    kept = "VIKHA_VERSION=local\nVIKHA_DOMAIN=acme.local\n# VIKHA_AUTO_UPDATE=off\n"
    assert (copy / ".env").read_text("utf-8") == kept
    assert capsys.readouterr().out == f"try_in_copy: {copy} runs the working copy (local)\n"


def test_a_clean_tree_is_still_marked_as_built_here_and_a_missing_version_is_added(tmp_path: Path) -> None:
    copy, shell = a_copy(tmp_path / "copy", env="VIKHA_AUTO_UPDATE=on"), FakeShell()
    assert try_in_copy.try_in(copy, shell, tmp_path) == 0
    assert shell.ran[0][0][5] == "VIKHA_BUILD=abc1234+local"
    assert (copy / ".env").read_text("utf-8") == "VIKHA_AUTO_UPDATE=on\nVIKHA_VERSION=local\n"


@pytest.mark.parametrize(
    "files",
    [
        pytest.param({"compose.yaml": "name: other\n", ".env": ENV}, id="another project"),
        pytest.param({"compose.yaml": COMPOSE}, id="no .env"),
        pytest.param({".env": ENV}, id="no compose.yaml"),
    ],
)
def test_a_folder_that_holds_no_copy_is_refused_and_nothing_runs(
    tmp_path: Path, files: dict[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    folder, shell = tmp_path / "folder", FakeShell()
    folder.mkdir()
    for name, text in files.items():
        (folder / name).write_text(text, "utf-8")
    assert try_in_copy.try_in(folder, shell, tmp_path) == 1
    assert shell.ran == []
    assert capsys.readouterr().err == (
        f"try_in_copy: {folder} holds no copy of Vikha (compose.yaml named vikha, and .env)\n"
    )


def test_a_build_that_fails_leaves_the_copy_as_it_was(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    copy, shell = a_copy(tmp_path / "copy"), FakeShell(failing="build")
    assert try_in_copy.try_in(copy, shell, tmp_path) == 1
    assert [call[1] for call, _ in shell.ran] == ["build"]
    assert (copy / ".env").read_text("utf-8") == ENV
    assert capsys.readouterr().err == "try_in_copy: the image did not build; the copy was not touched\n"


def test_a_copy_that_does_not_start_says_where_to_look(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    copy = a_copy(tmp_path / "copy")
    assert try_in_copy.try_in(copy, FakeShell(failing="compose"), tmp_path) == 1
    assert capsys.readouterr().err == f"try_in_copy: the copy did not start; see `docker compose logs` in {copy}\n"


def test_main_takes_one_folder_and_nothing_else(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    taken: list[Path] = []

    def tried(folder: Path, shell: try_in_copy.Shell, root: Path = tmp_path) -> int:
        del shell, root
        taken.append(folder)
        return 0

    monkeypatch.setattr(try_in_copy, "try_in", tried)
    assert [try_in_copy.main(argv) for argv in ([str(tmp_path)], [], ["a", "b"])] == [0, 2, 2]
    assert taken == [tmp_path.resolve()]


def test_the_terminal_reads_a_program_s_output_and_runs_one_for_its_exit(tmp_path: Path) -> None:
    terminal = try_in_copy.Terminal()
    assert terminal.read(["pwd"], tmp_path) == f"{tmp_path.resolve()}\n"
    assert [terminal.run(["true"], tmp_path), terminal.run(["false"], tmp_path)] == [0, 1]


def test_the_commit_is_marked_changed_without_looking_into_another_repository_the_copy_holds(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    ran = held_inside(repo, tmp_path)
    short = run_git(repo, "rev-parse", "--short", "HEAD")
    assert (try_in_copy.commit_of(try_in_copy.Terminal(), repo), ran.exists()) == (f"{short}+changes", False)
