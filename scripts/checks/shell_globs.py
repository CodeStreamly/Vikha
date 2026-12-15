"""What a glob in a shell command may match, read as text: no folder is ever walked on disk.

A glob a command names (`scripts/*.sh`, `~/**/x.md`, a `/** ... */` inside a sed script) is matched against the
repository's own list of files (`git ls-files`: tracked, and untracked but not ignored), their folders and the owner's
files, never by walking a folder: a walk from `/` or the home folder reaches a cloud drive that hangs the hook. A glob
inside the repository (or inside one of its worktrees) is matched against those paths; one above the repository
(`/Users/*/Projects/**`) against their absolute spelling; one elsewhere cannot reach a guarded file and matches
nothing. `*` and `?` stay within one folder and skip a leading dot as bash does, `**` crosses folders, a bracket set
read as bash reads it (`]` first is a member, `[:alpha:]` a class, `!` or `^` a negation) is any one character but
`/`. The folder part before the first glob is resolved first (a link into the repository is the repository; macOS's
`/System/Volumes/Data` spelling is the plain one). When git cannot list the files the answer is None: the caller
fails closed.
"""

from __future__ import annotations

import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from guarded import (
    KEPT,
    OWNER_ONLY,
    PROTECTED,
    WORKTREES,
    covers,
    expanded,
    firm,
    is_folder,
    known,
    main_copy,
    matches,
    relative,
)

GLOB = re.compile(r"[*?\[]")
PIECE = re.compile(r"\*\*/?|\*|\?|\[[!^]?\]?(?:\[([:=.])[^]]+\1\]|[^]/])*\]")  # `[[:alpha:]]`, `[[=h=]]`, `[[.h.]]`
LIST_SECONDS = 5
EXPANSION = re.compile(r"\$\{[^}]*\}?|\$\w+|\$.?|`[^`]*`?|%[-#0-9.]*[a-zA-Z]")  # `%s`: printf fills it
LEADING = re.compile(r"^(?:\$\{[^}]*\}|\$\w+)/")
UNREAD_PART = re.compile(r"[$`]")  # a folder part a `cd` reached through a value the hook cannot read


def regex(glob: str) -> re.Pattern[str]:
    """A glob as a case-insensitive regular expression over a whole path."""
    parts: list[str] = []
    at = 0
    for match in PIECE.finditer(glob):
        parts.append(re.escape(glob[at : match.start()]))
        piece = match.group()
        start = match.start() == 0 or glob[match.start() - 1] == "/"
        lead = "(?!\\.)" if start else ""
        parts.append(
            "(?:.*/)?" if piece == "**/" else ".*" if piece == "**" else lead + ("[^/]*" if piece == "*" else "[^/]")
        )
        at = match.end()
    parts.append(re.escape(glob[at:]))
    return re.compile("".join(parts), re.IGNORECASE)


@dataclass(frozen=True)
class Unlisted:
    """git could not list the repository's files, and why: the caller fails closed."""

    why: str


LISTED: dict[Path, tuple[str, ...] | Unlisted] = {}  # one list per hook call: a hook is one process


def listed(root: Path) -> tuple[str, ...] | Unlisted:
    """Every path of the repository a glob may name, relative: its files, their folders and the owner's files."""
    if root not in LISTED:
        LISTED[root] = listing(root)
    return LISTED[root]


def listing(root: Path) -> tuple[str, ...] | Unlisted:
    """The repository's paths as git lists them now, or why it could not."""
    found = git_names(root, ["ls-files", "-co", "--exclude-standard"], LIST_SECONDS)
    if isinstance(found, Unlisted):
        return found
    files = [*found, *OWNER_ONLY]
    folders = {str(Path(name).parent) for name in files} | {"."}
    return tuple(sorted(set(files) | folders))


