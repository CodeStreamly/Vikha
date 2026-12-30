# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Trying the working copy in a team's copy: the copy found by what Docker runs and refused where a sandboxed command
may write, the image built from the working tree, the copy's `.env` set to run it with nothing else changed, and the
copy started again; nothing touched on a failure.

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
    """Answers `git` as told; a program run fails when it holds the word told; a stopped backup writes its dump."""

    status: str = ""
    failing: str = ""
    dump: str | None = "a dump"
    started_from: str = ""
    ran: list[tuple[list[str], Path]] = field(default_factory=list)
    asked: list[list[str]] = field(default_factory=list)

    def read(self, call: list[str], folder: Path) -> str:
        """`abc1234` for the commit, a fixed moment for the clock, the status and the copies' folders as told."""
        del folder
        self.asked.append(call)
        answers = {"rev-parse": "abc1234\n", "-u": "2026-12-07T09:30:00Z\n", "ps": self.started_from}
        return answers.get(call[1], self.status)

    def run(self, call: list[str], folder: Path) -> int:
        """Records the run; 1 for the program told to fail."""
        self.ran.append((call, folder))
        if "stop" in call and self.dump is not None:
            (folder / "backups/gantt-2026-12-07-113000-stop.dump").write_text(self.dump, "utf-8")
        return 1 if self.failing in call else 0


def a_copy(folder: Path, env: str = ENV, compose: str = COMPOSE) -> Path:
    """A copy's folder holding these files, in a working tree whose version.txt says 0.12.3."""
    (folder.parent / "version.txt").write_text("0.12.3\n", "utf-8")
    folder.mkdir()
    (folder / "compose.yaml").write_text(compose, "utf-8")
    (folder / ".env").write_text(env, "utf-8")
    (folder / "backups").mkdir()
    (folder / "backups/gantt-2026-12-06-090000-stop.dump").write_text("an earlier dump", "utf-8")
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
        (["docker", "compose", "stop", "backup"], copy),
        (["docker", "compose", "up", "-d", "--wait"], copy),
    ]
    kept = "VIKHA_VERSION=local\nVIKHA_DOMAIN=acme.local\n# VIKHA_AUTO_UPDATE=off\n"
    assert (copy / ".env").read_text("utf-8") == kept
    dump = copy / "backups/gantt-2026-12-07-113000-stop.dump"
    assert capsys.readouterr().out == f"try_in_copy: {copy} runs the working copy (local); its data before: {dump}\n"


def test_a_clean_tree_is_still_marked_as_built_here_and_a_missing_version_is_added(tmp_path: Path) -> None:
    copy, shell = a_copy(tmp_path / "copy", env="VIKHA_AUTO_UPDATE=on"), FakeShell()
    assert try_in_copy.try_in(copy, shell, tmp_path) == 0
    assert shell.ran[0][0][5] == "VIKHA_BUILD=abc1234+local"
    assert (copy / ".env").read_text("utf-8") == "VIKHA_AUTO_UPDATE=on\nVIKHA_VERSION=local\n"


@pytest.mark.parametrize(
    ("env", "kept"),
    [
        pytest.param("VIKHA_VERSION: 0.12.2\nA=1\n", "VIKHA_VERSION=local\nA=1\n", id="a colon"),
        pytest.param("  export VIKHA_VERSION = 0.12.2 # pinned\nA=1\n", "VIKHA_VERSION=local\nA=1\n", id="an export"),
        pytest.param(
            "# VIKHA_VERSION=0.12.0\nVIKHA_VERSION=0.12.2\n",
            "# VIKHA_VERSION=0.12.0\nVIKHA_VERSION=local\n",
            id="a line put aside above it",
        ),
        pytest.param(
            "VIKHA_VERSION=0.12.0\nVIKHA_VERSION=0.12.2\n",
            "VIKHA_VERSION=0.12.0\nVIKHA_VERSION=local\n",
            id="the last of two, the one the copy runs",
        ),
        pytest.param("A=1\n\n# VIKHA_VERSION=0.12.2\n", "A=1\n\nVIKHA_VERSION=local\n", id="only one put aside"),
        pytest.param("OLD_VIKHA_VERSION=1\n", "OLD_VIKHA_VERSION=1\nVIKHA_VERSION=local\n", id="another key"),
    ],
)
def test_the_version_s_line_is_changed_in_whatever_form_compose_reads_it(tmp_path: Path, env: str, kept: str) -> None:
    copy = a_copy(tmp_path / "copy", env=env)
    assert try_in_copy.try_in(copy, FakeShell(), tmp_path) == 0
    assert (copy / ".env").read_text("utf-8") == kept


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


