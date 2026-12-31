# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A feat or perf commit, and a fix whose scope is a card (`fix(VH-7)`), names its card in a footer line.

    Refs VH-<n>     the work goes on
    Closes VH-<n>   the last commit of the card (also `Fixes VH-<n>`, `Resolves VH-<n>`)

It stands before `BREAKING CHANGE:`: release-please publishes all that follows that marker as the upgrade note, and
knows only `#<n>` as a footer there. `#<n>` is an issue on GitHub, an outside person's report; the `commits` workflow
closes it (`closed_issues.py`). Where the cards are known (`card_refs.py`) each one named must be there and open, and an
issue that became a card is written as the card. A defect fixed on the spot has no card
(`.claude/rules/agents/defects.md`), so any other fix needs no footer, nor do the other types, nor a pull request's
title, which `commit_message.py` judges without it. Standard library only: GitHub Actions runs `commit_message.py`,
which imports this, on the runner's python3.
"""

from __future__ import annotations

import re

from card_refs import RUN, Cards, Known, refs, unknown
from parsing import Unparsed, firsts

NEEDS_CARD = re.compile(r"^(?:(?:feat|perf)(?:\([^()]*\))?|fix\((?:#|VH-)\d+\))!?:")
SCOPE = re.compile(r"^[a-z]+\(((?:#|VH-)\d+)\)!?:")
FOOTER = re.compile(r"^(?:Refs|Closes|Fixes|Resolves) (?:#|VH-)\d+$", re.MULTILINE)
BREAKING = re.compile(r"^BREAKING[ -]CHANGE: \S", re.MULTILINE)
HINT = (
    "a feat or perf commit, or a fix of a card (`fix(VH-<n>)`), names its card: add a footer line "
    "`Refs VH-<n>` (the work goes on) or `Closes VH-<n>` (the last commit of the card); "
    "for an issue on GitHub whose card you cannot see, `Refs #<n>`"
)


def issue_problems(lines: list[str], cards: Known = None) -> list[str]:
    """What is wrong with the cards the message, as the lines git keeps, names or lacks."""
    if not lines:
        return []
    body = "\n".join(lines[1:])
    footers, needed = firsts(FOOTER, body), bool(NEEDS_CARD.match(lines[0]))
    found = [*([HINT] if needed and not footers else []), *published(body)]
    named = [*firsts(SCOPE, lines[0]), *(ref for footer in footers for ref in refs(footer))]
    if cards is None or not named:
        return found
    if isinstance(cards, Unparsed):
        return [*found, cards.reason]
    return [*found, *unfit(named, cards), *(cardless(footers, cards) if needed else [])]


def published(body: str) -> list[str]:
    """Each card named after the marker of a breaking change."""
    marker = BREAKING.search(body)
    late = [footer for footer in firsts(FOOTER, body[marker.end() :]) if "VH-" in footer] if marker else []
    return [f"`{footer}` stands after `BREAKING CHANGE:`, in the public upgrade note: put it before" for footer in late]


def unfit(named: list[str], cards: Cards) -> list[str]:
    """Each card named that is not there or is finished, and each issue that is a card now."""
    found = []
    for ref in sorted(set(named), key=named.index):  # each once, in its order
        card = cards.called(ref)
        if card is None and not ref.startswith("#"):
            found.append(unknown(ref))
        elif card is not None and ref != card.key:
            found.append(f"{ref} is the card {card.key}: write {card.key}")
        elif card is not None and not card.is_open:
            found.append(f"{ref} is finished: name the open card this is part of, or bring that one back and {RUN}")
    return found


def cardless(footers: list[str], cards: Cards) -> list[str]:
    """The issues a commit that needs a card names in its place, when it names no card and none of them is one."""
    named = [ref for footer in footers for ref in refs(footer)]
    if any(not ref.startswith("#") or cards.called(ref) for ref in named):
        return []
    return [f"{unknown(ref)} (`Refs VH-<n>`)" for ref in named]
