# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Pulling the task board into Docs/Tasks/: every page of issues, each in its card's status folder, and the old copy
kept when the board cannot be read. `gh` is a fake that answers GraphQL from the issues a test gives it and the board's
REST calls from its cards, in the shape recorded in `fixtures/board_*.json`."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import board_cards
import pytest
import tasks_board
import tasks_pull
from gitrepo import new_repo
from parsing import Json, Unparsed

FIXTURES = Path(__file__).parent / "fixtures"
STATUS = 459363886  # the Status field's id in fixtures/board_fields.json
OTHER = "CodeStreamly/Other"  # another repository whose cards share the board


def issue(number: int, title: str, **fields: Json) -> dict[str, Json]:
    """An issue as GraphQL answers it: open, with nothing set but what the test gives."""
    found: dict[str, Json] = {
        "number": number,
        "title": title,
        "body": f"Body of {number}.\r\n",
        "state": "OPEN",
        "stateReason": None,
        "createdAt": "2026-12-08T09:00:00Z",
        "authorAssociation": "MEMBER",
        "closedAt": None,
        "issueType": None,
        "milestone": None,
        "labels": {"nodes": []},
        "parent": None,
        "blockedBy": {"nodes": []},
        "comments": {"nodes": []},
    }
    return {**found, **fields}


def card(number: int, status: str | None, **fields: Json) -> dict[str, Json]:
    """A card on the board as its REST API answers it, not archived, with the Status field only."""
    value: Json = None if status is None else {"id": "x", "name": {"raw": status, "html": status}}
    found: dict[str, Json] = {
        "id": 339926000 + number,
        "content": {"number": number, "repository_url": "https://api.github.com/repos/CodeStreamly/Vikha"},
        "archived_at": None,
        "fields": [{"id": STATUS, "name": "Status", "data_type": "single_select", "value": value}],
    }
    return {**found, **fields}


