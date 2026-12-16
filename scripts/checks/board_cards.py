# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The cards of the task board, read through its REST API: each issue's status on the board.

`GET /orgs/{org}/projectsV2/{number}/fields` gives the id of the Status field; `.../items?fields=<id>` gives the cards
with that field's value, a hundred to a page (`gh api --paginate --slurp` joins them as one list per page). GitHub's
reference leaves a card's field value open ("additional properties allowed"); its shape here was read from a recorded
answer, `tests/fixtures/board_items.json` (16 Dec 2026). The board's own token reaches these endpoints; see
`tasks_board.py`.
"""

from __future__ import annotations

from typing import NotRequired, TypedDict

from parsing import Unparsed
from pydantic import TypeAdapter, ValidationError
from tasks_board import BOARD, REPOSITORY, Runner, answer


class Raw(TypedDict):
    raw: str


class Option(TypedDict):
    id: str
    name: Raw


class Field(TypedDict):
    id: int
    name: str
    options: NotRequired[list[Option]]  # a single-select field's choices


class Choice(TypedDict):
    name: Raw


class Value(TypedDict):
    id: int
    value: Choice | None


class Content(TypedDict):
    number: int
    repository_url: str


class Card(TypedDict):
    id: int
    content: Content | None
    archived_at: str | None
    fields: list[Value]


FIELDS = TypeAdapter(list[Field])
CARDS = TypeAdapter(list[list[Card]])  # one list per page


def fields(run: Runner) -> list[Field] | Unparsed:
    """The board's fields, each single-select one with its choices."""
    text = answer([f"{BOARD}/fields"], run)
    if isinstance(text, Unparsed):
        return text
    try:
        return FIELDS.validate_json(text)
    except ValidationError as error:
        return Unparsed(f"the board's fields are not the expected shape: {error}")


def status_field(run: Runner) -> Field | Unparsed:
    """The board's Status field, with its choices."""
    found = fields(run)
    if isinstance(found, Unparsed):
        return found
    status = [field for field in found if field["name"] == "Status"]
    return status[0] if status else Unparsed("the board has no field `Status`")


def board(run: Runner) -> tuple[Field, list[Card]] | Unparsed:
    """The board's Status field and this repository's cards that are not archived, each with that field's value."""
    status = status_field(run)
    if isinstance(status, Unparsed):
        return status
    text = answer(["--paginate", "--slurp", f"{BOARD}/items?per_page=100&fields={status['id']}"], run)
    if isinstance(text, Unparsed):
        return text
    try:
        cards = [card for page in CARDS.validate_json(text) for card in page]
    except ValidationError as error:
        return Unparsed(f"the board's cards are not the expected shape: {error}")
    return status, [
        card
        for card in cards
        if card["content"] is not None and card["archived_at"] is None
        if card["content"]["repository_url"].endswith(REPOSITORY)
    ]


def statuses(run: Runner) -> dict[int, str] | Unparsed:
    """Each issue's status on the board, by number."""
    found = board(run)
    if isinstance(found, Unparsed):
        return found
    status, cards = found
    return {
        card["content"]["number"]: value["value"]["name"]["raw"]
        for card in cards
        if card["content"] is not None
        for value in card["fields"]
        if value["id"] == status["id"] and value["value"] is not None
    }
