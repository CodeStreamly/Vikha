"""Which paths the guards protect, and how a path an agent names is matched against them.

A path is judged as the file it reaches: made absolute against the working folder, `..` and symlinks resolved, then
spelled the way the disk spells it (macOS paths are case-insensitive, so `.Claude/Approved-Weakenings.json` is the
owner's file), and taken relative to the repository. A path inside one of the repository's own worktrees
(`.claude/worktrees/<name>/...`) is judged as the same path of the repository: a worktree is no way around a guard.
Patterns match case-insensitively: `*` within one folder, `**` across folders.

- `GUARDS`: the files that hold the gates (the hooks, the checks, the stage runner, git's hooks, the lint configs).
  Their sha256 hashes are the owner's manifest (`guard_manifest.py`); editing one asks the person first
  (`.claude/settings.json` → `permissions.ask`).
- `OWNER_ONLY`: what no agent writes in any way, not even through a tool that only names it.
- `PROTECTED`: everything a shell command may not write (`shell_guard.py`): the two above, the manifests whose
  gate settings `config_guard.py` reads, and the files release-please owns.
"""

from __future__ import annotations

import re
from pathlib import Path

APPROVALS = ".claude/approved-weakenings.json"  # the owner's, by hand only (config_guard.py)
WORKTREES = ".claude/worktrees"
OWNER_ONLY = (APPROVALS, ".claude/settings.json", ".claude/settings.local.json")
GUARDS = (
    ".claude/settings.json",
    ".githooks/**",
    "scripts/quality.sh",
    "scripts/setup.sh",
    "scripts/checks/*.py",
    "scripts/checks/*.sh",
    "scripts/checks/*.json",
    "scripts/checks/pytest.ini",
    "scripts/checks/.coveragerc",
    "apps/gantt/web/lint/**",
    "**/eslint.config.*",
    "**/tsconfig*.json",
    "**/tsdoc.json",
    "**/.coveragerc",
    "**/pytest.ini",
    "**/stryker*.json",
    "**/stryker*.config.*",
    "**/vitest.config.*",
    "**/.dependency-cruiser.cjs",
    ".jscpd*.json",
    ".fallowrc.json",
    ".prettierignore",
)
RELEASES = ("**/CHANGELOG.md", ".release-please-manifest.json", "version.txt")
PROTECTED = (*OWNER_ONLY, *GUARDS, "**/pyproject.toml", "**/package.json", *RELEASES)


def pattern(glob: str) -> re.Pattern[str]:
    """A glob as a case-insensitive regular expression over a whole relative path."""
    parts = re.split(r"(\*\*/|\*\*|\*|\?)", glob)
    wild = {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}
    return re.compile("".join(wild.get(part, re.escape(part)) for part in parts), re.IGNORECASE)


def matches(relative: str, globs: tuple[str, ...]) -> bool:
    """Does the relative path match any of the globs, case ignored?"""
    return any(pattern(glob).fullmatch(relative) for glob in globs)


def same(relative: str, other: str) -> bool:
    """Do two relative paths name the same file on a case-insensitive disk?"""
    return relative.casefold() == other.casefold()


def covers(folder: str, globs: tuple[str, ...]) -> bool:
    """Does a folder (relative; `.` is the repository) hold a file a glob with a fixed folder names?"""
    prefix = "" if folder == "." else folder.casefold().rstrip("/")
    fixed = [glob.casefold() for glob in globs if not glob.startswith("**")]
    return any(not prefix or glob.startswith(prefix + "/") for glob in fixed)


def on_disk(path: Path) -> Path:
    """`path` spelled as the disk spells it: each part that exists in another case takes the disk's case."""
    spelled = Path(path.anchor)
    for part in path.parts[1:]:
        names = [entry.name for entry in spelled.iterdir()] if spelled.is_dir() else []
        exact = part if part in names else next((name for name in names if name.casefold() == part.casefold()), part)
        spelled /= exact
    return spelled


def resolved(raw: str, root: Path, cwd: Path | None = None) -> Path:
    """The file `raw` reaches: absolute, `..` and symlinks resolved, in the disk's own case."""
    path = Path(raw).expanduser()
    return on_disk((path if path.is_absolute() else (cwd or root) / path).resolve())


def relative(raw: str, root: Path, cwd: Path | None = None) -> str | None:
    """`raw` as a path relative to the repository (a worktree's paths as the repository's), or None outside it."""
    absolute = resolved(raw, root, cwd)
    base = on_disk(root.resolve())
    if not absolute.is_relative_to(base):
        return None
    inside = absolute.relative_to(base).as_posix()
    worktree = re.match(rf"{re.escape(WORKTREES)}/[^/]+(?:/|$)", inside, re.IGNORECASE)
    return inside[worktree.end() :] if worktree else inside
