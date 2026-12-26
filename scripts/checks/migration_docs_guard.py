# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A migration or its rollback is written only after this agent asked Context7 how, within the hour.

The owner's rule (`.claude/rules/agents/context7.md`): a migration and its rollback are written only
after Context7 was asked how to do them right for the PostgreSQL and Supabase versions in use. Facts written here
would go stale, so the hook holds none: its refusal only sends the agent to Context7.

- `hook` (PreToolUse on Write, Edit, MultiEdit and Bash, level deny): refuses a write to a file under
  `apps/gantt/supabase/migrations/` or `apps/gantt/supabase/rollbacks/`, and a `supabase migration ...` or
  `supabase db diff|push`, unless the same session and agent asked Context7 within the last hour.
- `record` (PostToolUse on the `query-docs` of any Context7 server, however many are connected): a
  question on a Supabase or PostgreSQL library about migrations or rollbacks marks the asker. The mark is a file named
  by `session_id` and `agent_id` (a subagent's own id; the docs do not say a subagent shares the session's id, so each
  agent asks for itself) in the user's temporary folder, holding the time of the question.

    python scripts/checks/migration_docs_guard.py hook|record     the event on stdin, as the hook gets it
"""

from __future__ import annotations

import itertools
import re
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from calls import bash_command, run
from parsing import Json, deny, stdin_text
from repo import ROOT
from shell_commands import commands

LEVELS = {"hook": "deny", "record": "nudge"}  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
STORE = ROOT / ".git" / "vikha-context7"  # always there, never tracked; a temp folder may be missing for a hook
FRESH = timedelta(hours=1)
GUARDED = ("/apps/gantt/supabase/migrations/", "/apps/gantt/supabase/rollbacks/")
WRITES = frozenset({"Write", "Edit", "MultiEdit"})
LAUNCHERS = frozenset({"npx", "pnpx", "bunx", "pnpm", "yarn", "exec", "dlx"})  # words that run the CLI before its name
QUESTION = re.compile(r"mcp__[\w-]*[Cc]ontext7[\w-]*__query-docs")
LIBRARY = re.compile(r"supabase|postgres", re.IGNORECASE)
TOPIC = re.compile(r"migrat|rollback|roll back|revert|\bdown\b", re.IGNORECASE)
UNSAFE = re.compile(r"[^A-Za-z0-9_-]")
REASON = (
    "A migration or its rollback is written only after asking Context7, every time: its resolve-library-id "
    "for Supabase and for PostgreSQL, then its query-docs on how to do this migration and its rollback "
    "right for the versions in use (locks, transactions, the rows already there, the way back). This hook gives "
    "no facts of its own, since they go stale; ask, then try again."
)


def mark_of(event: dict[str, Json], store: Path) -> Path:
    """The file that marks the asker: the session and the agent (`main` for the session itself), made safe as a name."""
    session, agent = event.get("session_id"), event.get("agent_id")
    name = f"{session if isinstance(session, str) else ''}-{agent if isinstance(agent, str) else 'main'}"
    return store / UNSAFE.sub("_", name)


def record(event: dict[str, Json], store: Path, now: datetime) -> None:
    """Mark the asker when the call was a Context7 question on migrations or rollbacks of Supabase or PostgreSQL."""
    tool_input = event.get("tool_input")
    found = tool_input if isinstance(tool_input, dict) else {}
    library, query = found.get("libraryId"), found.get("query")
    tool = event.get("tool_name")
    if not isinstance(tool, str) or not isinstance(library, str) or not isinstance(query, str):
        return
    if QUESTION.fullmatch(tool) and LIBRARY.search(library) and TOPIC.search(query):
        store.mkdir(parents=True, exist_ok=True)
        mark_of(event, store).write_text(str(int(now.timestamp())), encoding="utf-8")


def asked(event: dict[str, Json], store: Path, now: datetime) -> bool:
    """Did this session's agent ask within the hour? The mark holds the question's time in whole seconds since
    the epoch; a mark that holds anything else is no question."""
    mark = mark_of(event, store)
    text = mark.read_text(encoding="utf-8") if mark.is_file() else ""
    return text.isdigit() and now.timestamp() - int(text) <= FRESH.total_seconds()


def writes_migration(event: dict[str, Json]) -> bool:
    """Is the call a write to a migration or a rollback file? A relative path is read from the call's folder, and
    the case of its letters does not count: the disk reads `Supabase/Migrations` as the same folder."""
    tool_input, cwd = event.get("tool_input"), event.get("cwd")
    raw = tool_input.get("file_path") if isinstance(tool_input, dict) else None
    if event.get("tool_name") not in WRITES or not isinstance(raw, str):
        return False
    path = Path(cwd if isinstance(cwd, str) else ROOT) / raw
    return any(part in path.resolve().as_posix().casefold() for part in GUARDED)


def runs_migration(event: dict[str, Json]) -> bool:
    """Does the Bash line run `supabase migration ...` or `supabase db diff|push`, as the shell reads it?"""
    line, cwd = bash_command(event), event.get("cwd")
    if line is None:
        return False
    for command in commands(line, Path(cwd) if isinstance(cwd, str) else ROOT):
        names = [Path(word).name for word in command.words]
        program = next((index for index, name in enumerate(names) if name not in LAUNCHERS), len(names))
        if names[program : program + 1] != ["supabase"]:
            continue
        rest = [word for word in names[program + 1 :] if not word.startswith("-")]
        pairs = list(itertools.pairwise(rest))
        if "migration" in rest or ("db", "diff") in pairs or ("db", "push") in pairs:
            return True
    return False


def decide(event: dict[str, Json], store: Path, now: datetime) -> str | None:
    """The reason to refuse a migration or rollback this agent did not ask Context7 about, else None."""
    if not (writes_migration(event) or runs_migration(event)) or asked(event, store, now):
        return None
    return REASON


def main(argv: list[str]) -> int:
    """`hook` judges the call, `record` marks a question; anything else prints the usage."""
    if argv[1:] == ["hook"]:
        return run(stdin_text(), lambda event: deny(r) if (r := decide(event, STORE, datetime.now(UTC))) else None)
    if argv[1:] == ["record"]:
        return run(stdin_text(), lambda event: record(event, STORE, datetime.now(UTC)))
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
