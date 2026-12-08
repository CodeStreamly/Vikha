"""What an agent never edits by hand: what release-please owns, and a migration git already tracks.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`), in english.py's pattern: it
reads the tool call from stdin and denies it, with the reason, when it would

- touch a `CHANGELOG.md`, `.release-please-manifest.json` or `version.txt`: release-please writes them from the
  commit messages (`.claude/rules/versioning.md`);
- change the `version` of a `package.json` or a `plugin.json` (anything else in those files may change);
- edit or overwrite a migration (`.../migrations/<file>.sql`) that git tracks: migrations are forward only, a fix
  is a new one. A new migration file passes.

    python scripts/checks/version_guard.py hook
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from english import hook, target
from repo import ROOT

TOOLS = frozenset({"Write", "Edit", "MultiEdit"})
OWNED = frozenset({"CHANGELOG.md", ".release-please-manifest.json", "version.txt"})
VERSIONED = frozenset({"package.json", "plugin.json"})
VERSION = re.compile(r'"version"\s*:\s*"([^"]*)"')
RELEASES = (
    "release-please owns versions and the changelog; describe the change in the commit message instead "
    "(.claude/rules/versioning.md)"
)


def version_of(text: str) -> str | None:
    """The `version` a package.json or plugin.json declares, or None when it has none."""
    try:
        document = json.loads(text)
    except json.JSONDecodeError:
        found = VERSION.search(text)
        return found.group(1) if found else None
    value = document.get("version") if isinstance(document, dict) else None
    return value if isinstance(value, str) else None


def after(tool: str, tool_input: dict[str, object], before: str) -> str:
    """The file's text once the call has run: Write's content, or the edits applied to `before`."""
    if tool == "Write":
        content = tool_input.get("content")
        return content if isinstance(content, str) else before
    edits = tool_input.get("edits") if tool == "MultiEdit" else [tool_input]
    text = before
    for edit in edits if isinstance(edits, list) else []:
        if not isinstance(edit, dict):
            continue
        old, new = edit.get("old_string"), edit.get("new_string")
        if isinstance(old, str) and isinstance(new, str) and old:
            text = text.replace(old, new) if edit.get("replace_all") else text.replace(old, new, 1)
    return text


def tracked(relative: str, root: Path) -> bool:
    """Does git track this file?"""
    done = subprocess.run(  # noqa: S603 - git with fixed arguments
        ["git", "ls-files", "--error-unmatch", "--", relative],  # noqa: S607 - git from PATH, fixed arguments
        cwd=root,
        capture_output=True,
        check=False,
    )
    return done.returncode == 0


def is_migration(relative: str) -> bool:
    """A file in a `migrations` folder."""
    return "migrations" in relative.split("/")[:-1]


def decide(event: dict[str, object], root: Path = ROOT) -> str | None:
    """The reason to refuse the tool call, or None to let it through."""
    tool, tool_input = event.get("tool_name"), event.get("tool_input")
    if tool not in TOOLS or not isinstance(tool_input, dict):
        return None
    relative = target(tool_input, root)
    if relative is None:
        return None
    name = relative.rsplit("/", 1)[-1]
    if name in OWNED:
        return f"{relative}: {RELEASES}."
    if is_migration(relative) and tracked(relative, root):
        return (
            f"{relative} is a migration git already tracks: migrations are forward only and never edited. "
            "Write the change as a new migration with the next number."
        )
    if name in VERSIONED:
        path = root / relative
        before = path.read_text(encoding="utf-8") if path.is_file() else ""
        old, new = version_of(before), version_of(after(str(tool), tool_input, before))
        if path.is_file() and old != new:
            return f"{relative}: the `version` field changes ({old} -> {new}); {RELEASES}."
    return None


def main(argv: list[str]) -> int:
    if argv[1:] == ["hook"]:
        return hook(sys.stdin.read(), decide)
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
