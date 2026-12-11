"""What survives when Claude Code compacts a long session: the owner's own words, verbatim, and where the work stood.

Compaction replaces the conversation with a summary, and a summary drops exactly what matters most: the owner's
decisions in his own words, and which facts were read when. Two Claude Code hooks (`.claude/settings.json`) keep them:

- `save` (PreCompact, manual or auto): copies the owner's newest messages, up to `KEPT` characters, verbatim
  (a message longer than `LONGEST`, such as a pasted log, cut to it so it cannot push his older words out) and
  with their times, across earlier compactions (auto-compactions can follow each other with no message between),
  plus HEAD and `git status --short`, into `~/.claude/vikha-compact/<time>-<session>.md`, outside the repository
  (it is open source, and no add, forced or not, may take them), and prints the instructions the summary is
  written by (Claude Code reads a PreCompact hook's stdout as such, up to 10,000 chars). Their first line says how
  many messages were saved and where: that stdout is the only thing of a PreCompact hook the owner sees, after
  `/compact` (it discards `systemMessage`).
- `restore` (SessionStart with source `compact`): says the summary is no source, names the saved file, and puts back
  the end of the owner's words verbatim; its `systemMessage` shows the owner how many were put back.

Neither ever blocks a compaction: whatever goes wrong, the hook prints nothing it should not and exits 0.

Known limit: the hooks docs give `transcript_path` but do not document the rows inside; the owner's messages are
found by `origin.kind == "human"` and the `queued_command` attachment, as Claude Code writes them today. If that
format changes, `owner_words` finds nothing and the saved file says so; the tests pin the row shapes relied on.

    python scripts/checks/compact_state.py save|restore
"""

from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

from parsing import Json, parse_json, stdin_text
from repo import ROOT, git

FOLDER = Path.home() / ".claude" / "vikha-compact"  # outside the repository: no add, forced or not, can take it
RESTORED = 6000  # characters of the owner's words put back after a compaction
KEPT = 20000  # characters of the owner's newest words saved before one
LONGEST = 1500  # characters kept of one message: one paste fills at most a quarter of what is put back
INSTRUCTIONS = """Write the summary so that the next part of this session can trust it:
- Every decision and instruction of the owner, in his own words and with its time; never paraphrase a decision.
- Three lists: done (with commit ids), open, waiting for an answer (with the exact question and whom it waits for).
- Every fact with its source and the time it was read; after this compaction each one is stale until read again.
- Never state that a service, a container or a site is unavailable as a current fact: say when it was tried.
- Keep guesses marked as guesses.
- Name the files that hold the state: Docs/Tasks (the tasks), the code and the design system (the truth), and the
  saved copy of the owner's words: {saved}."""


def text_of(content: Json) -> str:
    """A message's text: a plain string, or the text blocks of a list."""
    if isinstance(content, str):
        return content
    blocks = content if isinstance(content, list) else []
    return "\n".join(t for b in blocks if isinstance(b, dict) and isinstance(t := b.get("text"), str))


def typed_by_owner(row: dict[str, Json]) -> str:
    """The text of a transcript row the owner typed: a turn of his own (`type` user), or a message he sent while a
    turn was running (an `attachment` of type `queued_command`); "" for any other row."""
    origin, message = row.get("origin"), row.get("message")
    if row.get("type") == "user" and isinstance(origin, dict) and origin.get("kind") == "human":
        return text_of(message.get("content")) if isinstance(message, dict) else ""
    queued = row.get("attachment")
    if row.get("type") != "attachment" or not isinstance(queued, dict) or queued.get("type") != "queued_command":
        return ""
    by = queued.get("origin")
    return text_of(queued.get("prompt")) if isinstance(by, dict) and by.get("kind") == "human" else ""


def cut(text: str) -> str:
    """At most `LONGEST` characters of one message, saying how many more there were."""
    rest = len(text) - LONGEST
    return f"{text[:LONGEST]}\n[{rest} more characters cut]" if rest > 0 else text


