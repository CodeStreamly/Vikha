"""The design system's drop is the designer's: an agent never patches it, only takes a whole new version.

A Claude Code PreToolUse hook on Write, Edit, MultiEdit and NotebookEdit (`.claude/settings.json`) over
`apps/<app>/design-system/`, which is vendored unchanged (`.claude/rules/design.md`). It refuses, with the reason:

- any Edit, MultiEdit or NotebookEdit of a file there: a patch is never the way;
- a Write of a published file (`bundle.js`, `tokens.css`, ...) whose sha256 is not the one `VERSION.json` names for
  it: only the bytes of the version `VERSION.json` declares come in;
- a write of `VERSION.json` that leaves its `version` as it is: the file changes only to declare a new version, or
  to attest more files of the same version that are already in the drop byte for byte (every sha256 it named stays).

Taking a new version, as `design.md` says, passes: write `VERSION.json` with the new `version` and each file's
sha256, then copy the files unchanged. A copy made by the shell is not seen here; the architecture test
`tests/architecture/test_repository.py` checks every file against `VERSION.json` on each run.

    python scripts/checks/design_guard.py hook
"""

from __future__ import annotations

import hashlib
import re
import sys
from pathlib import Path

from calls import denying, file_call, main_of
from english import target
from parsing import Json, parse_json
from repo import ROOT
from version_guard import version_of

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

DROP = re.compile(r"apps/[^/]+/design-system/", re.IGNORECASE)
MANIFEST = "version.json"  # case ignored
NEVER = (
    "is the designer's drop, vendored unchanged: never patch it (.claude/rules/design.md). What the design lacks "
    "is asked of Design in a thread; a new version is taken whole: VERSION.json with the new version and each "
    "file's sha256, then the files exactly as published"
)


def published(manifest: Path) -> dict[str, str]:
    """Each file's sha256 as `VERSION.json` names it; empty when the file is missing or not that shape."""
    document = parse_json(manifest.read_text(encoding="utf-8")) if manifest.is_file() else None
    hashes = document.get("sha256") if isinstance(document, dict) else None
    if not isinstance(hashes, dict):
        return {}
    return {name.casefold(): value for name, value in hashes.items() if isinstance(value, str)}


def hashes_of(text: str) -> dict[str, str]:
    """Each file's sha256 as a `VERSION.json` text names it; empty when the text is not that shape."""
    document = parse_json(text)
    hashes = document.get("sha256") if isinstance(document, dict) else None
    if not isinstance(hashes, dict):
        return {}
    return {name: value for name, value in hashes.items() if isinstance(value, str)}


def on_disk(drop: Path, name: str) -> str | None:
    """The sha256 of the drop's file `name` as it is on disk, or None when it is missing or outside the drop."""
    path = (drop / name).resolve()
    if not path.is_file() or not path.is_relative_to(drop.resolve()):
        return None
    return hashlib.sha256(path.read_bytes()).hexdigest()


def only_adds(before: str, after: str, drop: Path) -> bool:
    """Does the write keep every sha256 it named and only attest more files already in the drop, byte for byte?"""
    kept, named = hashes_of(before), hashes_of(after)
    added = {name: digest for name, digest in named.items() if name not in kept}
    if not added or version_of(after) != version_of(before) or any(named.get(n) != d for n, d in kept.items()):
        return False
    return all(on_disk(drop, name) == digest for name, digest in added.items())


def manifest_reason(event: dict[str, Json], relative: str, root: Path) -> str | None:
    """Why a write of `VERSION.json` is refused (its `version` stays), or None for a new version."""
    call = file_call(event, root)
    if call is None:
        return f"{relative} {NEVER}."
    if version_of(call.after) is not None and version_of(call.before) != version_of(call.after):
        return None
    if only_adds(call.before, call.after, (root / relative).parent):
        return None
    return f"{relative} changes only to declare a new `version`; {relative.rsplit('/', 1)[0]}/ {NEVER}."


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a write into the design system's drop, or None to let it through."""
    tool_input = event.get("tool_input")
    relative = target(tool_input, root) if isinstance(tool_input, dict) else None
    found = DROP.match(relative) if relative is not None else None
    if relative is None or found is None or not isinstance(tool_input, dict):
        return None
    name = relative[found.end() :]
    if name.casefold() == MANIFEST:
        return manifest_reason(event, relative, root)
    content = tool_input.get("content")
    if event.get("tool_name") == "Write" and isinstance(content, str):
        expected = published(root / found.group(0) / "VERSION.json").get(name.casefold())
        if expected == hashlib.sha256(content.encode("utf-8")).hexdigest():
            return None
    return f"{relative}: {found.group(0)} {NEVER}."


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
