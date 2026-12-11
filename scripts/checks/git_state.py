"""Work the answer leaves uncommitted or unpushed is named before the stop, once per state of the repository.

A Claude Code Stop hook (`.claude/settings.json`). When the working tree has changes (`git status --porcelain`) or
HEAD is ahead of its upstream (`git rev-list @{u}..HEAD`), it gives the agent one more instruction through
`hookSpecificOutput.additionalContext`, which Claude Code's hooks reference says continues the conversation without an
error: commit through the gate and push (`workflow.md`, Done means), or say why not. The same state is named once
(a hash of the status and HEAD, kept per session in `~/.cache/vikha/`); a stop that a Stop hook already sent back
(`stop_hook_active`) is left alone. The owner asked on 11 Dec 2026 («Commit?»).

    python scripts/checks/git_state.py hook       the event on stdin, the note or nothing on stdout
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

from calls import main_of
from parsing import Json, context
from repo import ROOT, git

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
CACHE = Path.home() / ".cache" / "vikha"


def note(status: str, ahead: str) -> str | None:
    """The instruction for a tree with changes or commits not pushed, or None when both are clean."""
    files = len(status.splitlines())
    parts = [f"{files} file(s) not committed"] if files else []
    parts += [f"{ahead} commit(s) not pushed"] if ahead not in ("", "0") else []
    if not parts:
        return None
    return (
        "Before stopping: " + " and ".join(parts) + ". Commit through the gate (bash scripts/quality.sh) and push to "
        "origin main, or say in the answer why this work stays open (which item, waiting on whom)."
    )


def decide(event: dict[str, Json], cwd: Path = ROOT, cache: Path = CACHE) -> str | None:
    """The Stop answer, or None."""
    session = event.get("session_id")
    if event.get("stop_hook_active") is True or not isinstance(session, str):
        return None
    status, head = git(cwd, "status", "--porcelain"), git(cwd, "rev-parse", "HEAD")
    text = note(status, git(cwd, "rev-list", "--count", "@{u}..HEAD"))
    if text is None:
        return None
    state = hashlib.sha256(f"{status}\n{head}".encode()).hexdigest()
    seen = cache / f"git-state-{''.join(c for c in session if c.isalnum() or c in '-_')}"
    if seen.is_file() and seen.read_text(encoding="utf-8") == state:
        return None
    cache.mkdir(parents=True, exist_ok=True)
    seen.write_text(state, encoding="utf-8")
    return context("Stop", text)


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
