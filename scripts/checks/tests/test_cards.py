# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The file of the cards: written whole or not at all, one card a line, and the free cards told in the order of work."""

from __future__ import annotations

import os
import subprocess
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest import mock

import card_refs
import card_site
import cards
import pytest
from gitrepo import run_git, write_file
from parsing import Json, Unparsed, parse_json
from site_fakes import KEY, FakeSite, make_copy, make_item, plan_text, told

# Each status of the workspace: its own name, what the chart draws it as, whether work on it is still to be done.
STATUSES = (
    ("Elicited", "To Do", True),
    ("Design Definition", "To Do", True),
    ("Validation", "To Do", True),
    ("To Do", "To Do", True),
    ("In Progress", "In Progress", True),
    ("In Review", "In Review", True),
    ("Blocked", "Blocked", True),
    ("Paused", "In Progress", True),
    ("Done", "Done", False),
    ("Released", "Done", False),
    ("Canceled", "Canceled", False),
)


AS_OF = "2026-12-31T13:40:00+00:00"  # when the site was asked


@pytest.fixture(autouse=True)
def the_environment_comes_back() -> Iterator[None]:
    """The script drops git's variables from its own process, which here is every later test's too."""
    with mock.patch.dict(os.environ):
        yield


def pull(root: Path, *items: Json) -> int:
    """The script's work in `root`, the site telling of these items."""
    return cards.pull(root, FakeSite((200, told(plan_text(*items)))).site(), AS_OF)


def kept(root: Path) -> list[Json]:
    """The lines of the file, each a card."""
    document = parse_json((root / card_refs.FILE).read_text(encoding="utf-8"))
    assert isinstance(document, dict)
    lines = document["cards"]
    assert isinstance(lines, list)
    return lines


def test_each_of_the_eleven_statuses_is_kept_by_its_own_name(tmp_path: Path) -> None:
    root = make_copy(tmp_path / "repo")
    items: list[Json] = [make_item(f"VH-{n}", drawn, name) for n, (name, drawn, _) in enumerate(STATUSES, 1)]
    assert pull(root, *items, make_item("VH-12", "In Review")) == 0
    known = card_refs.known_cards(root)
    assert isinstance(known, card_refs.Cards)
    states = [(card.status, card.is_open) for card in known.by_key.values()]
    assert states == [*((name, is_open) for name, _, is_open in STATUSES), ("In Review", True)]


def test_the_file_holds_one_card_a_line_by_number_with_what_a_session_looks_for(tmp_path: Path) -> None:
    root = make_copy(tmp_path / "repo")
    told_of: dict[str, Json] = {"labels": ["guard", "GitHub #7"], "blockedBy": ["VH-10"], "criteria": ["When asked"]}
    named: dict[str, Json] = {**make_item("VH-10"), "title": "The page of «Café»"}
    assert pull(root, named, {**make_item("VH-9"), **told_of, "parent": "VH-1"}) == 0
    text = (root / card_refs.FILE).read_text(encoding="utf-8")
    assert "The page of «Café»" in text  # as a person would search for it
    lines = text.splitlines()
    assert lines[:3] == ["{", f'"asOf": "{AS_OF}",', '"cards": [']
    assert [line[:16] for line in lines[3:]] == ['{"key": "VH-9", ', '{"key": "VH-10",', "]", "}"]
    assert kept(root)[0] == {
        "key": "VH-9",
        "title": "Task VH-9",
        "status": "To Do",
        "isOpen": True,
        "type": "task",
        "labels": ["guard", "GitHub #7"],
        "parent": "VH-1",
        "blockedBy": ["VH-10"],
        "criteria": ["When asked"],
    }


@pytest.mark.parametrize(
    ("title", "labels"),
    [
        ("A receipt is served to another workspace", ["GitHub #7", "Security"]),
        ("Security hole, details in private advisory GHSA-x", []),
    ],
)
def test_of_a_card_about_a_hole_the_file_holds_only_what_the_checks_judge_by(
    title: str, labels: list[Json], tmp_path: Path
) -> None:
    root = make_copy(tmp_path / "repo")
    telling: dict[str, Json] = {"title": title, "labels": labels, "criteria": ["When asked"], "parent": "VH-31"}
    assert pull(root, {**make_item("VH-9"), **telling}) == 0
    assert kept(root) == [{"key": "VH-9", "status": "To Do", "isOpen": True, "labels": labels}]


