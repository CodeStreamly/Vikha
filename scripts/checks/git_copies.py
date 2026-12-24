# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The repository's copies (the main one and its worktrees), and git run in one of them with its folders told.

git finds its folders and its config through files inside a copy: `.git`, and, in a worktree's own git folder,
`commondir`, `gitdir` and `config.worktree`. A call made through here is told them instead (GIT_DIR, GIT_COMMON_DIR,
GIT_WORK_TREE), takes its config from the main copy's `.git` alone, and gets no GIT_* variable of the caller:

- the main copy's git folder is its `.git`;
- a worktree's is the one under the main copy's `.git/worktrees` that it and the worktree's `.git` file name each
  other by, that names the main copy's `.git` as the common one, and that has no config of its own.

Any other folder is no copy (`CopyError`). Which copy a folder is in is read from paths; git is never asked. Another
repository a copy's index holds is refused too (`AnotherRepositoryError`): a tree made of the index would name that
repository's commit instead of its files. Vikha has no submodules.

    .venv/bin/python scripts/checks/git_copies.py <a copy's folder> <git's arguments>...    git, run in that copy
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from guarded import main_copy

WORKTREES = "worktrees"  # in the main copy's `.git`: a git folder for each worktree
GITLINK = "160000 "  # how the index lists another repository
VALID_HEAD = re.compile(r"ref:\s*refs/|[0-9a-f]{40}")


class CopyError(Exception):
    """A folder git may not read as a copy of the repository, or cannot, with the reason."""

    def advised(self) -> str:
        """The reason, with what to do about it when that is known."""
        return str(self)


class AnotherRepositoryError(CopyError):
    """The copy's index holds other repositories, at these paths."""

    def __init__(self, paths: list[str]) -> None:
        super().__init__("its index holds another repository, whose files would not go with it")
        self.paths = " ".join(paths)

    def advised(self) -> str:
        out = f"move it out of the copy, and take it out of the index with `git rm --cached {self.paths}`"
        return f"{self} ({self.paths}): {out}"


@dataclass(frozen=True)
class Copy:
    """A copy: its files, its own git folder, and the main copy's `.git`, which every copy shares."""

    place: Path
    folder: Path
    common: Path

    def told(self) -> dict[str, str]:
        """The variables that tell git the copy's folders."""
        return {"GIT_DIR": str(self.folder), "GIT_COMMON_DIR": str(self.common), "GIT_WORK_TREE": str(self.place)}

    def environment(self) -> dict[str, str]:
        """The caller's environment for git in this copy: the folders told, no other GIT_* variable."""
        return {name: value for name, value in os.environ.items() if not name.startswith("GIT_")} | self.told()

    def git(self, *args: str, index: Path | None = None) -> str:
        """What git printed, on the index at `index` when given, without the last newline; CopyError when it fails."""
        env = self.environment() | ({"GIT_INDEX_FILE": str(index)} if index is not None else {})
        call = ["git", *args]  # git from PATH with fixed arguments
        done = subprocess.run(call, cwd=self.place, capture_output=True, check=False, env=env)  # noqa: S603
        if done.returncode != 0:
            raise CopyError(f"git {args[0]} failed: {'; '.join(done.stderr.decode('utf-8', 'replace').splitlines())}")
        return done.stdout.decode("utf-8", "replace").strip()


def written_in(file: Path) -> str:
    """The text of one of git's own small files; "" when there is no such file or it may not be read."""
    is_there = file.is_file() and os.access(file, os.R_OK)
    return file.read_bytes().decode("utf-8", "replace").replace("\0", "") if is_there else ""


def named_by(pointer: Path) -> Path | None:
    """The folder or file a pointer file of git names, read from the pointer's own folder; None when it names none."""
    text = written_in(pointer).strip().removeprefix("gitdir: ")
    return (pointer.parent / text).resolve() if text else None


