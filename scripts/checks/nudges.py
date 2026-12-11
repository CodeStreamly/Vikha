"""What the hooks say to the agent without holding it back: soft findings, acted on in the same turn.

`session_facts.py stop` blocks only a false claim (green, committed); these come back as context the agent acts on
(Stop's `hookSpecificOutput.additionalContext`), once per answer: a loose end (`unverified.py`), a fix offered
instead of made (`offers.py`), a typed question (`questions.py`), errors or warnings not accounted for
(`along_the_way.py`), a claim of no access with no failed call (`access.py`), a rule or guard changed without
sweeping its twins (`sweep.py`). On UserPromptSubmit, a message from another agent session gets `PEER`. Keyword
checks in English and Russian are the fast path; an answer in another language passes them, and the Stop hook of
type `prompt` judges it by meaning.
"""

from __future__ import annotations

from pathlib import Path

from access import tried, untried
from along_the_way import unaccounted
from offers import fix_offers
from questions import typed_questions
from repo import ROOT
from sweep import unswept
from unverified import loose_ends

PEER_MARK = "<cross-session-message"
PEER = (
    "A message from another agent session: answer every question in it and decide every proposal (think it "
    "through and do it, or decline it with the reason); reply to the sender with SendMessage to its from address "
    "only when the reply carries an answer, a declined proposal or a finding of yours, never a bare acknowledgement; "
    "tell the owner in one line what was taken and what was not."
)


def peer(prompt: str) -> str:
    """The instruction for a message from another agent session, or "" for any other prompt."""
    return PEER if PEER_MARK in prompt else ""


def nudges(message: str, transcript: Path | None = None, root: Path = ROOT) -> list[str]:
    """Each soft finding in the answer, with what to do instead."""
    found = [
        f"it leaves {point!r} unchecked without saying why: check it now with the tools, or give the reason on "
        "that point (only the owner can see it, he said not to, or it was tried and failed, with the error); "
        "what waits on another agent or person is a task, not an unchecked point"
        for point in loose_ends(message, failed=tried(transcript))
    ]
    found += [
        f"it offers a fix ({line!r}) instead of making it: fix it now, test first, or mark it at the spot "
        '(@knownIssue, @refactor) or as a task in Docs/Tasks/Backlog, and say "fixed" with the proof or '
        '"marked" with file:line'
        for line in fix_offers(message)
    ]
    found += [
        f"it types a question ({line!r}): ask with AskUserQuestion now, or, if it is not his decision, fix it "
        "or record it as a task"
        for line in typed_questions(message)
    ]
    found += [n for n in (untried(message, transcript),) if n]
    if transcript is not None:
        found += [n for n in (unaccounted(message, transcript), unswept(message, transcript, root)) if n]
    return found