@dataclass
class Board:
    """A fake `gh`: the issues, served `size` to a page, the board's cards, and the calls it got."""

    issues: list[dict[str, Json]]
    cards: list[dict[str, Json]] = field(default_factory=list)
    size: int = 100
    fail: str = ""
    calls: list[list[str]] = field(default_factory=list)

    def __call__(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        self.calls.append(args)
        if self.fail:
            return subprocess.CompletedProcess(args, 1, "", self.fail)
        if args[-1].endswith("/fields"):
            return subprocess.CompletedProcess(args, 0, (FIXTURES / "board_fields.json").read_text("utf-8"), "")
        if "--paginate" in args:
            pages: list[list[dict[str, Json]]] = [self.cards]
            return subprocess.CompletedProcess(args, 0, json.dumps(pages), "")
        after = next((int(a.removeprefix("after=")) for a in args if a.startswith("after=")), 0)
        page = self.issues[after : after + self.size]
        more = after + self.size < len(self.issues)
        info: Json = {"hasNextPage": more, "endCursor": str(after + self.size) if more else None}
        answer = {"data": {"repository": {"issues": {"pageInfo": info, "nodes": page}}}}
        return subprocess.CompletedProcess(args, 0, json.dumps(answer), "")


def repo(tmp_path: Path) -> Path:
    root = new_repo(tmp_path / "repo")
    (root / "Docs/Tasks/Backlog").mkdir(parents=True)
    (root / "Docs/Tasks/README.md").write_text("# Tasks\n", encoding="utf-8")
    return root


def files(root: Path) -> list[str]:
    return sorted(p.relative_to(root / "Docs/Tasks").as_posix() for p in (root / "Docs/Tasks").rglob("*.md"))


def test_each_task_lands_in_its_status_folder_and_the_rest_are_left_out(tmp_path: Path) -> None:
    root = repo(tmp_path)
    board = Board(
        [
            issue(4, "VK-1 Take the design system", state="CLOSED", stateReason="COMPLETED"),
            issue(5, "Building now", blockedBy={"nodes": [{"number": 4}]}),
            issue(6, "Epic: Finance", issueType={"name": "Epic"}),
            issue(7, "Dropped", state="CLOSED", stateReason="NOT_PLANNED"),
            issue(8, "Copy of five", state="CLOSED", stateReason="DUPLICATE"),
            issue(9, "Ready: to do", blockedBy={"nodes": [{"number": 7}]}),
            issue(10, "Archived card"),
            issue(11, "No status set"),
        ],
        cards=[
            card(5, "In Progress"),
            card(9, "Todo"),
            card(10, "Done", archived_at="2026-12-10T09:00:00Z"),
            card(11, None),
        ],
    )
    assert tasks_pull.pull(root, run=board) == 0
    assert files(root) == [
        "Backlog/10 Archived card.md",
        "Backlog/11 No status set.md",
        "Backlog/9 Ready - to do.md",
        "Done/4 Take the design system.md",
        "In Progress/5 Building now.md",
        "README.md",
    ]


@pytest.mark.parametrize("status", ["Elicited", "Design Definition", "Validation"])
def test_a_task_still_in_requirements_or_design_lands_in_the_design_folder(tmp_path: Path, status: str) -> None:
    root = repo(tmp_path)
    board = Board([issue(12, "Being designed")], cards=[card(12, status)])
    assert tasks_pull.pull(root, run=board) == 0
    assert files(root) == ["Design/12 Being designed.md", "README.md"]


def test_a_blocked_or_paused_task_lands_in_its_folder_without_its_text(tmp_path: Path) -> None:
    root = repo(tmp_path)
    board = Board(
        [issue(13, "Waits on another", blockedBy={"nodes": [{"number": 14}]}), issue(14, "Put aside")],
        cards=[card(13, "Blocked"), card(14, "Paused")],
    )
    assert tasks_pull.pull(root, run=board) == 0
    assert files(root) == ["Blocked/13 Waits on another.md", "Paused/14 Put aside.md", "README.md"]
    paused = (root / "Docs/Tasks/Paused/14 Put aside.md").read_text(encoding="utf-8")
    assert paused.endswith(
        "# Put aside\n\nIts text comes with `.venv/bin/python scripts/checks/tasks_pull.py start 14`.\n"
    )


def test_a_card_of_another_repository_on_the_board_moves_no_task(tmp_path: Path) -> None:
    root = repo(tmp_path)
    elsewhere: Json = {"number": 12, "repository_url": f"https://api.github.com/repos/{OTHER}"}
    board = Board([issue(12, "Same number")], cards=[card(12, "Done", content=elsewhere)])
    assert tasks_pull.pull(root, run=board) == 0
    assert files(root) == ["Backlog/12 Same number.md", "README.md"]


def test_a_task_needs_only_the_tasks_that_block_it(tmp_path: Path) -> None:
    root = repo(tmp_path)
    board = Board(
        [
            issue(4, "Done first", state="CLOSED", stateReason="COMPLETED"),
            issue(7, "Dropped", state="CLOSED", stateReason="NOT_PLANNED"),
            issue(9, "Ready: to do", blockedBy={"nodes": [{"number": 4}, {"number": 7}]}),
        ],
        cards=[card(9, "Todo")],
    )
    assert tasks_pull.pull(root, run=board) == 0
    assert (root / "Docs/Tasks/Backlog/9 Ready - to do.md").read_text(encoding="utf-8") == (
        "---\nnumber: 9\nmilestone: none\nneeds: [4]\nepic: none\nlabels: []\ncreated: 2026-12-08\n---\n\n"
        "# Ready: to do\n\nIts text comes with `.venv/bin/python scripts/checks/tasks_pull.py start 9`.\n"
    )


def test_the_recorded_board_answer_gives_each_card_its_status() -> None:
    def recorded(args: list[str]) -> subprocess.CompletedProcess[str]:
        name = "board_fields.json" if args[-1].endswith("/fields") else "board_items.json"
        return subprocess.CompletedProcess(args, 0, (FIXTURES / name).read_text("utf-8"), "")

    assert board_cards.statuses(recorded) == {4: "Done", 5: "In Progress"}


def test_the_fields_of_a_task_are_written_as_the_board_gives_them(tmp_path: Path) -> None:
    root = repo(tmp_path)
    fields: dict[str, Json] = {
        "milestone": {"title": "Money and load"},
        "labels": {"nodes": [{"name": "product"}, {"name": "money"}]},
        "parent": {"number": 75},
    }
    assert tasks_pull.pull(root, run=Board([issue(21, "Acceptance", **fields)])) == 0
    assert (root / "Docs/Tasks/Backlog/21 Acceptance.md").read_text(encoding="utf-8") == (
        "---\nnumber: 21\nmilestone: Money and load\nneeds: []\nepic: 75\nlabels: [money, product]\n"
        "created: 2026-12-08\n---\n\n# Acceptance\n\n"
        "Its text comes with `.venv/bin/python scripts/checks/tasks_pull.py start 21`.\n"
    )


def test_every_page_is_read_past_a_hundred(tmp_path: Path) -> None:
    root = repo(tmp_path)
    board = Board([issue(n, f"Task {n}") for n in range(1, 251)])
    assert tasks_pull.pull(root, run=board) == 0
    assert len(list((root / "Docs/Tasks/Backlog").glob("*.md"))) == 250
    assert len(board.calls) == 5  # three pages of a hundred issues, the board's fields, its cards


def test_a_second_pull_of_the_same_board_writes_nothing(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, board = repo(tmp_path), Board([issue(1, "Only")])
    tasks_pull.pull(root, run=board)
    capsys.readouterr()
    assert tasks_pull.pull(root, run=board) == 0
    assert capsys.readouterr().out.startswith(
        "tasks pull: 1 tasks (0 Design, 1 Backlog, 0 In Progress, 0 Blocked, 0 Paused, 0 Done); 0 files written, 0 removed\n"
        "tasks pull: nothing new since the last pull\n"
    )


def test_a_task_gone_from_the_board_or_moved_leaves_its_old_file(tmp_path: Path) -> None:
    root = repo(tmp_path)
    tasks_pull.pull(root, run=Board([issue(1, "Kept"), issue(2, "Removed later")]))
    moved = Board([issue(1, "Kept", state="CLOSED", stateReason="COMPLETED")])
    assert tasks_pull.pull(root, run=moved) == 0
    assert files(root) == ["Done/1 Kept.md", "README.md"]


def test_a_failed_request_keeps_the_copy_and_says_why(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = repo(tmp_path)
    tasks_pull.pull(root, run=Board([issue(1, "Kept")]))
    assert tasks_pull.pull(root, run=Board([], fail="HTTP 502: bad gateway")) == 1
    assert files(root) == ["Backlog/1 Kept.md", "README.md"]
    error = capsys.readouterr().err
    assert error == "tasks pull: gh api graphql failed: HTTP 502: bad gateway; the copy is left as it was\n"


@pytest.mark.parametrize(
    ("answers", "reason"),
    [
        ({"fields": "[]"}, "the board has no field `Status`"),
        ({"fields": '[{"id": "x"}]'}, "the board's fields are not the expected shape"),
        ({"cards": '[[{"content": 5}]]'}, "the board's cards are not the expected shape"),
        ({"cards": None}, "gh api /orgs/CodeStreamly/projectsV2/1/items failed: HTTP 403"),
        ({"fields": None}, "gh api /orgs/CodeStreamly/projectsV2/1/fields failed: HTTP 403"),
    ],
)
def test_a_board_answer_that_cannot_be_read_says_why(answers: dict[str, str | None], reason: str) -> None:
    fields = (FIXTURES / "board_fields.json").read_text("utf-8")

    def run(args: list[str]) -> subprocess.CompletedProcess[str]:
        text = answers.get("fields", fields) if args[-1].endswith("/fields") else answers.get("cards", "[[]]")
        return subprocess.CompletedProcess(args, 1 if text is None else 0, text or "", "HTTP 403")

    found = board_cards.statuses(run)
    assert isinstance(found, Unparsed)
    assert found.reason.startswith(reason)


@pytest.mark.parametrize("folder", ["Docs/Tasks", "Docs/Tasks/Done"])
def test_a_linked_folder_stops_the_pull(tmp_path: Path, folder: str, capsys: pytest.CaptureFixture[str]) -> None:
    root = repo(tmp_path)
    (elsewhere := tmp_path / "elsewhere").joinpath("Backlog").mkdir(parents=True)
    (elsewhere / "kept.md").write_text("kept\n", encoding="utf-8")
    if folder == "Docs/Tasks":
        (root / "Docs/Tasks").rename(tmp_path / "moved")
    (root / folder).symlink_to(elsewhere)
    assert tasks_pull.pull(root, run=Board([issue(1, "Only", state="CLOSED", stateReason="COMPLETED")])) == 1
    assert sorted(p.name for p in elsewhere.iterdir()) == ["Backlog", "kept.md"]
    assert capsys.readouterr().err == f"tasks pull: {folder} is a symbolic link; the copy is left as it was\n"


def test_a_task_file_that_is_a_link_is_replaced_not_followed(tmp_path: Path) -> None:
    root = repo(tmp_path)
    (target := tmp_path / "outside.md").write_text("outside\n", encoding="utf-8")
    (root / "Docs/Tasks/Backlog/1 Only.md").symlink_to(target)
    (root / "Docs/Tasks/Backlog/2 Two.md").hardlink_to(target)
    assert tasks_pull.pull(root, run=Board([issue(1, "Only"), issue(2, "Two")])) == 0
    assert (target.read_text("utf-8"), (root / "Docs/Tasks/Backlog/1 Only.md").is_symlink()) == ("outside\n", False)


def test_an_answer_of_the_wrong_shape_keeps_the_copy(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = repo(tmp_path)
    assert tasks_pull.pull(root, run=Board([{"number": 1}])) == 1
    assert files(root) == ["README.md"]
    assert "the board's answer is not the expected shape" in capsys.readouterr().err


def test_no_token_in_the_keychain_keeps_the_copy(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    missing = subprocess.CompletedProcess([], 44, "", "The specified item could not be found in the keychain.")

    def command(call: list[str], env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
        return missing

    monkeypatch.setattr(tasks_board, "command", command)
    root = repo(tmp_path)
    assert tasks_pull.pull(root) == 1
    assert files(root) == ["README.md"]


def test_main_pulls_or_explains(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(tasks_pull, "pull", lambda: 0)
    assert tasks_pull.main([]) == 0
    assert tasks_pull.main(["--what"]) == 2
