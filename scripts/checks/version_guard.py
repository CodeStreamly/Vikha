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

import re
import subprocess
import sys
from pathlib import Path

from calls import denying, file_call, main_of
from parsing import Json, Unparsed, parse_json
from repo import ROOT

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

OWNED = frozenset({"changelog.md", ".release-please-manifest.json", "version.txt"})  # case ignored
VERSIONED = frozenset({"package.json", "plugin.json"})
VERSION = re.compile(r'"version"\s*:\s*"([^"]*)"')
RELEASES = (
    "release-please owns versions and the changelog; describe the change in the commit message instead "
    "(.claude/rules/versioning.md)"
)


def version_of(text: str) -> str | None:
    """The `version` a package.json or plugin.json declares, or None when it has none."""
    document = parse_json(text)
    if isinstance(document, Unparsed):
        found = VERSION.search(text)
        return found.group(1) if found else None
    value = document.get("version") if isinstance(document, dict) else None
    return value if isinstance(value, str) else None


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
    return "migrations" in relative.casefold().split("/")[:-1]


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse the tool call, or None to let it through."""
    call = file_call(event, root)
    if call is None:
        return None
    name = call.relative.rsplit("/", 1)[-1].casefold()
    if name in OWNED:
        return f"{call.relative}: {RELEASES}."
    if is_migration(call.relative) and tracked(call.relative, root):
        return (
            f"{call.relative} is a migration git already tracks: migrations are forward only and never edited. "
            "Write the change as a new migration with the next number."
        )
    if name not in VERSIONED or not call.before:
        return None
    old, new = version_of(call.before), version_of(call.after)
    return f"{call.relative}: the `version` field changes ({old} -> {new}); {RELEASES}." if old != new else None


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
