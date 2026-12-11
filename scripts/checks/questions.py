"""A question to the owner goes through AskUserQuestion, never typed at the end of an answer.

AskUserQuestion gives him 2 to 4 options with the recommended one first, each question standalone; a question typed
into the answer waits unseen among the rest. A defect is fixed (test first) or marked, not asked about
(`offers.py`). A line counts as a typed question when, outside a quote («...», "...", `...`), it ends with `?` or
asks the owner to choose, write, answer, confirm or let know, or when two or more lines are options (`A.`, `B)`);
fenced code blocks, table rows, headings and `> ` quoted lines never count. A past tense ("chose", "wrote") is a
report, not a request. Used by the Stop hook of `session_facts.py`.
"""

from __future__ import annotations

import re

from unverified import QUOTED

FENCE = re.compile(r"^\s*(?:```|~~~)")
NOT_PROSE = re.compile(r"^\s*(?:\||#|>)")
ASKS = re.compile(r"\?[\s*_)]*$")
CHOOSE_RU = [  # choose (twice), write, answer, confirm, let know, tell: a request without "?"
    bytes.fromhex(word).decode()
    for word in (
        "d0b2d18bd0b1d0b8d180d0b0d0b9",
        "d0b2d18bd0b1d0b5d180d0b8",
        "d0bdd0b0d0bfd0b8d188d0b8",
        "d0bed182d0b2d0b5d182d18c",
        "d0bfd0bed0b4d182d0b2d0b5d180d0b4d0b8",
        "d0b4d0b0d0b920d0b7d0bdd0b0d182d18c",
        "d181d0bad0b0d0b6d0b8",
    )
]
REQUESTS = re.compile(
    r"\b(?:" + "|".join(CHOOSE_RU) + r"|pick one|choose one|let me know|tell me (?:which|whether|if)|please confirm"
    r"|reply with)\b",
    re.IGNORECASE,
)
OPTION_LETTERS = bytes.fromhex("d090d091d092").decode() + "ABC"  # the Cyrillic and Latin A, B, C
OPTION = re.compile(r"^\s*(?:[-*]\s+)?\**[" + OPTION_LETTERS + r"][.)]\s")


def _asks(line: str) -> bool:
    """Whether a prose line asks the owner something in the text: a trailing `?` or a request to choose or answer."""
    bare = QUOTED.sub("", line)
    return bool(ASKS.search(bare) or REQUESTS.search(bare))


def _prose(message: str) -> list[str]:
    """The answer's lines outside fenced code, tables, headings and quoted lines."""
    lines: list[str] = []
    fenced = False
    for line in message.splitlines():
        if FENCE.match(line):
            fenced = not fenced
        elif not fenced and not NOT_PROSE.match(line):
            lines.append(line)
    return lines


def typed_questions(message: str) -> list[str]:
    """Each line of the answer that asks a question in the text, at most three.

    Option lines (`A.`, `B)`) count when there are at least two of them: a menu for the owner to pick from.
    """
    prose = _prose(message)
    options = [line for line in prose if OPTION.match(line)]
    menu = options if len(options) > 1 else []
    return [line.strip() for line in prose if _asks(line) or line in menu][:3]
