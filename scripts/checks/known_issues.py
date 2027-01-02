# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every known-issue mark names its open card: the quality stage `known-issues`.

A defect left in the code is marked at the spot, `@knownIssue <category> - <summary> (VH-<n>)`, and the card it names
is open (`.claude/rules/agents/defects.md`); `#<n>`, the issue the card was, is found by the card's label. This reads
every mark in TypeScript, `.mjs` and Python and fails one that names no card, one whose card is finished, one there is
not, and one of the category `security`: a hole not fixed yet is told only on its card, never in the public code. A test
expected to fail (`test.fails`, `test.expectFailure`, `@pytest.mark.xfail`) stands right under such a mark
(`.claude/rules/tests/known-bugs.md`), so none of them outlives its card.
Where the cards are not known (`card_refs.py`: GitHub Actions, a contributor) a mark is held to its shape alone. A mark
inside a string (a lint rule's test input) is not a mark.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from card_refs import UNJUDGED, Cards, Known, known_cards, refs, unknown
from parsing import Unparsed, group
from repo import ROOT, scan, text_of

SUFFIXES = frozenset({".ts", ".mjs", ".py"})
EXCLUDED: tuple[str, ...] = ("apps/gantt/design-system/",)
MARK = re.compile(r"^\s*(/\*\*|\*|#|//)?\s*@knownIssue\b(.*)$")
SECURITY = re.compile(r"^:?\s*security\b", re.IGNORECASE)
TESTS = re.compile(r"\.test\.ts$|^test_.*\.py$")
EXPECTED = re.compile(
    r"^\s*(?:@pytest\.mark\.xfail\b|(?:fails|expectFailure):"
    r"|(?:void )?(?:test|it)(?:\.(?:fails|expectFailure)\b|\(.*[{,]\s*(?:fails|expectFailure):))"
)
UNMARKED = "a test expected to fail stands right under the @knownIssue of its open card"


def carried_on(after: str, lead: str) -> str | None:
    """The words a following line adds to a mark written after `lead` (`*`, `#`, `//`, or none in a docstring)."""
    stripped = after.strip()
    if lead and not stripped.startswith(lead):
        return None
    words = stripped[len(lead) :].strip()
    if not words or words.startswith(("@", "/", '"""', "'''")):
        return None
    return words


def marks(text: str) -> list[tuple[int, str]]:
    """Each mark's line and its words, with the comment lines that carry it on up to a blank or a next tag."""
    lines = text.splitlines()
    found: list[tuple[int, str]] = []
    for row, line in enumerate(lines, 1):
        start = MARK.match(line)
        if start is None:
            continue
        opener = group(start, 1)
        lead = "*" if opener in ("/**", "*") else opener
        words = [group(start, 2).strip()]
        for after in lines[row:]:
            more = carried_on(after, lead)
            if more is None:
                break
            words.append(more)
        found.append((row, " ".join(words)))
    return found


def is_marked(above: list[str]) -> bool:
    """Whether the comment that ends these lines, right above a test, holds a mark."""
    for line in reversed(above):
        if MARK.match(line):
            return True
        if not line.strip().startswith(("/**", "*", "#")):
            return False
    return False


def unmarked(text: str) -> list[int]:
    """The lines of the tests expected to fail with no mark right above them."""
    lines = text.splitlines()
    return [row for row, line in enumerate(lines, 1) if EXPECTED.match(line) and not is_marked(lines[: row - 1])]


def problem(mark: str, cards: Cards | None) -> str | None:
    """Why the mark does not stand on an open card, or None when it does; None for `cards`: its shape alone."""
    if SECURITY.match(mark):
        return "security: a hole is told only on its card, never in the code (agents/defects.md)"
    named = refs(mark)
    if not named:
        return "names no card: write the open card it waits on, (VH-<n>)"
    if cards is None:
        return None
    for ref in named:
        card = cards.called(ref)
        if card is None:
            return unknown(ref)
        if not card.is_open:
            return f"{ref} is finished: fix the code and drop the mark, or name the open card"
    return None


def findings(path: Path, root: Path, cards: Cards | None) -> list[str]:
    """Each mark of the file that does not stand on an open card, by line."""
    relative = path.relative_to(root).as_posix()
    if path.suffix not in SUFFIXES or relative.startswith(EXCLUDED):
        return []
    text = text_of(path)
    if text is None:
        return []
    found = [(row, problem(mark, cards)) for row, mark in marks(text)]
    bare = unmarked(text) if TESTS.search(path.name) else []
    return [
        *(f"{relative}:{row}: @knownIssue {why}" for row, why in found if why is not None),
        *(f"{relative}:{row}: {UNMARKED}" for row in bare),
    ]


def check(cards: Known) -> int:
    """The stage, over the whole tree, by the cards given."""
    if isinstance(cards, Unparsed):
        print(cards.reason, file=sys.stderr)
        return 1
    if cards is None:
        print(UNJUDGED)
    return scan(lambda path: findings(path, ROOT, cards), "known-issue marks without an open card")


if __name__ == "__main__":
    sys.exit(check(known_cards(ROOT)))
