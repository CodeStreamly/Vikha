# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One exact Node runs the code everywhere, and `.node-version` at the root is the one place that says which.

A test that passes on one build of Node may fail on another, so what the gate checks on is what the image ships. The
gate reads the file when it starts and runs on no other Node (`turn.sh`, `use_named_node`). This check, a part of the
stage `catalog`, holds every other place that names a Node to the same release:

- a Dockerfile's `FROM node:` names it, a variant after it (`node:26.15.0-slim`);
- a workflow that sets a Node up reads it from the file (`node-version-file`) and has no number of its own;
- the range a package.json asks for (`engines.node`, a `>=`) takes it.

Nobody raises a release named by hand unless told that it is old, so `release_merge.py` compares it with nodejs.org's
list before every release of Vikha (`holds_release`).
"""

from __future__ import annotations

import re
import sys
from collections.abc import Callable
from http import HTTPStatus
from http.client import HTTPException, HTTPSConnection
from pathlib import Path

from parsing import Json, Unparsed, decode, group, parse_json
from program_run import Runner
from release_pull import BRANCH
from repo import ROOT, repository_files, text_of

FILE = ".node-version"
RELEASE = re.compile(r"\d+\.\d+\.\d+")
IMAGE = re.compile(r"FROM\s+(?:--\S+\s+)*(?:docker\.io/)?(?:library/)?(node(?:[:@]\S+)?)(?:\s|$)", re.IGNORECASE)
SETUP = re.compile(r"\s*(?:- )?uses:\s*actions/setup-node@")
NAMED = re.compile(r"\s*node-version(-file)?:\s*[\"']?([^\"'#]*[^\"'#\s])")
AT_LEAST = re.compile(r">=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?")
RAW = "Accept: application/vnd.github.raw+json"
RELEASED = ["api", "-H", RAW, f"repos/{{owner}}/{{repo}}/contents/{FILE}?ref={BRANCH}"]
SECONDS = 30  # for nodejs.org to answer


def image_findings(text: str, release: str) -> list[str]:
    """Each line of a Dockerfile that builds from another Node, by its number."""
    wanted = re.compile(rf"node:{re.escape(release)}(?:[-@]\S+)?")
    found = [(row, group(match)) for row, line in enumerate(text.splitlines(), 1) if (match := IMAGE.match(line))]
    return [
        f":{row}: builds from {image}, not node:{release} as {FILE} says"
        for row, image in found
        if not wanted.fullmatch(image)
    ]


def workflow_findings(text: str, _release: str) -> list[str]:
    """Each place of a workflow where a Node is set up by anything but the file."""
    found: list[tuple[int, str]] = []
    waiting = 0  # the line of a setup-node step that has not said its Node yet
    for row, line in enumerate([*text.splitlines(), "- the end"], 1):
        if waiting and line.lstrip().startswith("- "):
            found.append((waiting, "sets up no release"))
            waiting = 0
        if SETUP.match(line):
            waiting = row
        if named := NAMED.match(line):
            waiting = 0
            where = group(named, 2)
            if not group(named, 1):
                found.append((row, "names a Node itself"))
            elif where != FILE:
                found.append((row, f"reads its Node from {where}"))
    return [f":{row}: {what}; it is `node-version-file: {FILE}`" for row, what in found]


def manifest_findings(text: str, release: str) -> list[str]:
    """The range of Node a package.json asks for, when it leaves the release out or is no plain `>=`."""
    manifest = parse_json(text)
    engines = manifest.get("engines") if isinstance(manifest, dict) else None
    asked = engines.get("node") if isinstance(engines, dict) else None
    if asked is None:
        return []
    least = AT_LEAST.fullmatch(str(asked))
    if least and [int(group(least, part) or 0) for part in (1, 2, 3)] <= numbers(release):
        return []
    return [f": engines.node is {asked}, not a `>=` that takes {release} of {FILE}"]


def reader(relative: str) -> Callable[[str, str], list[str]] | None:
    """What reads a file of this name for the Node it names; None for a file that names none."""
    name = relative.rpartition("/")[2]
    if name.startswith("Dockerfile"):
        return image_findings
    if relative.startswith(".github/workflows/"):
        return workflow_findings
    return manifest_findings if name == "package.json" else None


def findings(relative: str, text: str, release: str) -> list[str]:
    """What one file says of Node that is not this release."""
    read = reader(relative)
    return [] if read is None else [relative + line for line in read(text, release)]


def problems(root: Path = ROOT, files: list[Path] | None = None) -> list[str]:
    """Every place that names another Node than the file, or the file itself when it holds no exact release."""
    release = (text_of(root / FILE) or "").removesuffix("\n")
    if not RELEASE.fullmatch(release):
        return [f"{FILE}: holds no exact release, as 26.15.0 is one"]
    listed = repository_files() if files is None else files
    named = [(path.relative_to(root).as_posix(), path) for path in listed]
    texts = [(name, text_of(path)) for name, path in named if reader(name)]
    return [line for name, text in texts if text is not None for line in findings(name, text, release)]


def numbers(release: str) -> list[int]:
    """The three numbers of a release, so that 26.9.0 stands before 26.15.0."""
    return [int(part) for part in release.split(".")]


def released(gh: Runner) -> str | Unparsed | None:
    """The Node of the release that waits to be merged, read on its own branch, since a number raised in this copy may
    not be pushed yet; None when none waits."""
    read = gh(RELEASED)
    if read.returncode != 0:
        return None if "HTTP 404" in read.stderr else Unparsed(f"{FILE} on GitHub: {read.stderr.strip()}")
    named = read.stdout.removesuffix("\n")
    return named if RELEASE.fullmatch(named) else Unparsed(f"{FILE} on GitHub: it names «{named}»")


def index() -> Json | Unparsed:
    """nodejs.org's list of every release of Node, or why it was not read."""
    connection = HTTPSConnection("nodejs.org", timeout=SECONDS)
    try:
        connection.request("GET", "/dist/index.json")
        answer = connection.getresponse()
        text = decode(answer.read())
    except (OSError, HTTPException) as error:
        return Unparsed(f"{type(error).__name__}: {str(error).strip()}")
    finally:
        connection.close()
    if answer.status != HTTPStatus.OK:
        return Unparsed(f"it answered {answer.status}")
    return text if isinstance(text, Unparsed) else parse_json(text)


