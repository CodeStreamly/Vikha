"""While the session's task list has open items, the agent works on instead of stopping to wait.

A Claude Code Stop hook (`.claude/settings.json`). It reads the session's list, `tasks/<list>/*.json` (what
TaskCreate and TaskUpdate write; `<list>` is the shared one `CLAUDE_CODE_TASK_LIST_ID` names once it exists, else the
session id) under Claude Code's config folder: `CLAUDE_CONFIG_DIR`'s (another account's)
or `~/.claude`, the one changed last, as a switch of account keeps the session id and starts the list anew. An
item is open when it is pending or in progress, unless it is held where the owner sees it: metadata `paused` (he
said stop, pause or wait) or `waiting` (on someone else) together with a subject that starts "Paused" or "Waiting"
(he follows the list by its subjects), or his own words of holding in its subject or description (a word quoted
in the description, `«...»`, `"..."` or a code span, is a label, not a hold). With open items
it blocks the stop and names the next one, the item in progress first. It lets the stop through when background
work is in flight (the wake-up comes from it), and when the owner's last own message tells the agent to stop, pause
or wait: a small model judges that by meaning, in any language, once per message (the verdict is cached). Claude
Code caps a run of Stop continuations at 8 and any tool call resets the count, so a block never loops.

    python scripts/checks/keep_going.py hook       the event on stdin, a block or nothing on stdout
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

from parsing import Json, parse_json, stdin_text
from read_whole import owner_prompt
from this_answer import rows

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent


def config_dirs(env: dict[str, str] | None = None) -> tuple[Path, ...]:
    """Claude Code's config folders: the one `CLAUDE_CONFIG_DIR` names (another account's), then `~/.claude`."""
    named = (os.environ if env is None else env).get("CLAUDE_CONFIG_DIR", "")
    home = Path.home() / ".claude"
    first = Path(named).expanduser() if named else home
    return (first, home) if first != home else (home,)


TASKS = tuple(folder / "tasks" for folder in config_dirs())
CACHE = Path.home() / ".cache" / "vikha" / "stop-verdicts.json"
# What a `claude -p` a hook starts must not inherit: the nesting mark, and the session's shared task list
CHILD_DROPS = frozenset({"CLAUDECODE", "CLAUDE_CODE_TASK_LIST_ID"})
DONE = Path(__file__).resolve().parents[2] / "Docs" / "Tasks" / "Done"
TASK = re.compile(r"\s*(VK-\d+)\b")  # the task an item's subject starts with
HELD_RU = [  # postponed, paused, do not start: an item the owner held in its own words, without the metadata
    bytes.fromhex(word).decode()
    for word in (
        "d0bed182d0bbd0bed0b6d0b5d0bd",
        "d0bdd0b020d0bfd0b0d183d0b7d0b5",
        "d0bdd0b520d0bdd0b0d187d0b8d0bdd0b0d182d18c",
    )
]
HELD = re.compile(r"\b(?:postponed|on hold|paused|do not start)\b|" + "|".join(HELD_RU), re.IGNORECASE)
QUOTED = re.compile(r"«[^»]*»|\"[^\"]*\"|`[^`]*`")  # a description that quotes a hold word (a label) holds nothing
# The owner follows the list by its subjects (Ctrl+T); a hold kept only in metadata shows him an open item
SHOWN = re.compile(r"\s*(?:paused|waiting)\b", re.IGNORECASE)
QUESTION = (
    "A user wrote this message to an AI assistant that works through a to-do list. Does the message tell the "
    "assistant to stop, pause, wait, hold off or not continue working for now? Asking a question, adding a task or "
    "complaining is not stopping. Answer with one word: yes or no.\n\nMessage:\n"
)


def session_folder(session: str, tasks: Path | tuple[Path, ...]) -> Path:
    """The session's task folder: the shared list `CLAUDE_CODE_TASK_LIST_ID` names once its folder exists (before
    the first item it does not), else the session's own; of those under each config folder, the one changed last
    (an account switch keeps the session id but starts a list in the other folder)."""
    roots = (tasks,) if isinstance(tasks, Path) else tasks
    shared = "".join(c for c in os.environ.get("CLAUDE_CODE_TASK_LIST_ID", "") if c.isalnum() or c in "-_")
    own = "".join(c for c in session if c.isalnum() or c in "-_")
    name = shared if shared and any((root / shared).is_dir() for root in roots) else own
    folders = [root / name for root in roots]
    present = [folder for folder in folders if folder.is_dir()]
    newest = [max((path.stat().st_mtime for path in folder.glob("*.json")), default=0.0) for folder in present]
    return max(zip(newest, present, strict=True))[1] if present else folders[0]


def open_items(
    session: str, tasks: Path | tuple[Path, ...] = TASKS, *, marks_hold: bool = False
) -> list[dict[str, Json]]:
    """The open items of the session's list, the one in progress first, then by number. With `marks_hold` a hold in
    the metadata alone takes an item out (no held item is work); without it the subject must show the hold too."""
    folder = session_folder(session, tasks)
    found: list[dict[str, Json]] = []
    for path in sorted(folder.glob("*.json")) if session and folder.is_dir() else []:
        item = parse_json(path.read_text(encoding="utf-8", errors="replace"))
        meta = item.get("metadata") if isinstance(item, dict) else None
        description = QUOTED.sub(" ", str(item.get("description", ""))) if isinstance(item, dict) else ""
        said = f"{item.get('subject', '')} {description}" if isinstance(item, dict) else ""
        marked = isinstance(meta, dict) and bool(meta.get("paused") or meta.get("waiting"))
        shown = isinstance(item, dict) and bool(SHOWN.match(str(item.get("subject", ""))))
        held = (marked and (shown or marks_hold)) or bool(HELD.search(said))
        if isinstance(item, dict) and item.get("status") in ("pending", "in_progress") and not held:
            found.append(item)
    return sorted(found, key=order)


def finished(items: list[dict[str, Json]]) -> str:
    """What to say of the open items whose subject starts with a task already in `DONE`: work recorded done while
    its item stayed open misleads the owner's list."""
    done = {path.name.split(" ")[0] for path in DONE.glob("VK-*.md")}
    named = [(item.get("id"), found.group(1)) for item in items if (found := TASK.match(str(item.get("subject", ""))))]
    return "".join(
        f"#{key} names {task}, which is in Docs/Tasks/Done: complete it, or say in its subject what is left. "
        for key, task in named
        if task in done
    )


