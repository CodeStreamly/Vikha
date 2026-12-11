"""What the answer's own commands printed as errors or warnings is not kept quiet: each is accounted for.

When a Bash call of the answer (`this_answer.py`) printed a line with `Traceback`, `Error:`, `FAILED`, `fatal:`,
`warning:`, `conflict` or `mismatch`, the answer ends with a line "Along the way: ..." (or the same in Russian, the
owner's language) where each item is fixed (with the proof), recorded (a task file, or `file:line` `@knownIssue`), or
not a problem (why); "Along the way: nothing" when none. Only local Bash calls count, and not those that only print
a file (`cat`, `head`, `grep`...): a file's text is not something that happened. The nudge names the agent's own
commands and a count, never the output, which others may have written.
"""

from __future__ import annotations

import re
from pathlib import Path

from this_answer import calls

TROUBLE = re.compile(r"Traceback|\berror:|\bFAILED\b|\bfatal:|\bwarning:|\bconflict|\bmismatch", re.IGNORECASE)
READERS = frozenset({"cat", "head", "tail", "less", "grep", "rg", "sed", "awk", "wc", "ls", "find", "diff"})
ALONG_RU = bytes.fromhex("d09fd0bed0bfd183d182d0bdd0be").decode()  # "Along the way" in Russian: the owner's language
ACCOUNTED = re.compile(rf"^\W*(?:Along the way|{ALONG_RU})\W*:", re.IGNORECASE | re.MULTILINE)


def troubled(transcript: Path) -> list[tuple[str, int]]:
    """Each Bash command of the answer that printed error or warning lines, with how many."""
    found: list[tuple[str, int]] = []
    for call in calls(transcript):
        command = call.tool_input.get("command")
        words = command.split() if isinstance(command, str) else []
        if call.name != "Bash" or not words or words[0] in READERS:
            continue
        lines = sum(1 for line in call.result.splitlines() if TROUBLE.search(line))
        if lines:
            found.append((" ".join(words)[:80], lines))
    return found


def unaccounted(message: str, transcript: Path) -> str | None:
    """The nudge for errors and warnings the answer does not account for, or None."""
    found = troubled(transcript)
    if not found or ACCOUNTED.search(message):
        return None
    named = "; ".join(f"`{command}` ({lines} lines)" for command, lines in found[:3])
    return (
        f'commands of this answer printed errors or warnings ({named}) and it has no line "Along the way: ...": '
        "for each, fixed (with the proof), recorded (a task file or file:line @knownIssue), or not a problem (why); "
        '"Along the way: nothing" when none of them matters'
    )