def git_names(root: Path | str, words: list[str], seconds: float) -> list[str] | Unlisted:
    """The names a git listing command prints (`-z` is added), or why git did not answer in time."""
    try:
        done = subprocess.run(  # noqa: S603 - fixed words; a path is passed only as a pathspec after `--`
            ["git", *words[:2], "-z", *words[2:]],  # noqa: S607 - git from PATH
            cwd=root,
            capture_output=True,
            timeout=seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        return Unlisted(str(error))
    if done.returncode != 0:
        return Unlisted(done.stderr.decode(errors="replace"))
    return [name for name in done.stdout.decode().split("\0") if name]


def inside(pattern: str, root: str) -> str | None:
    """The pattern relative to the repository (a worktree's path as the repository's), or None outside it."""
    if not pattern.casefold().startswith(root.casefold() + "/"):
        return None
    relative = pattern[len(root) + 1 :]
    worktree = re.match(rf"(?:{re.escape(WORKTREES)}/[^/]+(?:/|$))+", relative, re.IGNORECASE)
    return (relative[worktree.end() :] or ".") if worktree else relative


def landed(pattern: str, base: str) -> list[str]:
    """The pattern with its folder part before the first glob resolved: a link (`/tmp/l -> repo/scripts`) and the
    data-volume spelling become the folder they reach. Outside the repository a glob in a folder's name may match a
    link too (`/tmp/l*/x`): that one folder's entries are read (never a walk) and each matching link is followed."""
    first = GLOB.search(pattern)
    if not first:
        return [firm(os.path.realpath(pattern))]
    folder = pattern[: first.start()].rpartition("/")[0]
    real = firm(os.path.realpath(folder or "/")).rstrip("/")
    segment, slash, rest = pattern[len(folder) + 1 :].partition("/")
    if not slash or "**" in segment or not readable(real or "/", base):
        return [real + pattern[len(folder) :]]
    links = [entry.name for entry in Path(real or "/").iterdir() if regex(segment).fullmatch(entry.name)]
    links = [name for name in links if Path(f"{real}/{name}").is_symlink()]
    return [real + pattern[len(folder) :], *(each for name in links for each in landed(f"{real}/{name}/{rest}", base))]


def readable(folder: str, base: str) -> bool:
    """Is it a folder outside the repository whose entries may be read?"""
    outside = inside(folder.rstrip("/") + "/", base) is None
    return outside and is_folder(Path(folder)) is True and os.access(folder, os.R_OK)  # unread: not followed


def matched(raw: str, cwd: Path, root: Path) -> list[str] | None:
    """The absolute paths of the repository a glob matches, from the folder the command runs in; None when the
    repository's files cannot be listed."""
    base = str(root.resolve())
    main = str(main_copy(Path(base)))
    paths = listed(root)
    if isinstance(paths, Unlisted):
        return None
    found: list[str] = []
    patterns = landed(os.path.normpath(cwd.resolve() / (expanded(raw, cwd) or raw)), main)
    for pattern in patterns:
        relative = inside(pattern, main)  # a worktree's path, and the main copy's, as the repository's
        spelled = regex(relative if relative is not None else pattern)
        found += [
            str(Path(base) / path)
            for path in paths
            if spelled.fullmatch(path if relative is not None else os.path.normpath(Path(base) / path))
        ]
    # a glob in a folder outside the repository is never followed (that would walk the disk), and any folder it
    # reaches may be a link into the repository: the caller fails closed
    return None if not found and unfollowed(patterns, main) else found


def unfollowed(patterns: list[str], main: str) -> bool:
    """Is every spelling outside the repository, with a glob in a folder the hook does not follow?"""
    return all(inside(pattern, main) is None and GLOB.search(pattern.rpartition("/")[0]) for pattern in patterns)


def spared(raw: str, cwd: Path, root: Path) -> bool:
    """Is it a delete target outside the repository behind a glob the hook does not follow, whose last part names no
    guard, owner's file or secret? `rm` takes a link itself, not what it points to; the owner is asked instead of
    the delete being refused. Only the folder right before the last part may hold the glob (`/tmp/pytest-of-*/x`):
    a folder after it (`/tmp/*/lnk/x`), or a `**`, may be a link that leads into the repository. A trailing `/` goes
    through a link, so it is never spared."""
    paths = listed(root)
    if raw.endswith("/") or isinstance(paths, Unlisted):
        return False
    pattern = os.path.normpath(cwd.resolve() / (expanded(raw, cwd) or raw))
    if not unfollowed(landed(pattern, str(main_copy(root.resolve()))), str(main_copy(root.resolve()))):
        return False
    folders = pattern.split("/")[:-1]
    if [at for at, part in enumerate(folders) if GLOB.search(part)] != [len(folders) - 1] or "**" in folders[-1]:
        return False
    last = regex(pattern.rpartition("/")[2])
    names = {Path(path).name for path in paths if matches(path, KEPT)} | {".env", ".env.local"}
    return not any(last.fullmatch(name) for name in names)


def absolute(pattern: str, root: Path) -> list[str]:
    """The repository's paths whose absolute spelling, in this copy or the main one, an absolute pattern matches."""
    paths = listed(root)
    spelled = regex(pattern)
    copies = {str(root.resolve()), str(main_copy(root.resolve()))}
    found = [] if isinstance(paths, Unlisted) else paths
    return [f"{root.resolve()}/{path}" for path in found if any(spelled.fullmatch(f"{copy}/{path}") for copy in copies)]


def guessed(raw: str, cwd: Path, root: Path) -> bool:
    """May a word with an expansion the hook cannot read (`quality.s$(echo h)`, `scripts/checks/$name.py`) spell a
    protected file? `$PWD` and `$HOME` are read (`guarded.known`); an expansion that starts the word before a `/`
    may be any folders (`$d/quality.sh`, `${HOME%/}/...`), read from the folder the command runs in and from `/`;
    any other is any text within one folder. A word of expansions only says nothing."""
    here = known(raw, cwd)
    spelled = EXPANSION.sub("*", LEADING.sub("**/", here))
    if not spelled.strip("*/"):
        return False
    found = matched(spelled, cwd, root)
    if found is None:
        return True
    found += absolute(f"/{spelled}", root) if LEADING.match(here) else []
    return any(matches(relative(path, root) or "", PROTECTED) for path in found) or holds_guarded(here, cwd, root)


def holds_guarded(here: str, cwd: Path, root: Path) -> bool:
    """May the word, read as `guessed` reads it, name a folder that holds a protected file (`$d/scripts/checks`,
    `$d/.githooks/`, the repository's top; VK-63 point 30)? Its trailing `/` is dropped; a word of expansions, dots
    and slashes only says nothing here. Only ever adds to `guessed`."""
    folder = EXPANSION.sub("*", LEADING.sub("**/", here)).rstrip("/")
    if not folder.strip("*/."):
        return False
    found = matched(folder, cwd, root)
    if found is None:
        return True
    copies = {str(root.resolve()), str(main_copy(root.resolve()))}
    if LEADING.match(here) and any(regex(f"/{folder}").fullmatch(copy) for copy in copies):
        return True  # the repository's top
    found += absolute(f"/{folder}", root) if LEADING.match(here) else []
    inside = [path for path in (relative(path, root) for path in found) if path is not None]
    return any(covers(path, PROTECTED) for path in inside)


def unread_folder(raw: str, cwd: Path) -> str:
    """`raw` as the command spells it from a folder a `cd` to a value the hook cannot read led to (`cd $d/scripts`,
    then `rm checks/x.py`): that folder's spelling from its first unread part on, joined to a relative `raw`, so the
    word is judged as one with an expansion (VK-63 point 30). A `..` that climbs out of it puts an unread folder in
    front, which may be every folder. A word that is not relative, or a folder with no unread part, stays as is."""
    parts = cwd.parts
    at = next((index for index, part in enumerate(parts) if UNREAD_PART.search(part)), None)
    if at is None or raw.startswith(("/", "~", "$", "`")):
        return raw
    joined = os.path.normpath("/".join([*parts[at:], raw]))
    return joined if joined.startswith(parts[at]) else f"${{A}}/{joined}"
