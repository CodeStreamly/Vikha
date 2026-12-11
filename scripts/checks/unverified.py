"""An answer may leave a point unchecked only with the reason it cannot be checked now.

"Not verified" is no place for loose ends: what a tool can settle (read a file, grep, run a test or a script, open
the documentation in Context7, ask git) is settled before the answer. A point stays unchecked only when the same
point says why:

1. only the owner can see it (his device, his account, his yes);
2. the owner said not to do it;
3. it was tried and failed, with the error. "No access", "denied", "refused" or a 401/403/404 counts only when a
   tool call of this answer did fail (`access.py`).

Waiting on another agent, a job or a person is no reason: their pending result is a task, not an unchecked fact, so
it is dropped from the list and tracked as a task. The points are the text after "Not verified:" on its line and
each list item ("- ", "* ", "1. ") on the lines below it, up to a blank line or a heading. Used by the Stop hook of
`session_facts.py` (`nudges.py`).
"""

from __future__ import annotations

import re

from parsing import group

QUOTED = re.compile(r"«[^»]*»|\"[^\"]*\"|`[^`]*`")
SECTION = re.compile(
    r"(?:\u041d\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043e|Not verified|Unverified)\s*:(.*)$",
    re.IGNORECASE | re.MULTILINE,
)
ADMISSION = re.compile(
    r"\u043d\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u0438\u043b|"
    r"\u043d\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u044f\u043b|"
    r"\u043d\u0435 \u0441\u043c\u043e\u0442\u0440\u0435\u043b|"
    r"\u043d\u0435 \u043e\u0442\u043a\u0440\u044b\u0432\u0430\u043b|"
    r"\u043d\u0435 \u0437\u0430\u043f\u0443\u0441\u043a\u0430\u043b|"
    r"did not (?:check|verify|run|open)|\b(?:have not|haven't) (?:checked|verified|run|opened)",  # first person only:
    # "the files are not checked" relays someone else's gap, it admits nothing
    re.IGNORECASE,
)
CHECKERS_RU = [  # hook, script, nobody, not one, rule, check: who did not check, when it is not the agent
    bytes.fromhex(word).decode()
    for word in (
        "d185d183d0ba",
        "d181d0bad180d0b8d0bfd182",
        "d0bdd0b8d0bad182d0be",
        "d0bdd0b820d0bed0b4d0b8d0bd",
        "d0bfd180d0b0d0b2d0b8d0bbd0be",
        "d0bfd180d0bed0b2d0b5d180d0bad0b0",
        "d0bfd180d0bed0b3d0bed0bd",  # a run (of the checks)
        "d0bfd180d0b8d0b7d0bdd0b0d0bdd0b8",  # admission: the line speaks about one, it does not make one
    )
]
CHECKER = re.compile(
    r"\b(?:hook|script|nobody|no one|no check|rule|gate|run|admission)|" + "|".join(CHECKERS_RU), re.IGNORECASE
)
REASON = re.compile(  # Russian words are spelled as escapes: the sources are English only
    r"\u0442\u043e\u043b\u044c\u043a\u043e \u0442\u044b|"
    r"\u0443 \u0442\u0435\u0431\u044f|"
    r"\u0442\u0432\u043e[\u0439\u0435\u0451\u0438\u044f]|"
    r"\u0442\u044b \u0441\u043a\u0430\u0437\u0430\u043b|"
    r"\u0442\u044b \u043f\u0440\u043e\u0441\u0438\u043b|"
    r"\u043f\u0440\u043e\u0431\u043e\u0432\u0430\u043b|"
    r"\u043e\u0448\u0438\u0431\u043a|"
    r"only (?:you|the owner)|owner's|(?:owner|you|he) (?:said|asked)|"
    r"tried|error",
    re.IGNORECASE,
)
REFUSAL = re.compile(  # a reason only when a call of this answer did fail (access.py)
    r"\u043e\u0442\u043a\u0430\u0437|\u043d\u0435\u0442 \u0434\u043e\u0441\u0442\u0443\u043f\u0430|"
    r"refused|denied|no access|\b40[134]\b|\b50\d\b",
    re.IGNORECASE,
)
ITEM = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+(.*)$")
STOP = re.compile(r"^\s*(?:$|#)")
NOTHING_RU = bytes.fromhex("d0bdd0b8d187d0b5d0b3d0be").decode()  # the Russian word for "nothing"
NO_RU = bytes.fromhex("d0bdd0b5d182").decode()  # the Russian word for "no"
NONE = re.compile(  # a section that lists nothing ("Not checked: nothing", in English or Russian) has no point
    rf"^[\W_]*(?:nothing|none|n/a|{NOTHING_RU}|{NO_RU})[\W_]*$", re.IGNORECASE
)


def points(text: str) -> list[str]:
    """Each point of every "Not verified" section: the rest of its line, split at `;`, and the list items below."""
    found: list[str] = []
    listing = False
    for line in text.splitlines():
        section = SECTION.search(line)
        item = ITEM.match(line)
        if section:
            found += group(section).split(";")
            listing = True
        elif listing and item:
            found.append(group(item))
        elif STOP.match(line) or not item:
            listing = False
    return [point.strip() for point in found if point.strip() and not NONE.match(point)]


def reasoned(text: str, *, failed: bool) -> bool:
    """Does the point give a reason: one of the three, or a refusal when a call of this answer did fail?"""
    return bool(REASON.search(text)) or (failed and bool(REFUSAL.search(text)))


def loose_ends(message: str, *, failed: bool = False) -> list[str]:
    """Each unchecked point that gives no reason, as the answer wrote it."""
    text = QUOTED.sub("", message)
    found = [point for point in points(text) if not reasoned(point, failed=failed)]
    found += [
        line.strip()
        for line in text.splitlines()
        if (admitted := ADMISSION.search(line))
        and not CHECKER.search(line[max(0, admitted.start() - 40) : admitted.start()])
        and not SECTION.search(line)
        and not reasoned(line, failed=failed)
    ]
    return found[:3]
