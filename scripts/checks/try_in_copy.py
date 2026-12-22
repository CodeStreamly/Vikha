# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Try the working copy in a team's copy on this Mac: build its image here and run the copy on it, in minutes.

A fix is seen in a real copy before its gate and its commit: the image is built from the working tree as it is
(`apps/gantt/Dockerfile`, the app and its updater), tagged `ghcr.io/codestreamly/vikha:local` and `local-updater`, the
copy's `.env` is set to run it (`VIKHA_VERSION=local`) with its night update off (`VIKHA_AUTO_UPDATE=off`, so the night
does not take it back to a release), and the copy is started again and waited for. Nothing else in the copy is touched:
its data, secrets and other settings stay.

Settings' «Update to …», or `upgrade.sh`, brings the copy back to a release or an edge build newer than the working tree
(#400): the images say what they were built from, the tree's version.txt and its commit, the commit always marked
(`1a2b3c4+changes`, `1a2b3c4+local` for a clean tree). No published build has a mark, so the copy knows its build for
one made here, plans its update from that version, and no night update replaces it.

Runs outside Claude Code's sandbox only for the one copy folder this machine names, word for word, in its untracked
`.claude/settings.local.json` → `sandbox.excludedCommands`, never for any folder: a folder the sandbox may write could
hold a compose file of its own, and `docker compose up` would start it outside the sandbox. From the repository's
root; it touches only Docker's images and that copy's `.env` and containers:

    .venv/bin/python scripts/checks/try_in_copy.py <the copy's folder>
"""

from __future__ import annotations

import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from repo import ROOT

IMAGE = "ghcr.io/codestreamly/vikha"
TAG = "local"
PROJECT = re.compile(r"^name: vikha$", re.MULTILINE)
SETTINGS = {"VIKHA_VERSION": TAG, "VIKHA_AUTO_UPDATE": "off"}


def is_copy(folder: Path) -> bool:
    """Whether the folder holds a copy of Vikha: its compose file named `vikha` and its `.env`."""
    compose, env = folder / "compose.yaml", folder / ".env"
    return compose.is_file() and env.is_file() and PROJECT.search(compose.read_text("utf-8")) is not None


def set_line(text: str, name: str, value: str) -> str:
    """The `.env` text with `name=value` in place of its line (a commented one too), or added at the end."""
    line = re.compile(rf"^#?\s*{re.escape(name)}=.*$", re.MULTILINE)
    if line.search(text) is not None:
        return line.sub(f"{name}={value}", text, count=1)
    return f"{text.rstrip(chr(10))}\n{name}={value}\n"


class Shell(Protocol):
    """The programs this runs: one read for its output, one run in the open with its exit."""

    def read(self, call: list[str], folder: Path) -> str:
        """What the program printed, run in the folder."""
        ...

    def run(self, call: list[str], folder: Path) -> int:
        """The program run in the folder, its output on the terminal; its exit."""
        ...


@dataclass(frozen=True)
class Terminal:
    """The programs run on this machine, with no time limit: a build takes minutes."""

    def read(self, call: list[str], folder: Path) -> str:
        """What the program printed, run in the folder."""
        return subprocess.run(call, cwd=folder, capture_output=True, text=True, check=False).stdout  # noqa: S603

    def run(self, call: list[str], folder: Path) -> int:
        """The program run in the folder, its output on the terminal; its exit."""
        return subprocess.run(call, cwd=folder, check=False).returncode  # noqa: S603


def builds(version: str, commit: str, built_at: str) -> list[list[str]]:
    """The two builds from the working tree: the app, then its updater, each stamped with what it was built from."""
    common = ["docker", "build", "-f", "apps/gantt/Dockerfile", "--build-arg", f"VIKHA_BUILD={commit}"]
    stamp = ["--build-arg", f"VIKHA_VERSION={version}", "--build-arg", f"VIKHA_BUILT_AT={built_at}"]
    return [
        [*common, *stamp, "-t", f"{IMAGE}:{TAG}", "."],
        [*common, *stamp, "--target", "updater", "-t", f"{IMAGE}:{TAG}-updater", "."],
    ]


def commit_of(shell: Shell, root: Path) -> str:
    """The short commit the working tree grew from, marked `+changes` when it holds uncommitted ones, else `+local`."""
    short = shell.read(["git", "rev-parse", "--short", "HEAD"], root).strip()
    changed = shell.read(["git", "status", "--porcelain"], root).strip() != ""
    return f"{short}+changes" if changed else f"{short}+{TAG}"


def try_in(folder: Path, shell: Shell, root: Path = ROOT) -> int:
    """Build the working copy's images, set the copy to run them and start it again; 1 with the reason when not."""
    if not is_copy(folder):
        print(f"try_in_copy: {folder} holds no copy of Vikha (compose.yaml named vikha, and .env)", file=sys.stderr)
        return 1
    built_at = shell.read(["date", "-u", "+%Y-%m-%dT%H:%M:%SZ"], root).strip()
    version = (root / "version.txt").read_text("utf-8").strip()
    for build in builds(version, commit_of(shell, root), built_at):
        if shell.run(build, root) != 0:
            print("try_in_copy: the image did not build; the copy was not touched", file=sys.stderr)
            return 1
    env = folder / ".env"
    text = env.read_text("utf-8")
    for name, value in SETTINGS.items():
        text = set_line(text, name, value)
    env.write_text(text, "utf-8")
    if shell.run(["docker", "compose", "up", "-d", "--wait"], folder) != 0:
        print(f"try_in_copy: the copy did not start; see `docker compose logs` in {folder}", file=sys.stderr)
        return 1
    print(f"try_in_copy: {folder} runs the working copy ({TAG})")
    return 0


def main(argv: list[str]) -> int:
    """Try the working copy in the copy whose folder is the one argument."""
    match argv:
        case [folder]:
            return try_in(Path(folder).expanduser().resolve(), Terminal())
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
