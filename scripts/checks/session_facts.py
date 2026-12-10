"""What an agent working here is told about its own session, and the one check on what it claims at the end.

Claude Code hooks (`.claude/settings.json`) that hold a long session to what was read and run in it.

- `start` (SessionStart, also after a resume or a compaction): the time, HEAD, the branch, how many files differ,
  the product version, and that nothing outside the repository (Docker, the local Supabase, the network, GitHub)
  has been checked in this session, so whatever was said about it earlier is stale.
- `prompt` (UserPromptSubmit; fast, no network): notes HEAD at the start of the turn and, from 150,000 tokens of
  context and then at every further 100,000, says the session is long; the owner sees that line too.
- `stop` (Stop): an answer that says the checks are green while the working tree is not the one a full green run of
  `scripts/quality.sh` recorded, or that says it committed while HEAD has not moved this turn, or that leaves a file
  the owner named by path unread (`read_whole.py`), work done with the task list untouched
  (`todo_list.py`), is blocked once with the reason. The soft findings
  (`nudges.py`) come back as context, not a block. It never loops (`stop_hook_active`), waits while background
  tasks run, and never judges an answer that claims none of it. The claims are found by English and Russian
  keywords only: this is the fast path, and an answer in another language ("gotowe, zacommitowane") passes it; the
  Stop hook of type `prompt` in `.claude/settings.json` judges the same claims by meaning, in any language.
- `context7` (PostToolUse on the Context7 tools): notes that this session has read current documentation.
- `migration` (PreToolUse on Write, Edit, MultiEdit): a migration or a rollback (a `.sql` file in a `migrations` or
  `rollbacks` folder) is written only after Context7 was asked in this session how to do it right for the
  PostgreSQL and Supabase versions in use; Claude Code's own files wait for their docs page (`claude_docs.py`).

    python scripts/checks/session_facts.py start|prompt|stop|context7|migration
"""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
from datetime import datetime
from pathlib import Path

from claude_docs import unread_page
from commit_gate import green_tree, worktree_tree
from english import target
from nudges import nudges, peer
from parsing import Json, deny, parse_json, stdin_text
from read_whole import unread
from repo import ROOT, git
from this_answer import NOT_A_TURN
from todo_list import untracked
from unverified import QUOTED

LEVELS = {
    "migration": "deny",
    "stop": "deny a false claim, nudge the rest",
}  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

FIRST = 150_000
EVERY = 100_000
TAIL = 400_000  # bytes read from the end of the transcript: the last answer's usage is always there
GREEN_CLAIM = re.compile(
    r"\b(?:all|every)\b[^.\n]{0,40}\b(?:green|passed)\b|quality\.sh[^.\n]{0,60}\b(?:green|passed)\b"
    r"|\b\d+\s+(?:of|\u0438\u0437)\s+\d+\b[^.\n]{0,25}(?:green|\u0437\u0435\u043b\u0451\u043d)|\b\u0432\u0441\u0435\b[^.\n]{0,30}\u0437\u0435\u043b\u0451\u043d",
    re.IGNORECASE,
)
COMMIT_RU = (  # "committed", "made a commit", "commit <hash>" in Russian, spelled as escapes: the code is English only
    r"\u0437\u0430\u043a\u043e\u043c\u043c\u0438\u0442\u0438\u043b\w*"
    r"|\u0441\u0434\u0435\u043b\u0430\u043b \u043a\u043e\u043c\u043c\u0438\u0442"
    r"|\u043a\u043e\u043c\u043c\u0438\u0442\s+`?[0-9a-f]{7,}"
)
COMMIT_CLAIM = re.compile(rf"(?<![\w-])(?:committed|{COMMIT_RU})", re.IGNORECASE)
SCHEMA_FILE = re.compile(r"(?:^|/)(?:migrations|rollbacks)/[^/]+\.sql$", re.IGNORECASE)
NEGATION = re.compile(r"(?:\bnot|n't|\b\u043d\u0435|\b\u0431\u0435\u0437|\bnothing)\s*$", re.IGNORECASE)


