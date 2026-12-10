"""Claude Code's own files are written only after their live docs page was read in this session.

Each kind of file (settings and hooks, subagents, skills, workflows, commands, output styles) has its page in the
Claude Code docs; the PreToolUse write hook (`session_facts.py migration`) refuses the write until a Context7 query to
those docs (`CLAUDE_DOCS`) asked about that kind of file. The queries are logged per session by
`session_facts.py context7`. Memory and earlier sessions do not count: the docs change.
"""

from __future__ import annotations

import re
from pathlib import Path

CLAUDE_DOCS = "/websites/code_claude"  # the Context7 id of the Claude Code docs
# Each kind of Claude Code file and the docs page (with the words a query about it holds) read before writing it.
CLAUDE_FILES: list[tuple[re.Pattern[str], tuple[str, tuple[str, ...]]]] = [
    (
        re.compile(r"^\.claude/settings(?:\.local)?\.json$"),
        ("hooks.md, settings.md", ("hook", "setting", "permission")),
    ),
    (re.compile(r"^\.claude/agents/"), ("sub-agents.md", ("subagent", "sub-agent"))),
    (re.compile(r"^\.claude/skills/"), ("skills.md", ("skill",))),
    (re.compile(r"^\.claude/workflows/"), ("workflows", ("workflow",))),
    (re.compile(r"^\.claude/commands/"), ("slash-commands.md", ("command",))),
    (re.compile(r"^\.claude/output-styles/"), ("output-styles.md", ("output style", "output-style"))),
]


def page_of(relative: str) -> tuple[str, tuple[str, ...]] | None:
    """The docs page and its query words for a Claude Code file; None for any other file."""
    return next((page for pattern, page in CLAUDE_FILES if pattern.search(relative)), None)


def unread_page(relative: str, asked: Path) -> str | None:
    """Why the write must wait for the docs, or None when the page was read (or the file is not Claude Code's)."""
    page = page_of(relative)
    if page is None:
        return None
    lines = asked.read_text(encoding="utf-8").splitlines() if asked.is_file() else []
    if any(CLAUDE_DOCS in line and any(word in line for word in page[1]) for line in lines):
        return None
    return (
        f"{relative} is Claude Code's own configuration: first read its live docs page ({page[0]}) through "
        f"Context7 ({CLAUDE_DOCS}, a query about {', '.join(page[1])}), then write it from what the page says"
    )
