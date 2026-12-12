"""Which paths the guards protect, and how a path an agent names is matched against them.

A path is judged as the file it reaches: made absolute against the working folder, `..` and symlinks resolved, then
spelled the way the disk spells it (macOS paths are case-insensitive, so `.Claude/Approved-Weakenings.json` is the
owner's file), and taken relative to the repository. A path inside one of the repository's own worktrees
(`.claude/worktrees/<name>/...`) is judged as the same path of the repository: a worktree is no way around a guard.
Patterns match case-insensitively: `*` within one folder, `**` across folders.

- `GUARDS`: the files that hold the gates (the hooks, the checks, the stage runner, git's hooks, the lint configs).
  Their sha256 hashes are the owner's manifest (the shared core's `guard_manifest.py`, `[guards]` in
  `.claude/agents-core.toml`, the same list by `tests/test_core_guards.py`); editing one asks the person first
  (`.claude/settings.json` → `permissions.ask`).
- `OWNER_ONLY`: what no agent writes in any way, not even through a tool that only names it.
- `PROTECTED`: everything a shell command may not write (`shell_guard.py`): the two above, the manifests whose
  gate settings `config_guard.py` reads, the files release-please owns, and the green record every copy shares
  (`.git/quality-green`, `commit_gate.py`).
- `KEPT`: what no delete takes even with the owner's yes (`shell_deletes.py`): `PROTECTED` and the secrets (`.env`).

A leading tilde is read as bash reads it (`expanded`); one it cannot read (`~-`, an unknown user) is never guessed.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from parsing import substitute

APPROVALS = ".claude/approved-weakenings.json"  # the owner's, by hand only (config_guard.py)
WORKTREES = ".claude/worktrees"
DATA_VOLUME = "/System/Volumes/Data"  # macOS reaches every user folder through this prefix too
KNOWN = re.compile(r"\$(?:PWD|HOME)\b|\$\{(?:PWD|HOME)(?::?[-=][^}]*)?\}")  # the variables a hook can read itself
VARIABLE = re.compile(r"[$`]")
PLUGIN_SETTINGS = ".claude/agents-core.toml"  # what the shared plugin agents-core guards here, and how strictly
OWNER_ONLY = (APPROVALS, ".claude/settings.json", ".claude/settings.local.json", PLUGIN_SETTINGS)
GUARDS = (
    ".claude/settings.json",
    PLUGIN_SETTINGS,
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
GREEN_RECORD = ".git/quality-green"  # the trees full green runs checked, shared by every copy (`commit_gate.py`)
PROTECTED = (*OWNER_ONLY, *GUARDS, "**/pyproject.toml", "**/package.json", *RELEASES, GREEN_RECORD)
SECRETS = ("**/.env", "**/.env.*")
KEPT = (*PROTECTED, *SECRETS)  # what no delete takes, even with the owner's yes (`shell_deletes.py`)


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


def firm(path: str) -> str:
    """The path without macOS's data-volume prefix: `/System/Volumes/Data/Users/x` is `/Users/x` (a firmlink, which
    `realpath` keeps)."""
    return path[len(DATA_VOLUME) :] if path.startswith(DATA_VOLUME + "/") else path


def expanded(raw: str, cwd: Path) -> str | None:
    """`raw` with its leading tilde read as bash reads it: `~` and `~name` a home folder, `~+` the folder the command
    runs in; None when it cannot be read (`~-`, the shell's last folder, or a user the system does not know)."""
    if not raw.startswith("~"):
        return raw
    if raw == "~+" or raw.startswith("~+/"):
        return str(cwd) + raw[2:]
    home = os.path.expanduser(raw)  # noqa: PTH111 - Path.expanduser raises on a user the system does not know
    return None if home.startswith("~") else home


def known(raw: str, cwd: Path) -> str:
    """`raw` with `$HOME` and `$PWD` read: the home folder and the folder the command runs in, also braced and with
    a default (`${HOME:-x}`, `${PWD-x}`), which is not used when the variable is set."""

    def value(name: str) -> str:
        return str(cwd) if "PWD" in name[:6] else expanded("~", cwd) or "~"

    return substitute(KNOWN, raw, value)


def folder_of(where: str | None, cwd: Path) -> Path | None:
    """The folder a git command runs in (`git -C <where>`), or None when it cannot be told (`~-`, `~+` after a `cd`,
    a user the system does not know, a variable or a substitution): the caller judges it as one in its repository."""
    if where is None:
        return cwd
    spelled = known(where, cwd)
    home = None if where.startswith("~+") or VARIABLE.search(spelled) else expanded(spelled, cwd)
    return None if home is None else cwd / home


def resolved(raw: str, root: Path, cwd: Path | None = None) -> Path:
    """The file `raw` reaches: absolute, `..` and symlinks resolved, in the disk's own case; a tilde the hook cannot
    read stays as it is written."""
    path = Path(expanded(raw, cwd or root) or raw)
    return on_disk(Path(firm(str((path if path.is_absolute() else (cwd or root) / path).resolve()))))


def main_copy(root: Path) -> Path:
    """The repository's main copy: a worktree's hook guards the main copy's files as its own."""
    return root.parents[2] if root.parent.name == "worktrees" and root.parent.parent.name == ".claude" else root


def relative(raw: str, root: Path, cwd: Path | None = None) -> str | None:
    """`raw` as a path relative to the repository (a worktree's paths as the repository's), or None outside it."""
    absolute = resolved(raw, root, cwd)
    base = main_copy(on_disk(root.resolve()))
    if not absolute.is_relative_to(base):
        return None
    inside = absolute.relative_to(base).as_posix()
    worktree = re.match(rf"(?:{re.escape(WORKTREES)}/[^/]+(?:/|$))+", inside, re.IGNORECASE)
    return (inside[worktree.end() :] or ".") if worktree else inside  # a worktree's own folder is the repository's
