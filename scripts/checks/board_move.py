# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Move a task's card on the board: set its Status, through the board's REST API and its own token.

`PATCH /orgs/{org}/projectsV2/{number}/items/{item_id}` takes `{"fields": [{"id": <field id>, "value": <option id>}]}`
for a single-select field (GitHub's REST reference, "Update project item for organization": "Update a single select
field"; fine-grained tokens may call it). The option's id comes from the board's Status field, the card's id from the
board's items (`board_cards.py`); an issue the items leave out is put on the board first, which gives it a card.
The body is sent as a file (`gh api --input`), so the ids reach GitHub exactly as written: `-F` would turn an option
id made of digits into a number.

A text field (Release) takes its text as the value; one PATCH sets several fields at once. A closed issue's card is
moved by `board_closed.py` on each pull (`.claude/rules/workflow.md` → Tasks).
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import TypedDict

import board_cards
from parsing import Unparsed
from pydantic import TypeAdapter, ValidationError
from tasks_board import BOARD, NAME, OWNER, Runner, answer


class Added(TypedDict):
    id: int


class Change(TypedDict):
    """One field's new value: a text, or a single-select field's choice id."""

    id: int
    value: str


ADDED = TypeAdapter(Added)


def move(number: int, status: str, run: Runner) -> Unparsed | None:
    """Set the Status of issue `number`'s card; None when it is set, else why it is not."""
    return update(number, {"Status": status}, run)


def update(number: int, values: dict[str, str], run: Runner) -> Unparsed | None:
    """Set fields of issue `number`'s card, by name: a choice's name for a single-select field (Status), the text for a
    text field (Release); None when they are set, else why they are not."""
    fields = board_cards.fields(run)
    if isinstance(fields, Unparsed):
        return fields
    found = board_cards.board(run)
    if isinstance(found, Unparsed):
        return found
    changes: list[Change] = []
    for name, value in values.items():
        made = change(fields, name, value)
        if isinstance(made, Unparsed):
            return made
        changes.append(made)
    body: dict[str, list[Change]] = {"fields": changes}
    cards = found[1]
    items = [card["id"] for card in cards if card["content"] is not None and card["content"]["number"] == number]
    item = items[0] if items else card_for(number, run)
    if isinstance(item, Unparsed):
        return item
    done = send(["PATCH", f"{BOARD}/items/{item}"], json.dumps(body), run)
    return done if isinstance(done, Unparsed) else None


def change(fields: list[board_cards.Field], name: str, value: str) -> Change | Unparsed:
    """One field's change as the board takes it: its id and the value, a single-select one's as its choice's id."""
    field = next((field for field in fields if field["name"] == name), None)
    if field is None:
        return Unparsed(f"the board has no field `{name}`")
    if "options" not in field:
        return Change(id=field["id"], value=value)
    choices = [choice["id"] for choice in field["options"] if choice["name"]["raw"] == value]
    if not choices:
        return Unparsed(f"the board's {name} has no choice `{value}`")
    return Change(id=field["id"], value=choices[0])


def card_for(number: int, run: Runner) -> int | Unparsed:
    """Put issue `number` on the board and return its new card's id.

    An issue may show the board in its sidebar while the board's items leave it out (#113 did); adding it again is
    GitHub's documented way to a card ("Add item to project for organization", by owner, repo and number), and it
    answers with the card.
    """
    issue = {"type": "Issue", "owner": OWNER, "repo": NAME, "number": number}
    text = send(["POST", f"{BOARD}/items"], json.dumps(issue), run)
    if isinstance(text, Unparsed):
        return text
    try:
        return ADDED.validate_json(text)["id"]
    except ValidationError as error:
        return Unparsed(f"the board did not say the card it made for issue #{number}: {error}")


def send(call: list[str], body: str, run: Runner) -> str | Unparsed:
    """Call the board (`[method, endpoint]`) with a JSON body sent as a file, so the ids reach GitHub as written."""
    method, endpoint = call
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as sent:
        sent.write(body)
    try:
        return answer([endpoint, "--method", method, "--input", sent.name], run)
    finally:
        Path(sent.name).unlink()
