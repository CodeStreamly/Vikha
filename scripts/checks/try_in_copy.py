# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Try the working copy in a team's copy on this Mac: build its image here and run the copy on it, in minutes.

A fix is seen in a real copy before its gate and its commit: the image is built from the working tree as it is
(`apps/gantt/Dockerfile`, the app and its updater), tagged `ghcr.io/codestreamly/vikha:local` and `local-updater`, the
copy's data is dumped into its `backups/`, its `.env` is set to run the image (`VIKHA_VERSION=local`), and the copy is
started again and waited for. Nothing else in the copy is touched: its data, secrets and other settings stay, its night
update as the team set it. With no dump the copy is left as it is: the working tree may hold a migration.

Settings' «Update to …», or `upgrade.sh`, brings the copy back to a release or an edge build newer than the working tree
(#400): the images say what they were built from, the tree's version.txt and its commit, the commit always marked
(`1a2b3c4+changes`, `1a2b3c4+local` for a clean tree). No published build has a mark, so the copy knows its build for
one made here, plans its update from that version, and no night update replaces it.

The copy is the one Docker runs on this Mac, wherever it was installed: its containers name the folder they were
started from. Runs outside Claude Code's sandbox (`.claude/settings.json` → `sandbox.excludedCommands`), so it takes no
folder, and refuses a copy in one a sandboxed command may write: such a folder could hold a compose file of its own,
and `docker compose up` would start it outside the sandbox. From the repository's root; it touches only Docker's images
and that copy's `.env` and containers:

    .venv/bin/python scripts/checks/try_in_copy.py
"""

from __future__ import annotations

import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from tempfile import gettempdir
from typing import Protocol

from parsing import Json, Unparsed, parse_json
from repo import ROOT

IMAGE = "ghcr.io/codestreamly/vikha"
TAG = "local"
PROJECT = re.compile(r"^name: vikha$", re.MULTILINE)
STOP_DUMPS = "gantt-*-stop.dump"
LABEL = "com.docker.compose.project"
STARTED_FROM = ["docker", "ps", "--all", "--filter", f"label={LABEL}=vikha", "--format"]
FOLDER = f'{{{{.Label "{LABEL}.working_dir"}}}}'
TEMPORARY = (gettempdir(), "/tmp", "/private/tmp")  # noqa: S108 - named to be refused, never written
OPENED = (("sandbox", "filesystem", "allowWrite"), ("permissions", "additionalDirectories"))


def listed(document: Json, keys: tuple[str, ...]) -> list[str]:
    """The texts of the list under these keys, one inside the other; none when the document holds no such list."""
    for key in keys:
        document = document.get(key) if isinstance(document, dict) else None
    return [each for each in document if isinstance(each, str)] if isinstance(document, list) else []


def opened_by(settings: Path) -> list[str]:
    """The folders a settings file of Claude Code lets a sandboxed command write; all of them when it does not parse."""
    if not settings.is_file():
        return []
    document = parse_json(settings.read_text("utf-8"))
    if isinstance(document, Unparsed):
        return ["/"]
    return [folder for keys in OPENED for folder in listed(document, keys)]


def is_open(folder: Path, root: Path) -> bool:
    """Whether a sandboxed command may write the folder: the repository, a temporary one, or one the settings add."""
    files = [of / ".claude" / name for of in (Path.home(), root) for name in ("settings.json", "settings.local.json")]
    named = [str(root), *TEMPORARY, *(each for file in files for each in opened_by(file))]
    return any(folder.is_relative_to((root / Path(each).expanduser()).resolve()) for each in named)


def is_copy(folder: Path) -> bool:
    """Whether the folder holds a copy of Vikha: its compose file named `vikha` and its `.env`."""
    compose, env = folder / "compose.yaml", folder / ".env"
    return compose.is_file() and env.is_file() and PROJECT.search(compose.read_text("utf-8")) is not None


def set_line(text: str, name: str, value: str) -> str:
    """The `.env` text with `name=value` for its last line as Compose reads it, else for one put aside, else added."""
    for before in (r"[ \t]*(?:export[ \t]+)?", r"#[ \t]*"):
        found = list(re.finditer(rf"^{before}{re.escape(name)}[ \t]*[=:].*$", text, re.MULTILINE))
        if found:
            return f"{text[: found[-1].start()]}{name}={value}{text[found[-1].end() :]}"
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
    changed = shell.read(["git", "status", "--porcelain", "--ignore-submodules=all"], root).strip() != ""
    return f"{short}+changes" if changed else f"{short}+{TAG}"


def dumped(folder: Path, shell: Shell) -> Path | None:
    """The dump the copy's backup service writes as it stops; None, the service started again, when it wrote none."""
    before = set((folder / "backups").glob(STOP_DUMPS))
    stopped = shell.run(["docker", "compose", "stop", "backup"], folder) == 0
    written = [each for each in (folder / "backups").glob(STOP_DUMPS) if each not in before and each.stat().st_size > 0]
    if stopped and written:
        return max(written)
    shell.run(["docker", "compose", "start", "backup"], folder)
    return None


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
    dump = dumped(folder, shell)
    if dump is None:
        print("try_in_copy: the copy's data was not dumped; the copy was not touched", file=sys.stderr)
        return 1
    env = folder / ".env"
    env.write_text(set_line(env.read_text("utf-8"), "VIKHA_VERSION", TAG), "utf-8")
    if shell.run(["docker", "compose", "up", "-d", "--wait"], folder) != 0:
        print(f"try_in_copy: the copy did not start; see `docker compose logs` in {folder}", file=sys.stderr)
        return 1
    print(f"try_in_copy: {folder} runs the working copy ({TAG}); its data before: {dump}")
    return 0


def try_out(shell: Shell, root: Path = ROOT) -> int:
    """Find the copy Docker runs and try the working copy in it; 1 with the reason when there is no one such copy."""
    lines = shell.read([*STARTED_FROM, FOLDER], root).splitlines()
    match sorted({Path(line).resolve() for line in lines if line.strip()}):
        case []:
            reason = "Docker lists no copy of Vikha: install one (deploy/INSTALL.md), or start Docker"
        case [folder] if is_open(folder, root):
            reason = f"a sandboxed command may write {folder}: a copy there is not started"
        case [folder]:
            return try_in(folder, shell, root)
        case folders:
            reason = f"Docker lists copies of Vikha from several folders: {', '.join(map(str, folders))}"
    print(f"try_in_copy: {reason}", file=sys.stderr)
    return 1


def main(argv: list[str]) -> int:
    """Try the working copy in the copy on this Mac; no argument is taken."""
    if argv:
        print(__doc__, file=sys.stderr)
        return 2
    return try_out(Terminal())


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
