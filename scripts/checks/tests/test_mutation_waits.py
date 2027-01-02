# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""How much of the long check waits, as it is counted and told."""

from __future__ import annotations

import json
from pathlib import Path

import mutation_changed
import mutation_waits as guard
import pytest
import stryker_run
from gitrepo import repo_with_our_scripts, run_git, write_file
from mutation_book import per_line, timed
from repo import ROOT
from stryker_stand_in import CONFIG, REPORT, Made, standing
from test_mutation_pieces import MONEY, OWN

SERVER, PAGE, DOMAIN = "apps/gantt/server", "apps/gantt/web", "packages/domain"
RECORD = ".git/mutation-green"
TOOK = f"{SERVER}/reports/mutation/took-stryker.config.txt"


def make_repository(tmp_path: Path, lines: int = 100) -> Path:
    """A repository with this gate and its packages, all its long checks at one commit, and a later commit, pushed,
    that gives the server's one file so many lines."""
    made = repo_with_our_scripts(tmp_path / "app")
    write_file(made, ".gitignore", ".venv\nreports\n")
    config = {"testRunner": "vitest", "mutate": ["src/**/*.ts"], "jsonReporter": {"fileName": REPORT}}
    for file in (f"{PAGE}/{CONFIG}", f"{PAGE}/stryker.lint.config.json", f"{DOMAIN}/{CONFIG}", f"{SERVER}/{CONFIG}"):
        write_file(made, file, json.dumps(config))
    write_file(made, f"{PAGE}/lint/mutation.json", (ROOT / PAGE / "lint/mutation.json").read_text())
    write_file(made, f"{SERVER}/{OWN}", f"import '../{MONEY}';\n")
    run_git(made, "add", "--all")
    run_git(made, "commit", "-q", "-m", "packages")
    came = run_git(made, "rev-parse", "HEAD")
    write_file(made, RECORD, "".join(f"{came} {config_path}\n" for config_path in guard.configs(made)))
    write_file(made, f"{SERVER}/{MONEY}", "a\n" * lines)
    run_git(made, "add", "--all")
    run_git(made, "commit", "-q", "-m", "a longer plan")
    run_git(made, "update-ref", "refs/remotes/origin/main", "HEAD")
    return made


def told(repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> list[str]:
    """What it says of this repository, by lines."""
    monkeypatch.setattr(guard, "ROOT", repo)
    guard.main()
    return capsys.readouterr().out.splitlines()


def test_ac4_it_names_the_commit_it_came_to_the_lines_left_and_the_time_by_what_earlier_runs_took(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path, 1800)
    came = run_git(repo, "rev-parse", "HEAD~1")[:12]
    write_file(repo, TOOK, "100 300.0\n0 100.0\n")
    said = told(repo, monkeypatch, capsys)
    counted = f"{SERVER}/{CONFIG}: 1800 lines changed since {came} (the kept commit) wait"
    assert f"{counted}, about 2.0 h (4.0 s a line, as earlier runs here took)" in said
    assert said[-1].startswith("In all about 2.0 h, an estimate.")


def test_ac4_with_no_earlier_run_to_go_by_the_time_is_told_as_a_starting_value(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    said = told(make_repository(tmp_path, 1200), monkeypatch, capsys)
    wait = "wait, about 1.0 h (3.0 s a line, a starting value: no run has ended here yet)"
    assert sum(": 1200 lines changed since" in line and line.endswith(wait) for line in said) == 1
    assert sum(": 0 lines changed since" in line for line in said) == 3


def test_what_was_looked_at_waits_no_more_though_the_commit_stays(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, f"{SERVER}/src/second.ts", "b\n" * 7)
    run_git(repo, "add", "--all")
    run_git(repo, "commit", "-q", "-m", "a second file")
    stryker = standing(monkeypatch, repo / SERVER, Made(MONEY, 2, OWN))
    stryker.breaks_at = 2
    monkeypatch.setattr("mutation_pieces.PIECE", 0)
    write_file(repo, f"{SERVER}/{OWN}", f"import '../{MONEY}';\n// one more\n")
    ended = mutation_changed.main([CONFIG])
    said = told(repo, monkeypatch, capsys)
    assert (ended, [line.partition(" lines")[0] for line in said if SERVER in line]) == (1, [f"{SERVER}/{CONFIG}: 7"])


def test_lines_apart_in_one_file_count_together_and_an_undone_one_takes_nothing_from_the_rest(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, RECORD, f"{run_git(repo, 'rev-parse', 'HEAD')} {SERVER}/{CONFIG}\n")
    write_file(repo, f"{SERVER}/{MONEY}", "b\n" + "a\n" * 98 + "b\n")
    run_git(repo, "commit", "-q", "-a", "-m", "its first line and its last")
    apart = told(repo, monkeypatch, capsys)
    write_file(repo, f"{SERVER}/{MONEY}", "a\n" * 99 + "c\n")
    undone = told(repo, monkeypatch, capsys)
    counted = [line.partition(" lines")[0] for line in [*apart, *undone] if SERVER in line]
    assert counted == [f"{SERVER}/{CONFIG}: 2", f"{SERVER}/{CONFIG}: 0"]


def test_what_is_not_committed_yet_is_not_counted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = make_repository(tmp_path)
    write_file(repo, f"{SERVER}/src/fresh.ts", "a\n" * 9000)
    counted = [line.partition(" lines")[0] for line in told(repo, monkeypatch, capsys) if SERVER in line]
    assert counted == [f"{SERVER}/{CONFIG}: 100"]


def test_it_starts_no_stryker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    calls: list[list[str]] = []
    monkeypatch.setattr(stryker_run, "stryker", calls.append)
    assert (len(told(make_repository(tmp_path), monkeypatch, capsys)), calls) == (5, [])


def test_the_time_goes_by_the_last_pieces_and_by_none_before_a_line_was_looked_at(tmp_path: Path) -> None:
    file = tmp_path / "took.txt"
    timed(file, 0, 9)
    first = per_line(file)
    timed(file, 900, 900)
    for _ in range(50):
        timed(file, 1, 2)
    assert (first, per_line(file)) == (None, 2.0)
