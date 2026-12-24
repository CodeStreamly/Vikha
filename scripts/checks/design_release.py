# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Take a design version into `apps/gantt/design-system` from its GitHub release, checked against its SHA256SUMS.

Each design version's release (the design repository's `version.yml`) carries the files `VERSION.json` → `files`
names, each under its base name, and SHA256SUMS, one `<sha256>  <repository path>` line per file. This script, by its
exact command, outside the sandbox (which cannot reach GitHub), from the repository's root:

    .venv/bin/python scripts/checks/design_release.py <tag>

refuses a tag not written `v<YYYY.MM.DD>[.<n>]` before anything is downloaded; downloads the release into a new
temporary folder; checks every file `VERSION.json` names: listed in SHA256SUMS under its repository path, present,
and of that sha256. One file missing or of another sha256 refuses the whole version, and nothing is copied. Then it
copies each file unchanged, names any release file `VERSION.json` does not take, and writes the tag, the tag's commit
(fetched into the designer's clone, `design_pull.py`) and each sha256 into `VERSION.json`. `VERSION.json` is the
sandboxed agent's to edit, and so is the folder, so a name that would leave the folder is refused, and every
file is read and written without following a symbolic link (each step opened with `O_NOFOLLOW`).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path

from design_pull import clone_path, git, refusal
from design_push import REPOSITORY, gh
from parsing import Json, groups, parse_json

TAG = re.compile(r"v\d{4}\.\d{2}\.\d{2}(?:\.\d+)?")
# A local name: one file, or one file in one folder, of plain words; never `..`, never absolute.
NAME = re.compile(r"[A-Za-z0-9][\w-]*(?:\.[\w-]+)*(?:/[A-Za-z0-9][\w-]*(?:\.[\w-]+)*)?", re.ASCII)
SUM = re.compile(r"^([0-9a-f]{64})  (\S+)$", re.MULTILINE)
SUMS = "SHA256SUMS"
VERSION = "VERSION.json"
FOLDER = Path(__file__).resolve().parents[2] / "apps/gantt/design-system"


def read_under(target: Path, name: str) -> str:
    """A file of the folder, read without following a symbolic link (OSError when it is one)."""
    descriptor = os.open(target / name, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(descriptor, encoding="utf-8") as file:
        return file.read()


def write_under(target: Path, local: str, content: bytes) -> None:
    """Write a file under the folder, each step opened without following a symbolic link (OSError on one)."""
    *folders, name = Path(local).parts
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    descriptor = os.open(target, flags)
    try:
        for folder in folders:
            with os.scandir(descriptor) as entries:
                present = {entry.name for entry in entries}
            if folder not in present:
                os.mkdir(folder, 0o755, dir_fd=descriptor)
            inner = os.open(folder, flags, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = inner
        written = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o644, dir_fd=descriptor)
        with os.fdopen(written, "wb") as file:
            file.write(content)
    finally:
        os.close(descriptor)


def read_version(target: Path) -> tuple[dict[str, Json], dict[str, str]] | str:
    """`VERSION.json` and the files it takes (local name → repository path); why not, when it names one astray."""
    if target.resolve() != target.absolute():
        return f"{target} is reached through a symbolic link"
    try:
        version = parse_json(read_under(target, VERSION))
    except OSError as error:
        return f"{VERSION} is not a plain file of the folder: {error}"
    files = version.get("files") if isinstance(version, dict) else None
    if not isinstance(version, dict) or not isinstance(files, dict) or not files:
        return f"{VERSION} names no files to take"
    taken = {local: source for local, source in files.items() if isinstance(source, str)}
    astray = [local for local in files if local not in taken or not NAME.fullmatch(local)]
    if astray:
        return f"{VERSION} names {astray[0]}, which is not a file of the design system's folder"
    return version, taken


def downloaded(tag: str, clone: Path, folder: Path) -> tuple[bool, str]:
    """The tag's commit, once its release is downloaded into `folder`; else why not."""
    refused = refusal(clone)
    if refused is not None:
        return False, refused
    got, said = gh("release", "download", tag, "--dir", str(folder))
    if not got:
        return False, f"the release of {tag} was not downloaded: {said}"
    fetched, said = git(clone, "fetch", "-q", "--no-recurse-submodules", "origin", "tag", tag)
    if not fetched:
        return False, f"git fetch of the tag {tag} failed: {said}"
    found, commit = git(clone, "rev-parse", "--verify", "-q", f"refs/tags/{tag}^{{commit}}")
    return (True, commit) if found else (False, f"the clone has no tag {tag}")


def digest(path: Path) -> str:
    """A file's sha256, as SHA256SUMS writes it."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def checked(files: dict[str, str], folder: Path) -> dict[str, str] | str:
    """Each local name's sha256, once every file is in the release as SHA256SUMS says; else why not."""
    sums_file = folder / SUMS
    text = sums_file.read_text(encoding="utf-8") if sums_file.is_file() else ""
    sums = {source: sha for sha, source in groups(SUM, text)}
    found: dict[str, str] = {}
    for local, source in files.items():
        asset = folder / Path(source).name
        if source not in sums or not asset.is_file():
            return f"the release has no {source}: nothing is copied"
        if digest(asset) != sums[source]:
            return f"{source} in the release is not the file SHA256SUMS names: nothing is copied"
        found[local] = sums[source]
    return found


def copied(files: dict[str, str], folder: Path, target: Path) -> list[str]:
    """Copy each checked file unchanged to its local name; the release's other files, not taken."""
    for local, source in files.items():
        write_under(target, local, (folder / Path(source).name).read_bytes())
    wanted = {Path(source).name for source in files.values()} | {SUMS}
    return sorted(path.name for path in folder.iterdir() if path.name not in wanted)


def take(tag: str, clone: Path, target: Path) -> int:
    """Take the release of `tag` into `target`; exit 1, saying why and copying nothing, when it cannot be done."""
    read = read_version(target)
    if isinstance(read, str):
        print(f"design release: {read}", file=sys.stderr)
        return 1
    version, files = read
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        found, commit = downloaded(tag, clone, folder)
        sums = checked(files, folder) if found else commit
        if isinstance(sums, str):
            print(f"design release: {sums}", file=sys.stderr)
            return 1
        try:
            extra = copied(files, folder, target)
        except OSError as error:
            print(f"design release: a file of the folder is a symbolic link, copy stopped: {error}", file=sys.stderr)
            return 1
    source = f"https://github.com/{REPOSITORY} at tag {tag} (commit {commit}), its release checked against {SUMS}"
    shas: dict[str, Json] = dict(sums)
    version |= {"source": source, "commit": commit, "version": tag, "sha256": shas}
    write_under(target, VERSION, (json.dumps(version, indent=2, ensure_ascii=False) + "\n").encode())
    left = f"; the release also holds {', '.join(extra)}, which {VERSION} does not take" if extra else ""
    print(f"design {tag} is taken: {len(files)} files, commit {commit}{left}.")
    return 0


def main(argv: list[str]) -> int:
    """Run `<tag>` on the designer's clone and the design system's folder."""
    if len(argv) != 1 or not TAG.fullmatch(argv[0]):
        print("usage: design_release.py <tag>, the tag written v<YYYY.MM.DD> or v<YYYY.MM.DD>.<n>", file=sys.stderr)
        return 2
    return take(argv[0], clone_path(), FOLDER)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
