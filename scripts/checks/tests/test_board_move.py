# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Starting a task: its card on the board moves to In Progress through the board's REST API, then the copy is pulled.
`gh` is a fake that answers from the recorded board (`fixtures/board_fields.json`, `fixtures/board_items.json`) and
keeps each PATCH it gets with the body file's text as it was when the call came."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import board_move
import pytest
import tasks_board
import tasks_pull
from gitrepo import new_repo
from parsing import Json, Unparsed

FIXTURES = Path(__file__).parent / "fixtures"
EMPTY = '{"data": {"repository": {"issues": {"pageInfo": {"hasNextPage": false, "endCursor": null}, "nodes": []}}}}'


@dataclass
class Board:
    """A fake `gh` over the recorded board; `refuse` fails the PATCH with that text."""

    fields: str = field(default_factory=lambda: (FIXTURES / "board_fields.json").read_text("utf-8"))
    items: str = field(default_factory=lambda: (FIXTURES / "board_items.json").read_text("utf-8"))
    refuse: str = ""
    issues: str = EMPTY
    added: str = '{"id": 339999001, "content": {"number": 6}}'
    patches: list[tuple[str, str]] = field(default_factory=list)
    posts: list[tuple[str, str]] = field(default_factory=list)
    bodies: list[Path] = field(default_factory=list)

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        if "POST" in args:
            body = Path(args[args.index("--input") + 1])
            self.bodies.append(body)
            self.posts.append((args[1], body.read_text("utf-8")))
            return subprocess.CompletedProcess(args, 0, self.added, "")
        if "PATCH" in args:
            body = Path(args[args.index("--input") + 1])
            self.bodies.append(body)
            self.patches.append((args[1], body.read_text("utf-8")))
            return subprocess.CompletedProcess(args, 1 if self.refuse else 0, "{}", self.refuse)
        if args[-1].endswith("/fields"):
            return subprocess.CompletedProcess(args, 0, self.fields, "")
        if "--paginate" in args:
            return subprocess.CompletedProcess(args, 0, self.items, "")
        return subprocess.CompletedProcess(args, 0, self.issues, "")


