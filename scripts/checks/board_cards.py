"""The cards of the task board, read through its REST API: each issue's status on the board.

`GET /orgs/{org}/projectsV2/{number}/fields` gives the id of the Status field; `.../items?fields=<id>` gives the cards
with that field's value, a hundred to a page (`gh api --paginate --slurp` joins them as one list per page). GitHub's
reference leaves a card's field value open ("additional properties allowed"); its shape here was read from a recorded
answer, `tests/fixtures/board_items.json` (16 Dec 2026). The board's own token reaches these endpoints; see
`tasks_board.py`.
"""

from __future__ import annotations

from typing import TypedDict

from parsing import Unparsed
from pydantic import TypeAdapter, ValidationError
from tasks_board import BOARD, REPOSITORY, Runner, answer


class Field(TypedDict):
    id: int
    name: str


class Raw(TypedDict):
    raw: str


class Choice(TypedDict):
    name: Raw


class Value(TypedDict):
    id: int
    value: Choice | None


class Content(TypedDict):
    number: int
    repository_url: str


class Card(TypedDict):
    content: Content | None
    archived_at: str | None
    fields: list[Value]


FIELDS = TypeAdapter(list[Field])
CARDS = TypeAdapter(list[list[Card]])  # one list per page


def status_field(run: Runner) -> int | Unparsed:
    """The id of the board's Status field."""
    text = answer([f"{BOARD}/fields"], run)
    if isinstance(text, Unparsed):
        return text
    try:
        ids = [field["id"] for field in FIELDS.validate_json(text) if field["name"] == "Status"]
    except ValidationError as error:
        return Unparsed(f"the board's fields are not the expected shape: {error}")
    return ids[0] if ids else Unparsed("the board has no field `Status`")


def statuses(run: Runner) -> dict[int, str] | Unparsed:
    """Each issue's status on the board, by number: the cards of this repository that are not archived."""
    field = status_field(run)
    if isinstance(field, Unparsed):
        return field
    text = answer(["--paginate", "--slurp", f"{BOARD}/items?per_page=100&fields={field}"], run)
    if isinstance(text, Unparsed):
        return text
    try:
        cards = [card for page in CARDS.validate_json(text) for card in page]
    except ValidationError as error:
        return Unparsed(f"the board's cards are not the expected shape: {error}")
    return {
        card["content"]["number"]: value["value"]["name"]["raw"]
        for card in cards
        if card["content"] is not None and card["archived_at"] is None
        if card["content"]["repository_url"].endswith(REPOSITORY)
        for value in card["fields"]
        if value["id"] == field and value["value"] is not None
    }
