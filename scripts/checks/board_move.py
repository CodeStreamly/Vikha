# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Move a task's card on the board: set its Status, through the board's REST API and its own token.

`PATCH /orgs/{org}/projectsV2/{number}/items/{item_id}` takes `{"fields": [{"id": <field id>, "value": <option id>}]}`
for a single-select field (GitHub's REST reference, "Update project item for organization": "Update a single select
field"; fine-grained tokens may call it). The option's id comes from the board's Status field, the card's id from the
board's items (`board_cards.py`). The body is sent as a file (`gh api --input`), so the ids reach GitHub exactly as
written: `-F` would turn an option id made of digits into a number.

The board's own automations do the rest (`.claude/rules/workflow.md` → Tasks): a closed issue's card goes to Done.
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path

import board_cards
from parsing import Unparsed
from tasks_board import BOARD, Runner, answer


def move(number: int, status: str, run: Runner) -> Unparsed | None:
    """Set the Status of issue `number`'s card; None when it is set, else why it is not."""
    found = board_cards.board(run)
    if isinstance(found, Unparsed):
        return found
    field, cards = found
    choices = [choice["id"] for choice in field.get("options", []) if choice["name"]["raw"] == status]
    items = [card["id"] for card in cards if card["content"] is not None and card["content"]["number"] == number]
    if not choices or not items:
        missing = f"Status has no choice `{status}`" if not choices else f"issue #{number} has no card"
        return Unparsed(f"the board's {missing}")
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as body:
        body.write(f'{{"fields": [{{"id": {field["id"]}, "value": {json.dumps(choices[0])}}}]}}')
    try:
        done = answer([f"{BOARD}/items/{items[0]}", "--method", "PATCH", "--input", body.name], run)
    finally:
        Path(body.name).unlink()
    return done if isinstance(done, Unparsed) else None
