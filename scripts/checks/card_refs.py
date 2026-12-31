# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A reference to a card, and what the file of the cards says of it: what every check that judges one shares.

A task is a card of Vikha, `VH-<n>`; `#<n>` is an issue on GitHub, the number a card had before, found by the card's
label `GitHub #<n>`. The two numbers are never the same thing. An epic carries no labels, so its old number finds none.

`cards.py` writes the file (`FILE`, in the main copy; a worktree reads that one). Where this clone's git config has
`vikha.site` the file must be there; where it has none (GitHub Actions, a contributor, a cloud session) a check looks at
the shape of a reference alone and says `UNJUDGED`. Standard library only: GitHub Actions runs `commit_message.py`,
which imports this, on the runner's python3.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from guarded import main_copy
from parsing import Json, Unparsed, firsts, parse_json
from repo import git

FILE = "Docs/Tasks/cards.json"
SITE = "vikha.site"  # the git config's key for the address of the Vikha that holds the cards
RUN = "run `.venv/bin/python scripts/checks/cards.py`"
UNJUDGED = f"the cards' state was not judged: this clone's git config has no {SITE}"
REF = re.compile(r"(?<![\w-])VH-\d+\b|#\d+\b")
ISSUE_LABEL = re.compile(r"^GitHub (#\d+)$")


@dataclass(frozen=True)
class Card:
    """One card as the checks know it: `status` is the name a person sees."""

    key: str
    status: str
    is_open: bool
    labels: tuple[str, ...]


@dataclass(frozen=True)
class Cards:
    """Every card, by its key and by the number of the issue it was."""

    by_key: dict[str, Card]
    by_issue: dict[str, Card]

    def called(self, ref: str) -> Card | None:
        """The card `VH-<n>` or `#<n>` names; None when there is none."""
        return self.by_issue.get(ref) if ref.startswith("#") else self.by_key.get(ref)


type Known = Cards | Unparsed | None  # the cards, why they cannot be read, or none here: only the shape is checked


def refs(text: str) -> list[str]:
    """Each `VH-<n>` and `#<n>` of the text as written, in order."""
    return firsts(REF, text)


def unknown(ref: str) -> str:
    """What to say of a reference no card answers to."""
    return f"{ref} has no card: name the card itself" if ref.startswith("#") else f"{ref} is not among the cards: {RUN}"


def card_of(value: Json) -> Card | None:
    """One line of the file as a card; None when it is not one."""
    if not isinstance(value, dict):
        return None
    key, status, is_open, labels = (value.get(name) for name in ("key", "status", "isOpen", "labels"))
    if not isinstance(key, str) or not isinstance(status, str) or not isinstance(is_open, bool):
        return None
    if not isinstance(labels, list):
        return None
    return Card(key, status, is_open, tuple(label for label in labels if isinstance(label, str)))


def read(text: str) -> Cards | Unparsed:
    """The cards in the file's text, or why it holds none."""
    document = parse_json(text)
    if isinstance(document, Unparsed):
        return Unparsed(f"{FILE} is {document.reason}: {RUN}")
    lines = document.get("cards") if isinstance(document, dict) else None
    found = [card_of(value) for value in lines] if isinstance(lines, list) else []
    cards = [card for card in found if card is not None]
    if not cards or len(cards) != len(found):
        return Unparsed(f"{FILE} holds no list of cards: {RUN}")
    by_issue = {issue: card for card in cards for label in card.labels for issue in firsts(ISSUE_LABEL, label)}
    return Cards({card.key: card for card in cards}, by_issue)


def known_cards(root: Path) -> Known:
    """The cards this copy judges by, why they cannot be read, or None where only the shape is checked."""
    if not git(root, "config", "--local", "--get", SITE):
        return None
    path = main_copy(root) / FILE
    return read(path.read_text(encoding="utf-8")) if path.is_file() else Unparsed(f"no {FILE}: {RUN}")
