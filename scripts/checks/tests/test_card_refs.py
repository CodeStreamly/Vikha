# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A reference to a card: `VH-<n>` and `#<n>` are kept apart, and a clone that knows its site must have the file."""

from __future__ import annotations

import json
from pathlib import Path

import card_refs
import pytest
from card_refs import Card, Cards
from gitrepo import new_repo, run_git, write_file
from parsing import Json, Unparsed

OPEN: Json = {"key": "VH-52", "status": "Paused", "isOpen": True, "labels": ["product", "GitHub #235"]}
DONE: Json = {"key": "VH-7", "status": "Released", "isOpen": False, "labels": []}
BOTH: Json = {"asOf": "2026-12-31T13:40:00+00:00", "cards": [OPEN, DONE]}
TEXT = json.dumps(BOTH)


def test_both_kinds_of_reference_are_read_as_written() -> None:
    assert card_refs.refs("two (VH-52, #235), not XVH-1, UTF-8 or A-VH-3") == ["VH-52", "#235"]


def test_an_issue_is_found_by_its_label_and_never_by_a_card_of_the_same_number() -> None:
    cards = card_refs.read(TEXT)
    assert isinstance(cards, Cards)
    paused = Card("VH-52", "Paused", is_open=True, labels=("product", "GitHub #235"))
    assert [cards.called(ref) for ref in ("VH-52", "#235", "#52", "VH-235")] == [paused, paused, None, None]


@pytest.mark.parametrize(
    "text",
    [
        "{",
        "{}",
        "[]",
        '{"cards": {}}',
        '{"cards": []}',
        '{"cards": [1]}',
        '{"cards": [{"key": 1}]}',
        '{"cards": [{"key": "VH-1", "status": "Done", "labels": []}]}',
        '{"cards": [{"key": "VH-1", "status": "Done", "isOpen": false, "labels": null}]}',
        '{"cards": [{"key": "VH-1", "status": "Done", "isOpen": false, "labels": []}, "noise"]}',
    ],
)
def test_a_file_that_is_no_list_of_cards_says_what_to_run(text: str) -> None:
    found = card_refs.read(text)
    assert isinstance(found, Unparsed)
    assert found.reason.endswith(card_refs.RUN)


def test_a_clone_that_names_no_site_judges_the_shape_alone(tmp_path: Path) -> None:
    root = new_repo(tmp_path / "repo")
    write_file(root, card_refs.FILE, TEXT)
    assert card_refs.known_cards(root) is None


def test_a_clone_that_names_its_site_must_have_the_file(tmp_path: Path) -> None:
    root = new_repo(tmp_path / "repo")
    run_git(root, "config", "vikha.site", "https://vikha.example")
    assert card_refs.known_cards(root) == Unparsed(f"no {card_refs.FILE}: {card_refs.RUN}")
    write_file(root, card_refs.FILE, TEXT)
    assert isinstance(card_refs.known_cards(root), Cards)


def test_a_worktree_reads_the_main_copy_s_file(tmp_path: Path) -> None:
    root = new_repo(tmp_path / "repo")
    run_git(root, "config", "vikha.site", "https://vikha.example")
    write_file(root, card_refs.FILE, TEXT)
    place = root / ".claude/worktrees/agent-1"
    run_git(root, "worktree", "add", "-q", "-b", "side", str(place))
    assert card_refs.known_cards(place) == card_refs.read(TEXT)
