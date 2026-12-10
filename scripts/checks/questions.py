"""A question to the owner goes through AskUserQuestion, never typed at the end of an answer.

AskUserQuestion gives him 2 to 4 options with the recommended one first, each question standalone; a question typed
into the answer waits unseen among the rest. A defect is fixed (test first) or marked, not asked about
(`offers.py`). A line counts as a typed question when it ends with `?` outside a quote («...», "...", `...`), a
fenced code block, a table row, a heading and a `> ` quoted line. Used by the Stop hook of `session_facts.py`.
"""

from __future__ import annotations

import re

from unverified import QUOTED

FENCE = re.compile(r"^\s*(?:```|~~~)")
NOT_PROSE = re.compile(r"^\s*(?:\||#|>)")
ASKS = re.compile(r"\?[\s*_)]*$")


def typed_questions(message: str) -> list[str]:
    """Each line of the answer that asks a question in the text, at most three."""
    found: list[str] = []
    fenced = False
    for line in message.splitlines():
        if FENCE.match(line):
            fenced = not fenced
        elif not fenced and not NOT_PROSE.match(line) and ASKS.search(QUOTED.sub("", line)):
            found.append(line.strip())
    return found[:3]