def order(item: dict[str, Json]) -> tuple[bool, int]:
    """The item in progress first, then by number."""
    return item.get("status") != "in_progress", number(item.get("id"))


def number(value: Json) -> int:
    """An item's id as a number (0 when it is not one)."""
    return int(value) if isinstance(value, str) and value.isdigit() else 0


def last_words(transcript: Path) -> str:
    """The owner's last own message in the session."""
    said = [text for row in rows(transcript) if (text := owner_prompt(row))]
    return said[-1].strip() if said else ""


def ask_model(text: str) -> bool:
    """Does the message tell the agent to stop? A small model with no tools and no MCP judges the meaning."""
    claude = shutil.which("claude")
    if claude is None:
        return False
    command = [claude, "-p", "--tools", "", "--strict-mcp-config", "--disable-slash-commands"]
    command += ["--setting-sources", "local", "--model", "haiku", "--", QUESTION + text[:3000]]
    env = {key: value for key, value in os.environ.items() if key not in CHILD_DROPS}
    done = subprocess.run(  # noqa: S603 - claude with fixed arguments; the text is the owner's own message
        command, capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL, env=env, check=False
    )
    return done.stdout.strip().lower().startswith("yes")


def said_stop(text: str, judge: Callable[[str], bool] = ask_model, cache: Path = CACHE) -> bool:
    """The model's verdict for the message, cached by its hash."""
    if not text:
        return False
    key = hashlib.sha256(text.encode()).hexdigest()[:16]
    stored = parse_json(cache.read_text(encoding="utf-8")) if cache.is_file() else None
    seen: dict[str, Json] = stored if isinstance(stored, dict) else {}
    known = seen.get(key)
    if isinstance(known, bool):
        return known
    verdict = judge(text)
    seen[key] = verdict
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(seen), encoding="utf-8")
    return verdict


def decide(
    event: dict[str, Json], tasks: Path | tuple[Path, ...] = TASKS, judge: Callable[[str], bool] = ask_model
) -> str | None:
    """The block, or None when the stop may go through."""
    session, path, working = event.get("session_id"), event.get("transcript_path"), event.get("background_tasks")
    items = open_items(session, tasks) if isinstance(session, str) else []
    if not items or working:
        return None
    if isinstance(path, str) and said_stop(last_words(Path(path)), judge):
        return None
    first, rest = items[0], ", ".join(f"#{item.get('id')}" for item in items[1:6])
    subject = str(first.get("subject", ""))[:120]
    reason = finished(items) + (
        f"The session task list still has {len(items)} open item(s). Do not stop to wait: go on with "
        f"#{first.get('id')} \u00ab{subject}\u00bb" + (f", then {rest}" if rest else "") + ". Stop only when every "
        "item is completed, or the owner said to stop, pause or wait (then TaskUpdate the open items with metadata "
        '{"paused": "<his words>"} and a subject starting "Paused:"), or an item waits on someone else (metadata '
        '{"waiting": "<on whom>"} and a subject starting "Waiting on <whom>:"): he reads the subjects. A '
        "question only the owner can answer goes through AskUserQuestion, and the work goes on after his answer."
    )
    return '{"decision": "block", "reason": ' + json.dumps(reason, ensure_ascii=False) + "}"


def main(argv: list[str]) -> int:
    """`hook`: read the Stop event, print the block if there is one. A hook never fails the session."""
    if argv[1:] != ["hook"]:
        print(__doc__, file=sys.stderr)
        return 2
    event = parse_json(stdin_text())
    answer = decide(event) if isinstance(event, dict) else None
    if answer:
        print(answer)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
