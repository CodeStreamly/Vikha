"""A memory the agent writes holds what the code cannot say: the hook hints, it never refuses.

A Claude Code PostToolUse hook on Write and Edit (`.claude/settings.json`). For a file in an auto memory folder
(`projects/<project>/memory/*.md` under `CLAUDE_CONFIG_DIR` or `~/.claude`) it tells the agent what Claude Code's
memory page asks of one ("CLAUDE.md vs auto memory": preferences, corrections, context the code cannot give; the
index `MEMORY.md` loads only to 200 lines or 25KB). At the stop (the same script on Stop) it runs the hints over the
project's whole memory folder and names those still open, once per state of them, as a hint shown once is easily
passed by. What it asks: a front matter with `name`, `description` and a `type` of user,
feedback, project or reference; for feedback and project a **Why:** and a **How to apply:** line; no copy of a rule
(a memory that says it is recorded in `AGENTS.md`, `CLAUDE.md` or `.claude/rules/` repeats it); no task notes (a
task's notes belong to its task file); no relative dates; a line in `MEMORY.md`. The owner asked for hints, not
blocks, on 11 Dec 2026.

    python scripts/checks/memory_hint.py hook       the call on stdin, the hints on stdout
"""

from __future__ import annotations

import hashlib
import re
import sys
from pathlib import Path

from calls import main_of
from claude_config import config_dirs
from parsing import Json, context
from repo import CACHE, ROOT

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
TYPES = ("user", "feedback", "project", "reference")
COPY = re.compile(r"(?:recorded|written|stated|kept) in .{0,40}(?:AGENTS\.md|CLAUDE\.md|\.claude/rules)", re.IGNORECASE)
TASK = re.compile(r"\bVK-\d+\b")
RELATIVE = re.compile(r"\b(?:today|yesterday|tomorrow|last week|next week)\b", re.IGNORECASE)


def memory_file(raw: object) -> Path | None:
    """The memory file the call wrote, or None when it is not one."""
    if not isinstance(raw, str) or not raw.endswith(".md"):
        return None
    path = Path(raw).expanduser()
    inside = any(path.is_relative_to(folder / "projects") for folder in config_dirs())
    return path if inside and path.parent.name == "memory" else None


def hints(path: Path, text: str) -> list[str]:
    """What the memory misses or holds that it should not."""
    if path.name == "MEMORY.md":
        lines = text.count("\n")
        return [f"MEMORY.md has {lines} lines; Claude Code loads only the first 200"] if lines > 180 else []
    found = [] if text.startswith("---") else ["no front matter (name, description, metadata.type)"]
    kind = next((name for name in TYPES if re.search(rf"\btype:\s*{name}\b", text)), None)
    found += [] if kind else [f"no type of {', '.join(TYPES)}"]
    lacks = kind in ("feedback", "project") and not ("**Why:**" in text and "**How to apply:**" in text)
    found += ["a feedback or project memory needs a **Why:** and a **How to apply:** line"] if lacks else []
    found += ["it repeats a rule the repository keeps: point to it or drop the memory"] if COPY.search(text) else []
    task = "it names a task (a VK key): keep only the decision, a task's notes belong to its task file"
    found += [task] if TASK.search(text) else []
    found += ["a relative date: write the date"] if RELATIVE.search(text) else []
    index = path.parent / "MEMORY.md"
    listed = index.is_file() and f"({path.name})" in index.read_text(encoding="utf-8", errors="replace")
    return found + ([] if listed else ["no line for it in MEMORY.md"])


def project_memories() -> list[Path]:
    """This project's memory folders, one under each config folder (Claude Code names a project by its path with
    every character but letters and digits turned into `-`)."""
    name = re.sub(r"[^A-Za-z0-9]", "-", str(ROOT))
    return [folder / "projects" / name / "memory" for folder in config_dirs()]


def stop(event: dict[str, Json], folders: list[Path] | None = None, cache: Path = CACHE) -> str | None:
    """At the stop, the hints still open over the whole memory folder, once per state of them; None otherwise."""
    session = event.get("session_id")
    if event.get("stop_hook_active") is True or not isinstance(session, str):
        return None
    files = [path for folder in folders or project_memories() for path in sorted(folder.glob("*.md"))]
    found = [f"{path.name}: {'; '.join(h)}" for path in files if (h := hints(path, path.read_text(encoding="utf-8")))]
    state = hashlib.sha256("\n".join(found).encode()).hexdigest()
    seen = cache / f"memory-hints-{''.join(c for c in session if c.isalnum() or c in '-_')}"
    if not found or (seen.is_file() and seen.read_text(encoding="utf-8") == state):
        return None
    cache.mkdir(parents=True, exist_ok=True)
    seen.write_text(state, encoding="utf-8")
    return context("Stop", "Before stopping, memory hints still open: " + " | ".join(found) + ". Fix each now.")


def decide(event: dict[str, Json]) -> str | None:
    """The hints for a memory file just written, or at the stop those left over the whole folder; None otherwise."""
    if event.get("hook_event_name") == "Stop":
        return stop(event)
    tool_input = event.get("tool_input")
    path = memory_file(tool_input.get("file_path") if isinstance(tool_input, dict) else None)
    if path is None or not path.is_file():
        return None
    found = hints(path, path.read_text(encoding="utf-8", errors="replace"))
    note = f"Memory {path.name}: " + "; ".join(found) + ". Memory is for what the code, the rules and git cannot say."
    return context("PostToolUse", note) if found else None


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