def state(session_id: str, kind: str) -> Path:
    """A small per-session file outside the repository (the temporary folder, this user only)."""
    safe = re.sub(r"[^\w-]", "_", session_id) or "none"
    return Path(tempfile.gettempdir()) / f"vikha-session.{os.getuid()}.{safe}.{kind}"


def start(event: dict[str, Json], root: Path) -> str:
    """SessionStart: the facts a session begins from, and that nothing outside the repository is checked yet."""
    head = git(root, "rev-parse", "--short", "HEAD") or "none"
    branch = git(root, "branch", "--show-current") or "detached"
    changed = len([line for line in git(root, "status", "--porcelain").splitlines() if line])
    version_file = root / "version.txt"
    version = version_file.read_text().strip() if version_file.is_file() else "unknown"
    source = event.get("source")
    began = source if isinstance(source, str) else "start"
    now = f"{datetime.now().astimezone():%Y-%m-%d %H:%M %Z}"
    text = (
        f"Session facts ({began}): now {now}; "
        f"HEAD {head} on {branch}, {changed} files differ from it; product version {version}. Nothing outside "
        "this repository (Docker, the local Supabase, the network, GitHub) has been checked in this session: what "
        "was said about it earlier is stale, so try it before stating it. A fact comes from what was read or run "
        "now, not from memory or a summary. Any fact about a library, framework, tool or platform (its API, options, "
        "versions, how to write a migration or a rollback) is checked in Context7 before it is used."
    )
    answer: Json = {"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": text}}
    return json.dumps(answer)


def context_tokens(transcript: Path) -> int:
    """The context's size at the last answer, from that answer's usage in the session's transcript."""
    if not transcript.is_file():
        return 0
    with transcript.open("rb") as f:
        f.seek(max(0, transcript.stat().st_size - TAIL))
        tail = f.read().decode("utf-8", "replace")
    for line in reversed(tail.splitlines()):
        row = parse_json(line) if '"usage"' in line else None
        if not isinstance(row, dict) or row.get("type") != "assistant" or row.get("isSidechain") is True:
            continue
        message = row.get("message")
        usage = message.get("usage") if isinstance(message, dict) else None
        if isinstance(usage, dict):
            keys = ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
            total = sum(value for key in keys if isinstance(value := usage.get(key), int))
            if total:
                return total
    return 0


