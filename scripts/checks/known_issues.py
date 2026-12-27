# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every known-issue mark names its open issue: the quality stage `known-issues`.

A defect left in the code is marked at the spot, `@knownIssue <category> - <summary> (#n)`, and the issue it names
is open on the board (`.claude/rules/agents/defects.md`). This reads every mark in TypeScript, `.mjs` and Python and
fails one that names no issue, one whose issue is closed, one the board does not hold, and one of the category
`security`: a hole not fixed yet is told only in its private advisory, never in the public code. The states come
from the task copy (`Docs/Tasks/<status>/<n> <title>.md`, written by `tasks_pull.py`); where the copy is absent
(GitHub Actions) they come from GitHub. A mark inside a string (a lint rule's test input) is not a mark.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

from parsing import firsts, group, parse_json
from repo import ROOT, scan, text_of

SUFFIXES = frozenset({".ts", ".mjs", ".py"})
EXCLUDED: tuple[str, ...] = ("apps/gantt/design-system/",)
CLOSED = "Done"
MARK = re.compile(r"^\s*(/\*\*|\*|#|//)?\s*@knownIssue\b(.*)$")
ISSUE = re.compile(r"#(\d+)\b")
SECURITY = re.compile(r"^:?\s*security\b", re.IGNORECASE)
UNREAD = "No task copy (Docs/Tasks/) and GitHub cannot be asked: run tasks_pull.py"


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


def copy_states(copy: Path) -> dict[int, str] | None:
    """Each issue of the task copy and its status's folder, or None when there is no copy."""
    if not copy.is_dir():
        return None
    states: dict[int, str] = {}
    for task in copy.glob("*/*.md"):
        number = task.name.split(" ", 1)[0]
        if number.isdigit():
            states[int(number)] = task.parent.name
    return states


def github_states() -> dict[int, str] | None:
    """Each issue of the repository from GitHub, open or `Done`, or None when GitHub cannot be asked."""
    command = ["gh", "issue", "list", "--state", "all", "--limit", "5000", "--json", "number,state"]
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)  # noqa: S603
    if done.returncode != 0:
        return None
    answer = parse_json(done.stdout)
    if not isinstance(answer, list):
        return None
    states: dict[int, str] = {}
    for item in answer:
        if not isinstance(item, dict):
            continue
        number = item.get("number")
        if isinstance(number, int):
            states[number] = CLOSED if item.get("state") == "CLOSED" else "open"
    return states


def board_states(root: Path) -> dict[int, str] | None:
    """Each issue's state from the task copy, else from GitHub, or None when neither can be read."""
    states = copy_states(root / "Docs/Tasks")
    return github_states() if states is None else states


def problem(mark: str, states: dict[int, str]) -> str | None:
    """Why the mark does not stand on an open issue, or None when it does."""
    if SECURITY.match(mark):
        return "security: a hole is told only in its private advisory, never in the code (agents/defects.md)"
    numbers = [int(n) for n in firsts(ISSUE, mark)]
    if not numbers:
        return "names no issue: write the open issue it waits on, (#n)"
    for number in numbers:
        state = states.get(number)
        if state is None:
            return f"#{number} is not on the board: name an open issue"
        if state == CLOSED:
            return f"#{number} is closed: fix the code and drop the mark, or name the open issue"
    return None


def findings(path: Path, root: Path, states: dict[int, str]) -> list[str]:
    """Each mark of the file that does not stand on an open issue, by line."""
    relative = path.relative_to(root).as_posix()
    if path.suffix not in SUFFIXES or relative.startswith(EXCLUDED):
        return []
    text = text_of(path)
    if text is None:
        return []
    found = [(row, problem(mark, states)) for row, mark in marks(text)]
    return [f"{relative}:{row}: @knownIssue {why}" for row, why in found if why is not None]


def check() -> int:
    states = board_states(ROOT)
    if states is None:
        print(UNREAD, file=sys.stderr)
        return 1
    known = states
    return scan(lambda path: findings(path, ROOT, known), "known-issue marks without an open issue")


if __name__ == "__main__":
    sys.exit(check())