@pytest.mark.parametrize(
    "told",
    [
        pytest.param(("", None), id="none written"),
        pytest.param(("", ""), id="an empty one"),
        pytest.param(("stop", "a dump"), id="the backup did not stop"),
    ],
)
def test_a_copy_whose_data_was_not_dumped_first_stays_as_it_was_its_backup_running_again(
    tmp_path: Path, told: tuple[str, str | None], capsys: pytest.CaptureFixture[str]
) -> None:
    failing, dump = told
    copy, shell = a_copy(tmp_path / "copy"), FakeShell(failing=failing, dump=dump)
    assert try_in_copy.try_in(copy, shell, tmp_path) == 1
    assert [call[2:] for call, _ in shell.ran[2:]] == [["stop", "backup"], ["start", "backup"]]
    assert (copy / ".env").read_text("utf-8") == ENV
    assert capsys.readouterr().err == "try_in_copy: the copy's data was not dumped; the copy was not touched\n"


def test_a_copy_that_does_not_start_says_where_to_look(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    copy = a_copy(tmp_path / "copy")
    assert try_in_copy.try_in(copy, FakeShell(failing="up"), tmp_path) == 1
    assert capsys.readouterr().err == f"try_in_copy: the copy did not start; see `docker compose logs` in {copy}\n"


@dataclass(frozen=True)
class Mac:
    """A machine with this repository, a home and a place for copies, its temporary folder apart from them."""

    root: Path
    home: Path
    places: Path

    def settings(self, folder: Path, text: str) -> None:
        """Claude Code's settings of this home or this repository say this."""
        (folder / ".claude").mkdir(exist_ok=True)
        (folder / ".claude" / "settings.json").write_text(text, "utf-8")


@pytest.fixture(name="mac")
def fixture_mac(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Mac:
    """The machine, whose settings open no folder yet."""
    made = Mac(tmp_path / "repo", tmp_path / "home", tmp_path / "places")
    for folder in (made.root, made.home, made.places, tmp_path / "temporary"):
        folder.mkdir()
    (made.root / "version.txt").write_text("0.12.3\n", "utf-8")
    monkeypatch.setenv("HOME", str(made.home))
    monkeypatch.setattr(try_in_copy, "TEMPORARY", (str(tmp_path / "temporary"),))
    return made


def test_the_copy_docker_runs_is_found_wherever_it_was_installed(mac: Mac) -> None:
    copy = a_copy(mac.places / "copy")
    shell = FakeShell(started_from=f"{copy}\n{copy}\n\n{copy}\n")
    assert try_in_copy.try_out(shell, mac.root) == 0
    assert [(call[1], folder) for call, folder in shell.ran] == [
        ("build", mac.root),
        ("build", mac.root),
        ("compose", copy),
        ("compose", copy),
    ]
    label = "com.docker.compose.project"
    shown = f'{{{{.Label "{label}.working_dir"}}}}'
    assert shell.asked[0] == ["docker", "ps", "--all", "--filter", f"label={label}=vikha", "--format", shown]


NONE = "Docker lists no copy of Vikha: install one (deploy/INSTALL.md), or start Docker"
SEVERAL = "Docker lists copies of Vikha from several folders: /a, /b"


@pytest.mark.parametrize("told", [pytest.param(("", NONE), id="none"), pytest.param(("/b\n/a\n", SEVERAL), id="two")])
def test_nothing_is_built_while_docker_names_no_one_copy(
    mac: Mac, told: tuple[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    started_from, reason = told
    shell = FakeShell(started_from=started_from)
    assert try_in_copy.try_out(shell, mac.root) == 1
    assert shell.ran == []
    assert capsys.readouterr().err == f"try_in_copy: {reason}\n"


@pytest.mark.parametrize("place", ["repo", "temporary", "home/open", "home/added", "repo/../beside", "home/own"])
def test_a_copy_in_a_folder_a_sandboxed_command_may_write_is_refused(
    mac: Mac, place: str, capsys: pytest.CaptureFixture[str]
) -> None:
    mac.settings(mac.home, '{"permissions": {"additionalDirectories": ["~/added"]}}')
    mac.settings(mac.root, '{"sandbox": {"filesystem": {"allowWrite": ["~/open", "../beside"]}}}')
    own = '{"sandbox": {"filesystem": {"allowWrite": ["~/own"]}}}'
    (mac.root / ".claude" / "settings.local.json").write_text(own, "utf-8")
    folder = (mac.root.parent / place).resolve()
    folder.mkdir(exist_ok=True)
    copy, shell = a_copy(folder / "copy"), FakeShell()
    shell.started_from = f"{copy}\n"
    assert try_in_copy.try_out(shell, mac.root) == 1
    assert (shell.ran, (copy / ".env").read_text("utf-8")) == ([], ENV)
    refused = f"try_in_copy: a sandboxed command may write {copy}: a copy there is not started\n"
    assert capsys.readouterr().err == refused


def test_a_copy_reached_by_a_link_is_judged_by_where_it_is(mac: Mac) -> None:
    copy, shell = a_copy(mac.root / "copy"), FakeShell()
    (mac.places / "link").symlink_to(copy)
    shell.started_from = f"{mac.places / 'link'}\n"
    assert (try_in_copy.try_out(shell, mac.root), shell.ran) == (1, [])


def test_a_copy_beside_an_open_folder_whose_name_it_begins_with_is_not_in_it(mac: Mac) -> None:
    mac.settings(mac.root, '{"sandbox": {"filesystem": {"allowWrite": ["../places/cop"]}}}')
    copy = a_copy(mac.places / "copy")
    assert try_in_copy.try_out(FakeShell(started_from=f"{copy}\n"), mac.root) == 0


def test_settings_that_cannot_be_read_open_every_folder(mac: Mac) -> None:
    mac.settings(mac.root, "{")
    shell = FakeShell(started_from=f"{a_copy(mac.places / 'copy')}\n")
    assert (try_in_copy.try_out(shell, mac.root), shell.ran) == (1, [])


def test_main_takes_no_folder(monkeypatch: pytest.MonkeyPatch) -> None:
    tried: list[try_in_copy.Shell] = []

    def try_out(shell: try_in_copy.Shell) -> int:
        tried.append(shell)
        return 0

    monkeypatch.setattr(try_in_copy, "try_out", try_out)
    assert [try_in_copy.main(argv) for argv in ([], ["/a/folder"])] == [0, 2]
    assert tried == [try_in_copy.Terminal()]


def test_the_terminal_reads_a_program_s_output_and_runs_one_for_its_exit(tmp_path: Path) -> None:
    terminal = try_in_copy.Terminal()
    assert terminal.read(["pwd"], tmp_path) == f"{tmp_path.resolve()}\n"
    assert [terminal.run(["true"], tmp_path), terminal.run(["false"], tmp_path)] == [0, 1]


def test_the_commit_is_marked_changed_without_looking_into_another_repository_the_copy_holds(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    ran = held_inside(repo, tmp_path)
    short = run_git(repo, "rev-parse", "--short", "HEAD")
    assert (try_in_copy.commit_of(try_in_copy.Terminal(), repo), ran.exists()) == (f"{short}+changes", False)