def long_session(session_id: str, transcript: Path) -> str:
    """At 150,000 tokens and once at every further 100,000: the session is long. "" otherwise and when said."""
    tokens = context_tokens(transcript)
    if tokens < FIRST:
        return ""
    step = str(1 + (tokens - FIRST) // EVERY)
    said = state(session_id, "step")
    if said.is_file() and said.read_text() == step:
        return ""
    said.write_text(step)
    return (
        f"The session is long: about {tokens // 1000}k tokens of context. Start new work in a new session; Claude "
        "Code compacts it on its own window for the model, keeping the owner's words (compact_state.py)."
    )


def prompt(event: dict[str, Json], root: Path) -> str | None:
    """UserPromptSubmit: note HEAD for this turn (a peer message or a task notification starts none); say once per
    step when the session has grown long."""
    session = event.get("session_id")
    session_id = session if isinstance(session, str) else ""
    text = event.get("prompt")
    head, stopped = state(session_id, "head"), state(session_id, "stopped")
    turn = not (isinstance(text, str) and any(mark in text for mark in NOT_A_TURN))
    if turn and (not head.is_file() or (stopped.is_file() and stopped.read_text())):  # mid-answer: no new turn
        head.write_text(git(root, "rev-parse", "HEAD"))
        stopped.write_text("")
    path = event.get("transcript_path")
    notice = long_session(session_id, Path(path)) if isinstance(path, str) else ""
    context = "\n".join(part for part in (notice, peer(text) if isinstance(text, str) else "") if part)
    if not context:
        return None
    output: Json = {"hookEventName": "UserPromptSubmit", "additionalContext": context}
    answer: Json = {"systemMessage": notice, "hookSpecificOutput": output} if notice else {"hookSpecificOutput": output}
    return json.dumps(answer)


def claims(pattern: re.Pattern[str], text: str) -> bool:
    """Does the text make the claim, not merely deny it ("not committed", or the same in Russian)?"""
    return any(not NEGATION.search(text[max(0, m.start() - 12) : m.start()]) for m in pattern.finditer(text))


def problems(message: str, session_id: str, root: Path) -> list[str]:
    """What the answer claims that the repository does not bear out."""
    found = []
    message = QUOTED.sub("", message)  # a quoted claim describes the check, it does not make the claim
    if claims(GREEN_CLAIM, message) and green_tree(root) != worktree_tree(root):
        found.append(
            "it says the checks are green, but the working tree is not the one a full green run of "
            "`bash scripts/quality.sh` recorded (.quality-reports/green): run it, or say what is not green"
        )
    before = state(session_id, "head")
    if claims(COMMIT_CLAIM, message) and before.is_file() and before.read_text() == git(root, "rev-parse", "HEAD"):
        found.append(
            "it says a commit was made, but HEAD has not moved since this turn began: commit, or say it was not"
        )
    return found


def stop(event: dict[str, Json], root: Path) -> str | None:
    """Stop: block the answer once when a claim in it does not hold; nudge it once for a soft finding."""
    message, working, session = (
        event.get("last_assistant_message"),
        event.get("background_tasks"),
        event.get("session_id"),
    )
    session_id = session if isinstance(session, str) else ""
    hard = problems(message, session_id, root) if isinstance(message, str) and not working else []
    path = event.get("transcript_path")
    transcript = Path(path) if isinstance(path, str) else None
    soft = nudges(message, transcript, root) if isinstance(message, str) and not working else []
    hard += unread(transcript) if transcript is not None and not working else []
    hard += untracked(transcript) if transcript is not None and not working else []
    if event.get("stop_hook_active") is True or not (hard or soft):
        state(session_id, "stopped").write_text("stopped")
        return None
    text = "Before this answer goes out: " + "; ".join(hard + soft) + "."
    answer: Json = (
        {"decision": "block", "reason": text}
        if hard
        else {"hookSpecificOutput": {"hookEventName": "Stop", "additionalContext": text}}
    )
    return json.dumps(answer)


def context7(event: dict[str, Json], root: Path) -> None:
    """PostToolUse on a Context7 tool: this session has read current documentation."""
    del root
    session = event.get("session_id")
    tool_input = event.get("tool_input")
    asked = tool_input if isinstance(tool_input, dict) else {}
    line = f"{asked.get('libraryId', '')} {asked.get('query', '')}".replace("\n", " ").lower()
    with state(session if isinstance(session, str) else "", "context7").open("a", encoding="utf-8") as log:
        log.write(line + "\n")


def migration(event: dict[str, Json], root: Path) -> str | None:
    """PreToolUse on a write: Claude Code's own files wait for their docs page, a migration for any Context7 query."""
    tool_input = event.get("tool_input")
    relative = target(tool_input, root) if isinstance(tool_input, dict) else None
    session = event.get("session_id")
    asked = state(session if isinstance(session, str) else "", "context7")
    if relative is None:
        return None
    if (unread := unread_page(relative, asked)) is not None:
        return deny(unread)
    if not SCHEMA_FILE.search(relative) or asked.is_file():
        return None
    return deny(
        f"{relative} is a migration or a rollback: first ask Context7 (resolve-library-id, then query-docs) how to "
        "write it right for the PostgreSQL and Supabase versions in use (locks, transactions, a forward-only "
        "change, how it is undone), then write it. Migrations already committed are never edited."
    )


def main(argv: list[str], root: Path = ROOT) -> int:
    """`start`, `prompt` or `stop`: read the event on stdin, answer on stdout. A hook never fails the session."""
    if argv[1:] not in (["start"], ["prompt"], ["stop"], ["context7"], ["migration"]):
        print(__doc__, file=sys.stderr)
        return 2
    event = parse_json(stdin_text())
    if not isinstance(event, dict):
        return 0
    handlers = {"start": start, "prompt": prompt, "stop": stop, "context7": context7, "migration": migration}
    answer = handlers[argv[1]](event, root)
    if answer:
        print(answer)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
