# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What every session reads, held to a budget: part of the quality stage `rules` (`rules_graph.py`).

Claude Code reads a rule with no `paths:` at the start of every session, beside `CLAUDE.md` and the `AGENTS.md` it
imports (https://code.claude.com/docs/en/memory). The stage fails:

- the rules read every session together longer than `ALWAYS` characters, naming their total and the largest: the
  way down is a `paths:` for a rule about some files, or a skill for a procedure (`agents/writing-rules.md`);
- an entry file (`ENTRIES`) longer than `ENTRY_LIMIT` lines, the size Anthropic's docs advise for a CLAUDE.md.

Each number lives here and nowhere else.
"""

from __future__ import annotations

from pathlib import Path

from repo import text_of

ALWAYS = 18_000  # characters of the rules read every session, line ends counted: change it here and nowhere else
ENTRIES = ("AGENTS.md", "CLAUDE.md")
ENTRY_LIMIT = 200  # lines of an entry file: Anthropic's advice for a CLAUDE.md


def always_problems(sizes: dict[str, int]) -> list[str]:
    """The rules read every session (their place and size in characters), against the budget."""
    total = sum(sizes.values())
    if total <= ALWAYS:
        return []
    largest, size = max(sizes.items(), key=by_size)
    how = "give a rule about some files its `paths:`, or move a procedure into a skill"
    over = f"the rules read every session hold {total} characters, over the budget of {ALWAYS}"
    return [f"{largest}:1: {over}; the largest is this one ({size}): {how}"]


def by_size(item: tuple[str, int]) -> tuple[int, str]:
    """A rule's place and size, ordered by size, then by place."""
    return item[1], item[0]


def entry_problems(root: Path) -> list[str]:
    """Each entry file of `root` longer than its limit."""
    found: list[str] = []
    for name in ENTRIES:
        length = len((text_of(root / name) or "").splitlines())
        if length > ENTRY_LIMIT:
            found.append(f"{name}:{length}: {length} lines, over the {ENTRY_LIMIT} advised for an entry file")
    return found
