"""Instructions state the current fact once: no date or name of who decided it, no story of how it came to be.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`) over the files an agent loads
as instructions: every `AGENTS.md`, `CLAUDE.md` and `CLAUDE.local.md`, and `.claude/rules/`. Level nudge: the write
goes through and the agent is told, as `additionalContext`, to rewrite a line it adds with one of these signs (a
line already there may stay or go, so removing one is never flagged):

- an attribution with a date: the owner or the PO within a few words of a date (`(the owner, 10 Dec 2026)`);
- a dated decision: `decided`, `decision`, `agreed`, `approved` right before a date (`decided on 8 Dec 2026`);
- an attribution to the owner: `the owner said`, `decided`, `asked`, `wanted`, `chose`, `agreed`, `approved`;
- a story of the rule: `written after`, `added after`, `introduced after`, `previously`.

Code spans, quotes and fenced code blocks are examples, not statements, and are left out. The history of a rule
lives in git and in its task file. The pytest suite also scans the repository's own instruction files with
`findings`.

    python scripts/checks/attribution_guard.py hook
"""

from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

from calls import file_call, main_of
from guarded import matches
from parsing import Json, context
from repo import ROOT

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

INSTRUCTIONS = ("**/AGENTS.md", "**/CLAUDE.md", "**/CLAUDE.local.md", ".claude/rules/**")
MONTH = (
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?"
    r"|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b\.?"
)
DATE = (
    rf"(?:\b\d{{1,2}}\s+{MONTH}(?:\s+\d{{4}})?|\b{MONTH}\s+\d{{1,2}}\b(?:,?\s+\d{{4}})?|\b{MONTH}\s+\d{{4}}"
    r"|\b\d{4}-\d{2}-\d{2})"
)
WHO = r"(?:\b[Oo]wner\b|\bPO\b)"
SIGNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("an attribution with a date", re.compile(rf"{WHO}[^.\n]{{0,40}}?{DATE}|{DATE}[^.\n]{{0,40}}?{WHO}")),
    ("a dated decision", re.compile(rf"\b(?:[Dd]ecided|[Dd]ecision|[Aa]greed|[Aa]pproved)\b[^.\n]{{0,15}}?{DATE}")),
    (
        "an attribution to the owner",
        re.compile(rf"{WHO}\s+(?:has\s+|had\s+)?(?:said|decided|asked|wanted|chose|agreed|approved)\b"),
    ),
    ("a story of the rule", re.compile(r"\b(?:[Ww]ritten|[Aa]dded|[Ii]ntroduced)\s+after\b|\b[Pp]reviously\b")),
)
EXAMPLES = re.compile(r"`[^`\n]*`|\"[^\"\n]*\"|\u00ab[^\u00bb\n]*\u00bb")
FENCE = re.compile(r"^\s*(?:```|~~~)")


def statements(text: str) -> list[str]:
    """Each line of `text` outside fenced code blocks, with its code spans and quotes taken out."""
    found: list[str] = []
    fenced = False
    for line in text.splitlines():
        if FENCE.match(line):
            fenced = not fenced
        elif not fenced:
            found.append(EXAMPLES.sub("", line))
    return found


def findings(text: str) -> list[tuple[str, str]]:
    """Each line of `text` that carries a sign, as (what the sign is, the line)."""
    return [(what, line.strip()) for line in statements(text) for what, sign in SIGNS if sign.search(line)]


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """What is wrong with a call that writes a dated attribution or a story into an instruction file, else None."""
    call = file_call(event, root)
    if call is None or not matches(call.relative, INSTRUCTIONS):
        return None
    before = Counter(findings(call.before))
    new = [found for found, n in Counter(findings(call.after)).items() if n > before[found]]
    if not new:
        return None
    what, line = new[0]
    return (
        f"{call.relative}: {what} in {line[:160]!r}. Instructions state the current fact once: no date or name "
        "of who decided it, no story of how the rule came to be; that history lives in git and the task file. "
        "Write the rule as it holds now (Docs/Quality.md -> Hooks)."
    )


def nudge(event: dict[str, Json]) -> str | None:
    """The hook's answer: the finding as context for the agent, never a deny."""
    found = decide(event)
    return context("PreToolUse", found) if found is not None else None


main = main_of(nudge, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