def common_of(root: Path) -> Path:
    """The main copy's `.git` for the copy at `root`, which the caller vouches for: its own, or, for a worktree, the
    one above `.claude/worktrees` or, made elsewhere, the one its `.git` file leads to."""
    main = main_copy(root.resolve())
    if (main / ".git").is_dir():
        return (main / ".git").resolve()
    folder = named_by(main / ".git")
    if folder is None or folder.parent.name != WORKTREES:
        raise CopyError("git made no copy of a repository there")
    return folder.parent.parent


def copy_of(place: Path, root: Path | None = None) -> Copy:
    """The copy at `place` of the repository `root` is a copy of (its own when none is given); CopyError when its
    folders do not name each other."""
    common = common_of(root or place)
    if place.is_dir() and place.samefile(common.parent):
        return Copy(common.parent, common, common)
    folder, pointer = named_by(place / ".git"), (place / ".git").resolve()
    if folder is None or folder.parent != common / WORKTREES or named_by(folder / "gitdir") != pointer:
        raise CopyError("its .git file is not the one git made")
    if named_by(folder / "commondir") != common or (folder / "config.worktree").exists():
        raise CopyError("its git folder names another one, or has a config of its own")
    return Copy(place.resolve(), folder, common)


def is_shared(folder: Path | None, common: Path) -> bool:
    """Whether the git folder is the main copy's or, by where it lies, one of its worktrees'."""
    return folder is not None and common in (folder, folder.parent.parent if folder.parent.name == WORKTREES else None)


def is_git_folder(folder: Path) -> bool:
    """Whether git takes the folder for a repository's git folder, by what git itself looks at; a folder that sends
    git on to a common one is not counted, so what looks like it is judged as part of the copy around it."""
    has_head = not (folder / "HEAD").is_symlink() and VALID_HEAD.match(written_in(folder / "HEAD")) is not None
    is_whole = all(os.access(folder / name, os.X_OK) for name in ("objects", "refs"))
    return has_head and is_whole and not (folder / "commondir").exists()


def holder(folder: Path, root: Path) -> Path | None:
    """The copy of `root`'s repository git would work in from `folder`: the nearest folder above it that is one, by
    git's list or by its own `.git` file; None when another repository is nearer, or there is none."""
    here, common = folder.resolve(), common_of(root)
    pointers = [named_by(entry / "gitdir") for entry in (common / WORKTREES).glob("*")]
    places = [common.parent, *(pointer.parent for pointer in pointers if pointer is not None)]
    known = [place for place in places if place.is_dir()]
    for at in (here, *here.parents) if here.is_dir() else ():
        found = next((place for place in known if place.samefile(at)), None)
        named = named_by(at / ".git")
        if found is not None or is_shared(named or (at / ".git").resolve(), common):
            return found or at
        if named is not None or is_git_folder(at / ".git") or is_git_folder(at):
            return None
    return None


def copy_holding(folder: Path, root: Path) -> Copy:
    """The copy of `root`'s repository git would work in from `folder`; CopyError when there is none to read."""
    place = holder(folder, root)
    if place is None:
        raise CopyError("it is in no copy of this repository")
    return copy_of(place, root)


def refuse_another_repository(copy: Copy, index: Path) -> None:
    """Raise AnotherRepositoryError when the index holds one."""
    entries = copy.git("ls-files", "-s", "-z", index=index).split("\0")
    held = [entry.split("\t", 1)[1] for entry in entries if entry.startswith(GITLINK)]
    if held:
        raise AnotherRepositoryError(held)


def main(argv: list[str]) -> int:
    """Run git with the arguments after the first in the copy at the folder the first one names; git's exit code."""
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        copy = copy_of(Path(argv[0]))
    except CopyError as error:
        print(f"{argv[0]} is not a copy git made: {error}", file=sys.stderr)
        return 2
    return subprocess.run(["git", *argv[1:]], cwd=copy.place, env=copy.environment(), check=False).returncode  # noqa: S603, S607


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