def test_start_moves_the_card_to_in_progress_then_pulls(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    board = Board()
    assert tasks_pull.start(5, new_repo(tmp_path / "repo"), board) == 0
    assert board.patches == [
        ("/orgs/CodeStreamly/projectsV2/1/items/339926489", '{"fields": [{"id": 459363886, "value": "47fc9ee4"}]}')
    ]
    assert [body.exists() for body in board.bodies] == [False]
    assert capsys.readouterr().out.splitlines()[0] == "tasks start: #5 is In Progress"


def test_start_puts_an_issue_with_no_card_on_the_board_then_moves_it(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    board = Board()
    assert tasks_pull.start(6, new_repo(tmp_path / "repo"), board) == 0
    assert board.posts == [
        (
            "/orgs/CodeStreamly/projectsV2/1/items",
            '{"type": "Issue", "owner": "CodeStreamly", "repo": "Vikha", "number": 6}',
        )
    ]
    assert board.patches == [
        ("/orgs/CodeStreamly/projectsV2/1/items/339999001", '{"fields": [{"id": 459363886, "value": "47fc9ee4"}]}')
    ]
    assert [body.exists() for body in board.bodies] == [False, False]
    assert capsys.readouterr().out.splitlines()[0] == "tasks start: #6 is In Progress"


@pytest.mark.parametrize(
    "case",
    [
        (Board(added="{}"), "the board did not say the card it made for issue #6"),
        (Board(fields='[{"id": 1, "name": "Status", "options": []}]'), "Status has no choice `In Progress`"),
        (Board(fields='[{"id": 1, "name": "Title"}]'), "the board has no field `Status`"),
        (Board(items="[[{}]]"), "the board's cards are not the expected shape"),
        (Board(refuse="HTTP 403"), "gh api /orgs/CodeStreamly/projectsV2/1/items/339926488 failed: HTTP 403"),
    ],
)
def test_a_card_that_cannot_move_says_why_and_nothing_is_pulled(
    case: tuple[Board, str], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    board, reason = case
    number = 6 if "#6" in reason else 4
    assert tasks_pull.start(number, new_repo(tmp_path / "repo"), board) == 1
    printed = capsys.readouterr()
    assert (reason in printed.err, printed.err.endswith("; the card did not move\n"), printed.out) == (True, True, "")


def test_a_card_of_another_repository_or_archived_is_not_the_task_s_card() -> None:
    other: Json = {"number": 5, "repository_url": "https://api.github.com/repos/CodeStreamly/Other"}
    here: Json = {"number": 5, "repository_url": "https://api.github.com/repos/CodeStreamly/Vikha"}
    cards: Json = [
        [
            {"id": 7, "content": other, "archived_at": None, "fields": []},
            {"id": 8, "content": here, "archived_at": "2026-12-15T09:00:00Z", "fields": []},
        ]
    ]
    board = Board(items=json.dumps(cards), added='{"id": 9}')
    assert board_move.move(5, "In Progress", board) is None
    assert board.patches == [
        ("/orgs/CodeStreamly/projectsV2/1/items/9", '{"fields": [{"id": 459363886, "value": "47fc9ee4"}]}')
    ]


def test_start_without_a_token_moves_nothing(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def command(call: list[str], env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(call, 44, "", "not found")

    monkeypatch.setattr(tasks_board, "command", command)
    assert tasks_pull.start(5) == 1
    assert "no token `vikha-board-token` in the Keychain" in capsys.readouterr().err


def test_pause_moves_the_card_to_paused(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """The board's Status with the two choices added by hand (ids invented); issue #5's last comment gives the reason
    to pause."""
    verb, status = "pause", "Paused"
    fields = (FIXTURES / "board_fields_waiting.json").read_text("utf-8")
    board = Board(fields=fields, issues=(FIXTURES / "board_issue_waiting.json").read_text("utf-8"))
    assert tasks_pull.move(tasks_pull.Request(5, verb), new_repo(tmp_path / "repo"), board) == 0
    item = "/orgs/CodeStreamly/projectsV2/1/items/339926489"
    assert board.patches == [(item, f'{{"fields": [{{"id": 459363886, "value": "opt-{status}"}}]}}')]
    assert capsys.readouterr().out.splitlines()[0] == f"tasks {verb}: #5 is {status}"


def test_design_puts_the_card_on_the_design_view_as_elicited(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A screen's task goes to the designer on the board: its card's Status is Elicited (the board's Design view)."""
    fields = (FIXTURES / "board_fields_waiting.json").read_text("utf-8")
    board = Board(fields=fields, issues=(FIXTURES / "board_issue_waiting.json").read_text("utf-8"))
    assert tasks_pull.move(tasks_pull.Request(4, "design"), new_repo(tmp_path / "repo"), board) == 0
    item = "/orgs/CodeStreamly/projectsV2/1/items/339926488"
    assert board.patches == [(item, '{"fields": [{"id": 459363886, "value": "opt-Elicited"}]}')]
    assert capsys.readouterr().out.splitlines()[0] == "tasks design: #4 is Elicited"


def test_a_pull_moves_a_task_with_an_open_blocker_out_of_todo(tmp_path: Path) -> None:
    """Issue #5, with no card yet, is blocked by #4, which the board does not show as done."""
    fields = (FIXTURES / "board_fields_waiting.json").read_text("utf-8")
    board = Board(fields=fields, items="[[]]", issues=(FIXTURES / "board_issue_waiting.json").read_text("utf-8"))
    root = new_repo(tmp_path / "repo")
    assert tasks_pull.pull(root, board) == 0
    item = "/orgs/CodeStreamly/projectsV2/1/items/339999001"
    assert board.patches == [(item, '{"fields": [{"id": 459363886, "value": "opt-Blocked"}]}')]
    assert [p.name for p in (root / "Docs/Tasks/Blocked").iterdir()] == ["5 Waits.md"]


def test_a_released_card_gets_its_status_and_its_version_in_one_change() -> None:
    board = Board(fields=(FIXTURES / "board_fields_waiting.json").read_text("utf-8"))
    assert board_move.update(5, {"Status": "Released", "Release": "0.8.0"}, board) is None
    item = "/orgs/CodeStreamly/projectsV2/1/items/339926489"
    change = '{"fields": [{"id": 459363886, "value": "opt-Released"}, {"id": 461742054, "value": "0.8.0"}]}'
    assert board.patches == [(item, change)]


def test_a_field_the_board_does_not_have_is_named() -> None:
    board = Board()
    assert board_move.update(5, {"Release": "0.8.0"}, board) == Unparsed("the board has no field `Release`")
    assert board.patches == []


def test_main_moves_only_a_number_by_a_known_verb(monkeypatch: pytest.MonkeyPatch) -> None:
    moved: list[tuple[int, str]] = []

    def move(request: tasks_pull.Request) -> int:
        moved.append((request.number, request.verb))
        return 0

    monkeypatch.setattr(tasks_pull, "move", move)
    runs = [["start", "12"], ["block", "13"], ["pause", "14"], ["start", "12; rm"], ["start"], ["close", "12"]]
    assert [tasks_pull.main(run) for run in runs] == [0, 2, 0, 2, 2, 2]
    assert moved == [(12, "start"), (14, "pause")]
