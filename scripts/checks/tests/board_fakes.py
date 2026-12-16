# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A fake for what changes a card on the board, shared by the tests of the pull's moves (`board_blocked.py`,
`board_closed.py`): it keeps each change it is asked for, or refuses them all."""

from __future__ import annotations

from dataclasses import dataclass, field

from parsing import Unparsed


@dataclass
class FakeChanges[T]:
    """Records each change to issue n's card; refuses every one with `refuse` when it is set."""

    refuse: str = ""
    made: list[tuple[int, T]] = field(default_factory=list)

    def __call__(self, number: int, change: T) -> Unparsed | None:
        if self.refuse:
            return Unparsed(self.refuse)
        self.made.append((number, change))
        return None
