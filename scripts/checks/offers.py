"""A defect found is handled in the same turn: an answer never ends by offering to fix it.

Small, it is fixed now, test first; bigger, it is marked at the spot (`@knownIssue`, `@refactor`) or becomes a task
file in `Docs/Tasks/Backlog/`. The answer then says "fixed" with its proof, or "marked" with `file:line`. An offer
("say the word and I'll fix it", "shall I fix", "want me to fix", "fix it on your word", "it can be
fixed in two ways", or the same in Russian) leaves the defect for nobody. Used by the Stop hook of
`session_facts.py`; quoted text is a quote, not an offer. This is a keyword fast path for English and Russian only.
"""

from __future__ import annotations

import re

from unverified import QUOTED

FIXES_EN = r"(?:fix|patch|correct|repair|clean)"
FIX_RU = r"(?:\u0438\u0441\u043f\u0440\u0430\u0432|\u043f\u043e\u0447\u0438\u043d|\u043f\u043e\u043f\u0440\u0430\u0432)"
FIX_RU_FIRST = (  # "I will fix" / "I will repair" / "I will correct"
    r"(?:\u0438\u0441\u043f\u0440\u0430\u0432\u043b\u044e|\u043f\u043e\u0447\u0438\u043d\u044e"
    r"|\u043f\u043e\u043f\u0440\u0430\u0432\u043b\u044e)"
)
DEFER_RU = (  # "on your word", "when you say"
    r"(?:\u043f\u043e\s+(?:\u0432\u0430\u0448\u0435\u043c\u0443|\u0442\u0432\u043e\u0435\u043c\u0443)\s+\u0441\u043b\u043e\u0432\u0443"
    r"|\u043a\u043e\u0433\u0434\u0430\s+\u0441\u043a\u0430\u0436\w*)"
)
FINISH_RU = rf"(?:{FIX_RU}|\u0434\u043e\u0434\u0435\u043b\u0430)"  # fix, or "finish"
WANT_RU = r"(?:\u0445\u043e\u0447\u0435\u0448\u044c|\u0445\u043e\u0442\u0438\u0442\u0435)"  # "do you want"
OFFER = re.compile(
    rf"\bsay the word\b|\b(?:shall|should) I\s+{FIXES_EN}|\b(?:do you )?want me to\s+{FIXES_EN}"
    rf"|\bwould you like me to\s+{FIXES_EN}|\blet me know if (?:you want|I should)[^.\n]{{0,30}}{FIXES_EN}"
    rf"|\bI can\s+{FIXES_EN}[^.\n]{{0,40}}\bif you\b|\b{FIXES_EN}(?: it| that| this| them)?\s*\?"
    rf"|\u043c\u043e\u0433\w*\s+{FIX_RU}"  # "I can fix"
    rf"|{WANT_RU},?\s+(?:\u044f\s+)?{FIX_RU}"  # "if you want, I fix"
    rf"|{FIX_RU}\w*\s*\?"  # "fix it?"
    rf"|\u0441\u043a\u0430\u0436\w*[^.\n]{{0,25}}{FIX_RU_FIRST}"  # "say ... and I will fix"
    rf"|\u0435\u0441\u043b\u0438\s+(?:{WANT_RU}|\u043d\u0443\u0436\u043d\u043e|\u043d\u0430\u0434\u043e)"
    rf"[^.\n]{{0,25}}{FIX_RU_FIRST}"  # "if needed ... I will fix"
    # a deferral ("on your word", "when you say") is an offer only next to a fix verb, before or after it
    rf"|(?:\bon your word\b|\bwhen you say\b)[^.\n]{{0,40}}\b{FIXES_EN}"
    rf"|\b{FIXES_EN}\w*[^.\n]{{0,40}}(?:\bon your word\b|\bwhen you say\b)"
    rf"|{DEFER_RU}[^.\n]{{0,40}}{FINISH_RU}|{FINISH_RU}\w*[^.\n]{{0,40}}{DEFER_RU}"
    r"|(?:\u0437\u0430\u043a\u0440\u044b\u0442\u044c|\u0434\u043e\u0434\u0435\u043b\u0430\u0442\u044c"
    r"|\u0438\u0441\u043f\u0440\u0430\u0432\u0438\u0442\u044c|\u043f\u043e\u0447\u0438\u043d\u0438\u0442\u044c"
    r"|\u043d\u0430\u043f\u0438\u0441\u0430\u0442\u044c)[^.\n]{0,40}\u043c\u043e\u0436\u043d\u043e",  # "to fix ... can"
    re.IGNORECASE,
)


def fix_offers(message: str) -> list[str]:
    """Each line of the answer that offers a fix instead of making it, at most three."""
    text = QUOTED.sub("", message)
    return [line.strip() for line in text.splitlines() if OFFER.search(line)][:3]
