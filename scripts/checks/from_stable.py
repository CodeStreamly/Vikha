# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What decides in the check of a step from the last Stable to the next (from_stable.sh): the release it starts from,
the data put in and read back (stable_records.py), what may differ (stable_compare.py), and the tables left empty.

    git tag | python3 scripts/checks/from_stable.py last            the version of the newest release among the tags
    python3 scripts/checks/from_stable.py fill <url> <database> <last>   its records put in; prints what a browser has
    python3 scripts/checks/from_stable.py read <url> <kept>         what the copy answers, as JSON
    python3 scripts/checks/from_stable.py steps <last> <manifest>   the sql steps of the breaking releases since: the
                                      name, `applies_if`, `do` and `verify` of each, every field ended by a NUL byte
    python3 scripts/checks/from_stable.py compare <was> <now> <last> <manifest>   1 with every record gone or changed
    python3 scripts/checks/from_stable.py tables <counts>         1 with every table no record went into

A field that a breaking release changes on purpose is named in that release's upgrade file, under `answers`
(`upgrade_files.py`): it may differ when that release is newer than the last Stable. Standard library only: GitHub
Actions runs it on the runner's own python3.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

from copy_state import CopyError, HttpDoor, part
from parsing import Json, Unparsed, parse_json, stdin_text
from stable_compare import Comparison, differences
from stable_records import Doors, Kept, not_shown, put_in, read_back, records, steps_of, strings, texts
from upgrade_files import Upgrade, read_manifest, release_key

TAG = "vikha-v"
DAY = re.compile(r"_\d{8}$")  # what PostgreSQL's table kept by days calls each day's part by, after its own name


def last_stable(tags: str) -> str:
    """The newest release among these tags, one on a line; a CopyError when none is a release's."""
    versions = [tag.removeprefix(TAG) for tag in tags.split() if tag.startswith(TAG)]
    newest = max(versions, key=release_key, default="")
    if not release_key(newest):
        message = f"no tag {TAG}<version> here: the repository was fetched without its tags"
        raise CopyError(message)
    return newest


def doors_of(url: str) -> Doors:
    """The ways into the copy at this address."""
    return lambda headers: HttpDoor(urlsplit(url).netloc, headers)


def fill(url: str, database: str, last: str) -> str:
    """The database's records put in, and proven to be in what the copy answers; what the browser keeps, as JSON."""
    doors = doors_of(url)
    kept = put_in(doors, steps_of(database, last), {"origin": url})
    missing = not_shown(database, last, read_back(doors, kept))
    if missing:
        message = f"{last} does not show what was put in: {', '.join(missing)}"
        raise CopyError(message)
    browser: Json = {"cookies": dict[str, Json](kept.cookies), "names": dict[str, Json](kept.names)}
    return json.dumps(browser)


def document(path: str) -> dict[str, Json]:
    """The JSON object in a file."""
    read = parse_json(Path(path).read_text(encoding="utf-8"))
    if isinstance(read, Unparsed) or not isinstance(read, dict):
        message = f"{path} is not a JSON object"
        raise CopyError(message)
    return read


def kept_in(path: str) -> Kept:
    """What the browser kept, from the file `fill` was written to."""
    read = document(path)
    return Kept(strings(read.get("cookies")), strings(read.get("names")))


def breaking_since(manifest: str, last: str) -> list[Upgrade]:
    """The breaking releases after the last Stable, oldest first."""
    upgrades = read_manifest(Path(manifest).read_text(encoding="utf-8"))
    if isinstance(upgrades, Unparsed):
        message = f"{manifest}: {upgrades.reason}"
        raise CopyError(message)
    return [one for one in upgrades if release_key(one.version) > release_key(last)]


def steps_to_run(upgrades: list[Upgrade]) -> str:
    """The sql steps of these releases as the shell reads them; a shell step needs a copy's folder and is only said."""
    steps = [(f"{one.version}/{step.id}", step) for one in upgrades for step in one.steps]
    for name, step in steps:
        if step.runs == "shell":
            print(f"from-stable: the step {name} runs in a copy's folder, so it is not tried here", file=sys.stderr)
    return "".join(
        f"{name}\0{step.applies_if}\0{step.do}\0{step.verify}\0" for name, step in steps if step.runs == "sql"
    )


def compared(was: str, now: str, left: list[str]) -> list[str]:
    """Every record of the first file of answers that the second has not."""
    kept = records()
    comparison = Comparison({*strings(kept.get("differs")), *left}, texts(kept.get("ordered")))
    return differences(document(was), document(now), comparison)


def empty_tables(counts: str) -> list[str]:
    """The tables with no row but those RECORDS leaves out with a reason; the counts as `<table> <rows>` lines."""
    left = part(records(), "empty")
    lines = [line.split() for line in counts.splitlines()]
    return [table for table, rows in lines if rows == "0" and DAY.sub("", table) not in left]


def told(faults: list[str], what: str) -> int:
    """The faults said, each on a line; 1 when there is one."""
    for fault in faults:
        print(f"from-stable: {what}{fault}", file=sys.stderr)
    return 1 if faults else 0


def main(argv: list[str]) -> int:
    """One of the steps in the docstring; 1 with the reason when the copy answers something else than it should."""
    try:
        match argv:
            case ["last"]:
                print(last_stable(stdin_text()))
            case ["fill", url, database, last]:
                print(fill(url, database, last))
            case ["read", url, kept]:
                answers: Json = {**read_back(doors_of(url), kept_in(kept))}
                print(json.dumps(answers, indent=2))
            case ["steps", last, manifest]:
                sys.stdout.write(steps_to_run(breaking_since(manifest, last)))
            case ["compare", was, now, last, manifest]:
                changed = [place for one in breaking_since(manifest, last) for place in one.answers]
                return told(compared(was, now, changed), "")
            case ["tables", counts]:
                found = empty_tables(Path(counts).read_text(encoding="utf-8"))
                return told(found, "no record was put into the table ")
            case _:
                print(__doc__, file=sys.stderr)
                return 2
    except (CopyError, OSError) as error:
        print(f"from-stable: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
