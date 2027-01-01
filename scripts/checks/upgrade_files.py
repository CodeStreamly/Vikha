# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The upgrade files of the breaking releases (`deploy/upgrades/<version>.json`, #217): their format, read.

A breaking release has one file, written in the commit that breaks (`commit_message.py` refuses a breaking commit
that adds none). `scripts/bundle.sh` joins them into the release's `upgrade-manifest.json` (`{"releases": [...]}`),
which the copy's `upgrade.sh`, the release's notes (`upgrade_notes.py`) and an upgrading agent read. A file holds:

- `version`, `breaking` (always true), `min_from` (the oldest version that may upgrade to it at once, or null) and
  `stop` (true when a copy must install this release on its way to any later one);
- `summary`, and `steps`, each with `id`, `runs` (`sql` or `shell`), `what` (one action, in the imperative), the
  read-only check `applies_if`, `do` (safe to run twice), `verify` and `undo`;
- `replace`: the bundle's `files` and whether the `updater` must be replaced when the copy's upgrade.sh does not;
- `post_checks` (each `id`, `runs`, `what`, `check`) and `rollback` (the way back, line by line);
- `answers`, when the release changes what Vikha answers about a record already kept: each place, as
  `/api/plan plan.payments.label`, that `from_stable.sh` must not take for a record lost.

A sql command runs in the copy's `db` service as its superuser on the app's database; a check of it (`applies_if`,
`verify`, a post check) runs read only and holds when it prints `t`. A shell command runs in the copy's folder and
holds when it exits 0. A command goes into a double-quoted shell word and a Markdown code span as it is written, so
it holds no double quote, dollar sign, backquote or new line (`upgrade_check.py` checks all of this).

Standard library only: the release workflow runs it on the runner's python3.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from parsing import Json, Unparsed, parse_json

type Runner = Literal["sql", "shell"]

RELEASE = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")


@dataclass(frozen=True)
class Step:
    """One action of an upgrade, checked against the copy before it runs."""

    id: str
    runs: Runner
    what: str
    applies_if: str
    do: str
    verify: str
    undo: str


@dataclass(frozen=True)
class Check:
    """A check run once the new version answers."""

    id: str
    runs: Runner
    what: str
    check: str


@dataclass(frozen=True)
class Upgrade:
    """What a copy must do to reach one breaking release."""

    version: str
    breaking: bool
    min_from: str | None
    stop: bool
    summary: str
    steps: tuple[Step, ...]
    files: tuple[str, ...]
    updater: bool
    post_checks: tuple[Check, ...]
    rollback: tuple[str, ...]
    answers: tuple[str, ...] = ()


class InvalidError(ValueError):
    """A field of an upgrade file that is missing or of the wrong kind; turned into an `Unparsed` by its reader."""


def field(document: dict[str, Json], key: str) -> Json:
    if key not in document:
        raise InvalidError(f"no `{key}`")
    return document[key]


def text(document: dict[str, Json], key: str) -> str:
    value = field(document, key)
    if not isinstance(value, str) or not value:
        raise InvalidError(f"`{key}` is not a text")
    return value


def flag(document: dict[str, Json], key: str) -> bool:
    value = field(document, key)
    if not isinstance(value, bool):
        raise InvalidError(f"`{key}` is not true or false")
    return value


def items(document: dict[str, Json], key: str) -> list[Json]:
    value = field(document, key)
    if not isinstance(value, list):
        raise InvalidError(f"`{key}` is not a list")
    return value


def object_of(value: Json, what: str) -> dict[str, Json]:
    if not isinstance(value, dict):
        raise InvalidError(f"{what} is not an object")
    return value


def runner(document: dict[str, Json]) -> Runner:
    value = text(document, "runs")
    if value == "sql":
        return "sql"
    if value == "shell":
        return "shell"
    raise InvalidError(f"`runs` is `{value}`, not sql or shell")


def step_of(value: Json) -> Step:
    document = object_of(value, "a step")
    known = (text(document, "id"), runner(document), text(document, "what"))
    commands = (text(document, key) for key in ("applies_if", "do", "verify", "undo"))
    return Step(*known, *commands)


def check_of(value: Json) -> Check:
    document = object_of(value, "a post check")
    return Check(text(document, "id"), runner(document), text(document, "what"), text(document, "check"))


def lines(document: dict[str, Json], key: str) -> tuple[str, ...]:
    found = items(document, key)
    if not all(isinstance(line, str) and line for line in found):
        raise InvalidError(f"a line of `{key}` is not a text")
    return tuple(line for line in found if isinstance(line, str))


def upgrade_of(value: Json) -> Upgrade:
    document = object_of(value, "the file")
    version, breaking = text(document, "version"), flag(document, "breaking")
    min_from = field(document, "min_from")
    if min_from is not None and not isinstance(min_from, str):
        raise InvalidError("`min_from` is neither a version nor null")
    replace = object_of(field(document, "replace"), "`replace`")
    return Upgrade(
        version=version,
        breaking=breaking,
        min_from=min_from,
        stop=flag(document, "stop"),
        summary=text(document, "summary"),
        steps=tuple(step_of(step) for step in items(document, "steps")),
        files=lines(replace, "files"),
        updater=flag(replace, "updater"),
        post_checks=tuple(check_of(check) for check in items(document, "post_checks")),
        rollback=lines(document, "rollback"),
        answers=lines(document, "answers") if "answers" in document else (),
    )


def read_upgrade(source: str) -> Upgrade | Unparsed:
    """One upgrade file's text read, or what is wrong with it."""
    document = parse_json(source)
    if isinstance(document, Unparsed):
        return document
    try:
        return upgrade_of(document)
    except InvalidError as error:
        return Unparsed(str(error))


def release_key(version: str) -> tuple[int, ...]:
    """A release's version as numbers, to order releases by; a version that is not a release's comes first."""
    return tuple(int(part) for part in version.split(".")) if RELEASE.match(version) else ()


def read_manifest(source: str) -> list[Upgrade] | Unparsed:
    """The releases of an `upgrade-manifest.json`, oldest first, or what is wrong with it."""
    document = parse_json(source)
    if isinstance(document, Unparsed):
        return document
    try:
        releases = [upgrade_of(release) for release in items(object_of(document, "the manifest"), "releases")]
    except InvalidError as error:
        return Unparsed(str(error))
    return sorted(releases, key=version_order)


def version_order(upgrade: Upgrade) -> tuple[int, ...]:
    """Where a release's upgrade stands among the others: by its version."""
    return release_key(upgrade.version)
