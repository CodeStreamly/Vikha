# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The cards the tests of the checks judge by: two open, three finished each in its own way, each once an issue."""

from __future__ import annotations

from card_refs import Card, Cards

FINISHED = ("Done", "Released", "Canceled")


def make_cards() -> Cards:
    """VH-24 (once #240) and VH-26 (once #260) open, VH-11, VH-12 and VH-13 (once #110, #120, #130) finished."""
    held = [
        Card("VH-24", "To Do", is_open=True, labels=("product", "GitHub #240")),
        Card("VH-26", "Blocked", is_open=True, labels=("GitHub #260",)),
        *(
            Card(f"VH-{number}", status, is_open=False, labels=(f"GitHub #{number}0",))
            for number, status in enumerate(FINISHED, 11)
        ),
    ]
    return Cards({card.key: card for card in held}, {f"#{card.key[3:]}0": card for card in held})