def test_a_failed_pull_leaves_the_file_byte_for_byte(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = make_copy(tmp_path / "repo")
    write_file(root, card_refs.FILE, "as it was")
    assert cards.pull(root, FakeSite((403, "")).site(), AS_OF) == 1
    assert capsys.readouterr() == ("", "the site answered 403: Docs/Tasks/cards.json is as it was\n")
    assert (root / card_refs.FILE).read_text() == "as it was"
    assert [path.name for path in (root / "Docs/Tasks").iterdir()] == ["cards.json"]


@pytest.mark.parametrize("link", ["Docs", "Docs/Tasks"])
def test_nothing_is_written_through_a_link(link: str, tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, elsewhere = make_copy(tmp_path / "repo"), tmp_path / "elsewhere"
    (elsewhere / "Tasks").mkdir(parents=True)
    (root / link).parent.mkdir(exist_ok=True)
    (root / link).symlink_to(elsewhere)
    assert pull(root, make_item("VH-1")) == 1
    assert capsys.readouterr().err == f"{link} is a symbolic link: nothing is written through it\n"
    assert sorted(path.name for path in elsewhere.rglob("*")) == ["Tasks"]


def labelled(key: str, *labels: str, **fields: Json) -> dict[str, Json]:
    """A card to be taken, with its labels."""
    return {**make_item(key), "labels": list(labels), **fields}


def test_the_free_cards_are_told_in_the_order_of_work(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    items: list[Json] = [
        labelled("VH-1", "design"),
        labelled("VH-2", "product"),
        labelled("VH-30", "guard"),
        labelled("VH-4", "guard", title="Two\nlines \x1b[31mred"),
        labelled("VH-5", "infrastructure"),
        labelled("VH-60", title="Security hole, details in private advisory GHSA-x"),
        labelled("VH-70", "product", "Security"),
        labelled("VH-7", "guard", type="epic"),
        {**labelled("VH-8", "guard"), "statusName": "Elicited"},
    ]
    assert pull(make_copy(tmp_path / "repo"), *items) == 0
    assert capsys.readouterr().out.splitlines() == [
        "9 cards, 9 open, in Docs/Tasks/cards.json",
        "free, in the order of work:",
        "  VH-60 a security hole, told on its card alone",
        "  VH-70 a security hole, told on its card alone",
        "  VH-4 Two lines [31mred",
        "  VH-30 Task VH-30",
        "  VH-5 Task VH-5",
        "  VH-2 Task VH-2",
        "  VH-1 Task VH-1",
    ]


def test_a_card_waits_for_every_blocker_and_a_blocked_one_past_them_is_told(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ended: list[Json] = [
        make_item("VH-1", "Done", "Released"),
        make_item("VH-2", "Canceled"),
        make_item("VH-3", "Done"),
    ]
    blocked = make_item("VH-9", "Blocked")
    items: list[Json] = [
        {**make_item("VH-4"), "blockedBy": ["VH-1", "VH-2", "VH-3"]},
        {**make_item("VH-5"), "blockedBy": ["VH-1", "VH-4"]},
        {**make_item("VH-6"), "blockedBy": ["VH-404"]},
        {**blocked, "key": "VH-7", "title": "Past its blockers", "blockedBy": ["VH-1"]},
        {**blocked, "key": "VH-8", "title": "Still waits", "blockedBy": ["VH-1", "VH-4"]},
        blocked,
    ]
    assert pull(make_copy(tmp_path / "repo"), *ended, *items) == 0
    assert capsys.readouterr().out.splitlines()[1:] == [
        "free, in the order of work:",
        "  VH-4 Task VH-4",
        "blocked, though every blocker is finished: can be taken now",
        "  VH-7 Past its blockers",
    ]


def test_with_nothing_free_it_says_so(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert pull(make_copy(tmp_path / "repo"), make_item("VH-1", "Done")) == 0
    assert capsys.readouterr().out.splitlines() == ["1 cards, 0 open, in Docs/Tasks/cards.json", "no card is free"]


def test_the_command_takes_no_word(capsys: pytest.CaptureFixture[str]) -> None:
    assert cards.main(["start"]) == 2
    assert capsys.readouterr().err == "usage: .venv/bin/python scripts/checks/cards.py (no arguments)\n"


def test_a_worktree_s_run_writes_the_main_copy_s_file_past_the_caller_s_git_variables(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = make_copy(tmp_path / "repo")
    worktree = root / ".claude/worktrees/one"
    run_git(root, "worktree", "add", "-q", str(worktree))
    other = make_copy(tmp_path / "other")
    run_git(other, "config", "vikha.site", "https://elsewhere.example")
    asked: list[str] = []
    real = card_site.items

    def items(site: card_site.Site) -> Unparsed | list[card_site.Item]:
        asked.append(f"{site.host} {site.key}")
        return real(FakeSite((200, told(plan_text(make_item("VH-1"))))).site())

    def keychain(call: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(call, 0, f"{KEY}\n", "")

    monkeypatch.setenv("GIT_DIR", str(other / ".git"))
    monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
    monkeypatch.setenv("GIT_CONFIG_KEY_0", "vikha.site")
    monkeypatch.setenv("GIT_CONFIG_VALUE_0", "https://elsewhere.example")
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "1")
    monkeypatch.setattr(cards, "ROOT", worktree)
    monkeypatch.setattr(cards, "command", keychain)
    monkeypatch.setattr(card_site, "items", items)
    assert cards.main([]) == 0
    assert asked == [f"vikha.example {KEY}"]
    assert isinstance(card_refs.known_cards(worktree), card_refs.Cards)
    document = parse_json((root / card_refs.FILE).read_text(encoding="utf-8"))
    assert isinstance(document, dict)
    assert datetime.now(UTC) - datetime.fromisoformat(str(document["asOf"])) < timedelta(minutes=1)
    assert not (worktree / "Docs").exists()


def test_without_an_address_or_a_key_it_fails_with_the_command_to_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def keychain(call: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(call, 44, "", "not found")

    root = make_copy(tmp_path / "repo")
    monkeypatch.setenv("GIT_TERMINAL_PROMPT", "1")
    monkeypatch.setattr(cards, "ROOT", root)
    monkeypatch.setattr(cards, "command", keychain)
    assert cards.main([]) == 1
    run_git(root, "config", "--unset", "vikha.site")
    assert cards.main([]) == 1
    assert capsys.readouterr().err.splitlines() == [card_site.NO_KEY, card_site.NO_ADDRESS]
