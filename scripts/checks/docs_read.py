"""Which documentation this session has read, and the writes that wait for it. Used by `session_facts.py`.

- `context7` (PostToolUse on the Context7 tools) notes each read in a per-session log.
- `forget` (SessionStart after a compaction) empties the log: the summary no longer holds the pages read before it.
- `migration` (PreToolUse on Write, Edit, MultiEdit and Bash): a migration or a rollback (a `.sql` file in a
  `migrations` or `rollbacks` folder) is written only after Context7 was asked in this session how to do it right
  for the PostgreSQL and Supabase versions in use; Claude Code's own files wait for their docs page
  (`claude_docs.py`). A Bash call is judged by the files it writes (`shell_targets.targets`).
"""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path

from claude_docs import unread_page
from english import target
from parsing import Json, deny
from shell_commands import commands
from shell_targets import named, targets

SCHEMA_FILE = re.compile(r"(?:^|/)(?:migrations|rollbacks)/[^/]+\.sql$", re.IGNORECASE)


def state(session_id: str, kind: str) -> Path:
    """A small per-session file outside the repository (the temporary folder, this user only)."""
    safe = re.sub(r"[^\w-]", "_", session_id) or "none"
    return Path(tempfile.gettempdir()) / f"vikha-session.{os.getuid()}.{safe}.{kind}"


def session_of(event: dict[str, Json]) -> str:
    """The event's session id, or "" when it carries none."""
    session = event.get("session_id")
    return session if isinstance(session, str) else ""


def context7(event: dict[str, Json], root: Path) -> None:
    """PostToolUse on a Context7 tool: this session has read current documentation."""
    del root
    tool_input = event.get("tool_input")
    asked = tool_input if isinstance(tool_input, dict) else {}
    line = f"{asked.get('libraryId', '')} {asked.get('query', '')}".replace("\n", " ").lower()
    with state(session_of(event), "context7").open("a", encoding="utf-8") as log:
        log.write(line + "\n")


def forget(event: dict[str, Json]) -> None:
    """After a compaction: the reads before it no longer count."""
    state(session_of(event), "context7").unlink(missing_ok=True)


def written(event: dict[str, Json], root: Path) -> list[str]:
    """The files in the repository the call writes: the Write or Edit target, or a Bash command's write targets."""
    tool_input = event.get("tool_input")
    if not isinstance(tool_input, dict):
        return []
    if event.get("tool_name") != "Bash":
        relative = target(tool_input, root)
        return [relative] if relative is not None else []
    line, cwd = tool_input.get("command"), event.get("cwd")
    if not isinstance(line, str):
        return []
    found = commands(line, Path(cwd) if isinstance(cwd, str) else root)
    return [item.relative for one in found for item in targets(one, named(one, root), root) if item.relative]


def migration(event: dict[str, Json], root: Path) -> str | None:
    """PreToolUse on a write: Claude Code's own files wait for their docs page, a migration for any Context7 query."""
    asked = state(session_of(event), "context7")
    for relative in written(event, root):
        if (unread := unread_page(relative, asked)) is not None:
            return deny(unread)
        if SCHEMA_FILE.search(relative) and not asked.is_file():
            return deny(
                f"{relative} is a migration or a rollback: first ask Context7 (resolve-library-id, then query-docs) "
                "how to write it right for the PostgreSQL and Supabase versions in use (locks, transactions, a "
                "forward-only change, how it is undone), then write it. Migrations already committed are never edited."
            )
    return None
