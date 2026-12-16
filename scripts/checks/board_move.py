# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Move a task's card on the board: set its Status, through the board's REST API and its own token.

`PATCH /orgs/{org}/projectsV2/{number}/items/{item_id}` takes `{"fields": [{"id": <field id>, "value": <option id>}]}`
for a single-select field (GitHub's REST reference, "Update project item for organization": "Update a single select
field"; fine-grained tokens may call it). The option's id comes from the board's Status field, the card's id from the
board's items (`board_cards.py`); an issue the items leave out is put on the board first, which gives it a card.
The body is sent as a file (`gh api --input`), so the ids reach GitHub exactly as written: `-F` would turn an option
id made of digits into a number.

The board's own automations do the rest (`.claude/rules/workflow.md` → Tasks): a closed issue's card goes to Done.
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


ADDED = TypeAdapter(Added)


def move(number: int, status: str, run: Runner) -> Unparsed | None:
    """Set the Status of issue `number`'s card; None when it is set, else why it is not."""
    found = board_cards.board(run)
    if isinstance(found, Unparsed):
        return found
    field, cards = found
    choices = [choice["id"] for choice in field.get("options", []) if choice["name"]["raw"] == status]
    if not choices:
        return Unparsed(f"the board's Status has no choice `{status}`")
    items = [card["id"] for card in cards if card["content"] is not None and card["content"]["number"] == number]
    item = items[0] if items else card_for(number, run)
    if isinstance(item, Unparsed):
        return item
    value = f'{{"fields": [{{"id": {field["id"]}, "value": {json.dumps(choices[0])}}}]}}'
    done = send(["PATCH", f"{BOARD}/items/{item}"], value, run)
    return done if isinstance(done, Unparsed) else None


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