def newer(release: str, listed: Json | Unparsed) -> dict[str, bool] | Unparsed:
    """Each release of the same major after this one, the newest first, with whether it mends security."""
    if isinstance(listed, Unparsed):
        return Unparsed(f"nodejs.org's list: {listed.reason}")
    rows = [row for row in listed if isinstance(row, dict)] if isinstance(listed, list) else []
    told = {str(row.get("version")).removeprefix("v"): row.get("security") for row in rows}
    known = {name: mends for name, mends in told.items() if RELEASE.fullmatch(name) and isinstance(mends, bool)}
    if release not in known:
        return Unparsed(f"nodejs.org's list: it does not list {release}")
    line = [name for name in known if numbers(name)[0] == numbers(release)[0] and numbers(name) > numbers(release)]
    return {name: known[name] for name in sorted(line, key=numbers, reverse=True)}


def holds_release(gh: Runner, read: Callable[[], Json | Unparsed]) -> bool:
    """Whether a newer Node of its line that mends security holds the release that waits. Any newer one is told, and so
    is what could not be read, which holds nothing."""
    release = released(gh)
    if release is None:
        return False
    found = release if isinstance(release, Unparsed) else newer(release, read())
    if isinstance(found, Unparsed):
        unknown = f"not known whether its Node is the newest of its line: {found.reason}"
        print(f"release: {unknown}; the release goes on.", file=sys.stderr)
        return False
    told = f"Node {release} ({FILE}) is not the newest of its line: {next(iter(found), '')} is out"
    mending = [name for name, mends in found.items() if mends]
    if mending:
        why = f"{told}, and security is mended in {', '.join(mending)}"
        step = f"raise {FILE} and the image's FROM lines, push, and run this again once release-please has taken them"
        print(f"release: not released: {why}; {step}.", file=sys.stderr)
    elif found:
        print(f"{told}.", flush=True)
    return bool(mending)
