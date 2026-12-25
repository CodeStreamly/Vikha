# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The stage `named-tasks` (`named_tasks.py`): what the last pull named, kept beside the task copy, holds the gate once
a pull named no task but the known ones. The pulls here are of a fake board; the known tasks are invented."""

from __future__ import annotations

from pathlib import Path

import named_tasks
import pull_news
import pytest
import tasks_pull
from parsing import Json, parse_json
from repo import ROOT
from test_tasks_pull import Board, issue, repo

KNOWN = {40: "built before the limit", 41: "built before the limit too"}
SHORT = "Why it is needed.\n\n**Done when.**\n\n- A test reproduces it."
CLEAR = "2 tasks named, 0 refused\n"


@pytest.fixture(autouse=True)
def known(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(named_tasks, "KNOWN", KNOWN)


def whole(number: int, **fields: Json) -> dict[str, Json]:
    """An open task that lacks nothing a pull asks for, but what `fields` takes away."""
    found: dict[str, Json] = {
        "body": SHORT,
        "labels": {"nodes": [{"name": "guard"}]},
        "milestone": {"title": "MVP"},
        "parent": {"number": 9},
    }
    return issue(number, f"Task {number}", **{**found, **fields})


KNOWN_ONES = [whole(40, body=""), whole(41, body="")]


def pulled(root: Path, *issues: dict[str, Json]) -> Path:
    """The record a pull of these issues leaves in `root`."""
    assert tasks_pull.pull(root, run=Board(list(issues))) == 0
    return root / pull_news.SEEN


def test_ac4_the_two_tasks_built_with_more_than_seven_criteria_are_the_known_ones(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.undo()
    assert sorted(named_tasks.KNOWN) == [434, 444]


def test_ac4_the_gate_runs_the_stage_on_every_run_the_documents_one_too() -> None:
    gate = (ROOT / "scripts/quality.sh").read_text("utf-8")
    documents = gate.split("\nDOCS=(")[1].split(")")[0].split()
    assert '\n  "named-tasks|.|uv run python scripts/checks/named_tasks.py"\n' in gate
    assert documents.count("named-tasks") == 1


def test_ac4_a_copy_no_pull_wrote_holds_nothing(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert named_tasks.check(tmp_path / pull_news.SEEN) == 0
    assert capsys.readouterr().out == "no pull of the board in this copy: nothing to hold\n"


def test_ac4_until_a_pull_named_no_other_task_the_stage_only_says_what_is_named(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    place = pulled(repo(tmp_path), *KNOWN_ONES, whole(8, milestone=None, parent=None))
    capsys.readouterr()
    assert named_tasks.check(place) == 0
    assert capsys.readouterr().out == (
        "notice: #8: no milestone; no epic\n"
        "held once a pull names no task but the known ones\n"
        "3 tasks named, 0 refused\n"
    )


def test_ac4_a_pull_that_names_only_known_tasks_passes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    place = pulled(repo(tmp_path), *KNOWN_ONES, whole(8))
    capsys.readouterr()
    assert named_tasks.check(place) == 0
    assert capsys.readouterr().out == CLEAR


def test_ac4_after_a_clear_pull_a_task_a_later_pull_names_is_refused_with_its_reasons(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = repo(tmp_path)
    pulled(root, *KNOWN_ONES)
    place = pulled(root, *KNOWN_ONES, whole(8, milestone=None, parent=None))
    capsys.readouterr()
    assert named_tasks.check(place) == 1
    assert capsys.readouterr().out == (
        "refused: #8: no milestone; no epic: put it right on the board, then pull\n3 tasks named, 1 refused\n"
    )


def test_ac4_the_stage_holds_through_every_later_pull_and_passes_once_the_task_is_put_right(tmp_path: Path) -> None:
    root, bare = repo(tmp_path), whole(8, milestone=None)
    pulled(root, *KNOWN_ONES)
    pulled(root, *KNOWN_ONES, bare)
    assert named_tasks.check(pulled(root, *KNOWN_ONES, bare)) == 1
    assert named_tasks.check(pulled(root, *KNOWN_ONES, whole(8))) == 0


def test_ac4_a_known_task_the_last_pull_no_longer_names_is_to_leave_the_known_ones(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    closed = whole(41, body="", state="CLOSED", stateReason="COMPLETED")
    place = pulled(repo(tmp_path), whole(40, body=""), closed)
    capsys.readouterr()
    assert named_tasks.check(place) == 1
    assert capsys.readouterr().out == (
        "refused: #41: a pull no longer names it: remove it from KNOWN in scripts/checks/named_tasks.py\n"
        "1 tasks named, 1 refused\n"
    )


def test_ac4_a_record_written_before_the_names_were_kept_holds_nothing_and_the_next_pull_reads_it(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = repo(tmp_path)
    place = root / pull_news.SEEN
    place.write_text('{"8": ["Backlog", 0, ""]}\n', encoding="utf-8")
    assert named_tasks.check(place) == 0
    assert capsys.readouterr().out == "the last pull kept no names: pull the board to have them\n"
    pulled(root, whole(8, milestone=None))
    assert "tasks pull: nothing new since the last pull\n" in capsys.readouterr().out
    assert named_tasks.check(place) == 0


def test_ac4_the_names_a_pull_keeps_leave_what_the_next_one_compares_with_as_it_was(tmp_path: Path) -> None:
    place = pulled(repo(tmp_path), whole(8, milestone=None))
    assert pull_news.seen(place.read_bytes()) == {8: pull_news.Mark("Backlog", 0, "")}


@pytest.mark.parametrize(
    "kept",
    [
        b"\xff",
        b"not json",
        b"[]",
        b'{"named": []}',
        b'{"named": {"held": "yes", "tasks": {}}}',
        b'{"named": {"held": true, "tasks": []}}',
        b'{"named": {"held": true, "tasks": {"six": ["no epic"]}}}',
        b'{"named": {"held": true, "tasks": {"8": "no epic"}}}',
        b'{"named": {"held": true, "tasks": {"8": [1]}}}',
    ],
)
def test_ac4_a_record_that_cannot_be_read_is_refused_until_the_next_pull_writes_it_again(
    tmp_path: Path, kept: bytes, capsys: pytest.CaptureFixture[str]
) -> None:
    root = repo(tmp_path)
    place = root / pull_news.SEEN
    place.write_bytes(kept)
    assert named_tasks.check(place) == 1
    assert capsys.readouterr().out.startswith("refused: what the last pull kept is not a record of the board: ")
    assert named_tasks.check(pulled(root, *KNOWN_ONES)) == 0


def test_ac4_the_record_keeps_each_named_task_with_its_reasons_and_the_mark(tmp_path: Path) -> None:
    place = pulled(repo(tmp_path), whole(10, parent=None), whole(8, milestone=None, parent=None))
    assert parse_json(place.read_text("utf-8")) == {
        "8": ["Backlog", 0, ""],
        "10": ["Backlog", 0, ""],
        "named": {"held": False, "tasks": {"8": ["no milestone", "no epic"], "10": ["no epic"]}},
    }
