"""No claim that something is out of reach without a call that failed: "no access" is a fact only after a try.

When the answer says a file, a service or a page cannot be reached (no access, access denied, not visible,
unavailable, cannot reach; English, and Russian spelled as escapes) and no tool call of this answer failed
(`this_answer.py`: a result marked `is_error`, or one that reads 401, 403, 404, Not Found or Forbidden), the answer
is sent back to try first. Only the fact that a call failed is used, never the text of its result. Quoted words
describe, they claim nothing. A keyword fast path: the Stop hook of type `prompt` judges the same in any language.
"""

from __future__ import annotations

import re
from pathlib import Path

from this_answer import calls
from unverified import QUOTED

CLAIM = re.compile(
    r"\b(?:no|without)\s+access\b|\baccess\s+(?:is\s+)?(?:denied|refused|unavailable|not\s+available)\b"
    r"|\bnot\s+(?:visible|accessible|reachable|available)\b|\b(?:unavailable|inaccessible|unreachable)\b"
    r"|\b(?:cannot|can't|could\s+not|couldn't)\s+(?:reach|access|see|open)\b"
    r"|\u043d\u0435\u0442 \u0434\u043e\u0441\u0442\u0443\u043f\u0430"
    r"|\u0434\u043e\u0441\u0442\u0443\u043f\u0430 \u043d\u0435\u0442"
    r"|\u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f|\u043d\u0435 \u0432\u0438\u0436\u0443"
    r"|\u043d\u0435 \u0432\u0438\u0434\u043d\u043e"
    r"|\u043d\u0435 \u043c\u043e\u0433\u0443 \u0434\u043e\u0441\u0442\u0443\u0447\u0430\u0442\u044c\u0441\u044f",
    re.IGNORECASE,
)


def claims(message: str) -> list[str]:
    """Each line of the answer that says something is out of reach, quotes taken out."""
    return [line.strip() for line in QUOTED.sub("", message).splitlines() if CLAIM.search(line)][:3]


def tried(transcript: Path | None) -> bool:
    """Did a tool call of this answer fail?"""
    return transcript is not None and any(call.failed for call in calls(transcript))


def untried(message: str, transcript: Path | None) -> str | None:
    """The nudge for an access claim with no failed call behind it, or None."""
    found = claims(message)
    if not found or tried(transcript):
        return None
    return (
        f"it says {found[0]!r} is out of reach, but no call in this answer failed: try it now with the tool, then "
        "name the call and the error it returned, or drop the claim"
    )