def owner_words(transcript: Path) -> list[tuple[str, str]]:
    """(time, text) of the owner's newest messages in the session, oldest first, up to `KEPT` characters in all,
    each cut to `LONGEST`.

    A compaction boundary does not reset the list: two auto-compactions can come with no message of his between them.
    """
    words: list[tuple[str, str]] = []
    if not transcript.is_file():
        return []
    with transcript.open(encoding="utf-8", errors="replace") as lines:  # streamed: a long session's file holds GBs
        rows = [parse_json(line) for line in lines if '"human"' in line]  # parse only rows the owner can have typed
    for row in rows:
        if not isinstance(row, dict):
            continue
        text = typed_by_owner(row)
        if text.strip():
            time = row.get("timestamp")
            words.append((time if isinstance(time, str) else "?", cut(text.strip())))
    kept: list[tuple[str, str]] = []
    size = 0
    for time, text in reversed(words):
        size += len(text)
        if size > KEPT and kept:
            break
        kept.append((time, text))
    return kept[::-1]


def private(path: Path, text: str) -> None:
    """Write `text` to `path` readable by this user alone, never through a symbolic link."""
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW
    with os.fdopen(os.open(path, flags, 0o600), "w", encoding="utf-8") as f:
        f.write(text)
    path.chmod(0o600)


def session_of(event: dict[str, Json]) -> str:
    """The session id, safe as part of a file name."""
    session = event.get("session_id")
    return re.sub(r"[^\w-]", "_", session if isinstance(session, str) else "") or "none"


def save(event: dict[str, Json], root: Path) -> str:
    """PreCompact: keep the owner's words and the repository's state; return the summary's instructions. A
    subagent's compaction (`agent_id`) keeps nothing: it carries the parent's session id and would overwrite its
    saved words."""
    if event.get("agent_id"):
        return ""
    path = event.get("transcript_path")
    words = owner_words(Path(path)) if isinstance(path, str) else []
    folder = FOLDER
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder.chmod(0o700)  # the owner's own words: readable by him alone
    saved = folder / f"{datetime.now().astimezone():%Y-%m-%d-%H%M%S}-{session_of(event)}.md"
    body = "\n\n".join(f"## {time}\n\n{text}" for time, text in words) or "(none in this session)"
    head, status = git(root, "log", "-1", "--format=%h %s"), git(root, "status", "--short")
    private(saved, f"# The owner's words before a compaction\n\nHEAD: {head}\n\n```\n{status}\n```\n\n{body}\n")
    private(folder / f"latest-{session_of(event)}", saved.name)
    newest_at = f", the newest from {words[-1][0]}" if words else ""
    shown = f"Saved {len(words)} of the owner's messages{newest_at} to {saved}.\n\n"
    return shown + INSTRUCTIONS.format(saved=saved)


def newest(saved: str) -> list[str]:
    """The newest whole messages of a saved file that fit in `RESTORED` characters, at least the newest one: a cut
    by characters began mid-message, inside an old paste, and read as his latest words."""
    messages = ["## " + part for part in saved.split("\n## ")[1:]]
    kept: list[str] = []
    for message in reversed(messages):
        if kept and sum(map(len, kept)) + len(message) > RESTORED:
            break
        kept.insert(0, message)
    return kept


def restore(event: dict[str, Json]) -> str | None:
    """SessionStart after a compaction: the summary is no source; here are the owner's own words."""
    if event.get("source") != "compact":
        return None
    latest = FOLDER / f"latest-{session_of(event)}"
    saved = FOLDER / latest.read_text().strip() if latest.is_file() else None
    if saved is None or not saved.is_file():
        return None
    kept = newest(saved.read_text(encoding="utf-8"))
    text = (
        "The conversation was just compacted. The summary is no source: every fact in it is stale until read "
        f"again. The owner's own words before the compaction are kept verbatim in {saved}; "
        f"their end follows.\n\n{chr(10).join(kept)}"
    )
    shown = f"Put back {len(kept)} of your messages saved before the compaction ({saved})."
    answer: Json = {
        "systemMessage": shown,
        "hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": text},
    }
    return json.dumps(answer)


def main(argv: list[str], root: Path = ROOT) -> int:
    """`save` or `restore`: read the event on stdin, answer on stdout, never block a compaction."""
    if argv[1:] not in (["save"], ["restore"]):
        print(__doc__, file=sys.stderr)
        return 2
    event = parse_json(stdin_text())
    if isinstance(event, dict):
        try:
            answer = save(event, root) if argv[1] == "save" else restore(event)
        except OSError as error:  # a full disk or a locked folder must not stop the compaction
            print(f"compact_state: {error}", file=sys.stderr)
            return 0
        if answer:
            print(answer)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
