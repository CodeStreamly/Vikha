# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The cards of Vikha's own work, written into one file, and which of them are free to take.

A task is a card `VH-<n>` in Vikha, read and changed with Vikha's own tools. This command, in its one form and outside
the sandbox (`.claude/settings.json` -> `sandbox.excludedCommands`), only reads:

    .venv/bin/python scripts/checks/cards.py

It asks for the whole project once (`card_site.py`) and writes `Docs/Tasks/cards.json` in the main copy: `asOf`, the
moment the site was asked, and `cards`, one a line. Git ignores the file and no agent edits it: the checks judge by it
(`card_refs.py`) and never ask the network, and a session searches it, since the plan itself is too long to read. Of a
security hole's card (`Security`) it holds the key, the status and the labels alone. The file is written whole, beside
the old one and then in its place, or not at all: any failure leaves it as it was and exits 1. A server of the site may
be some seconds behind the one that took a change.

Then the free cards are told in the order of work (`.claude/rules/workflow/tasks.md`): in To Do, no epic, every blocker
finished; a security hole first, then `guard`, `infrastructure`, `product`, the lowest number first. A card in Blocked
whose blockers are all finished is told apart. A blocker the file does not hold is not finished.

Last come the cards that cannot be taken as they are written, in the same order, each with what it lacks: of the cards
in To Do or In Progress, no epic and no security hole, each one with no epic, no kind among its labels (`guard`,
`infrastructure`, `product`) or no acceptance criteria. It is only told: a card is mended in Vikha by whoever takes it.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import card_site
from card_refs import FILE
from card_site import Item, Site
from guarded import main_copy
from night_push import without_callers_git
from parsing import Json, Unparsed
from program_run import command
from repo import ROOT

USAGE = "usage: .venv/bin/python scripts/checks/cards.py (no arguments)"
FINISHED = frozenset({"Done", "Canceled"})  # what the chart draws a finished status as, whatever its own name
ORDER = ("guard", "infrastructure", "product")
TAKEN = frozenset({"To Do", "In Progress"})  # the statuses whose cards are to be whole
SECURITY = "Security"  # the label of a security hole's card
HOLE = "Security hole, details in private advisory"  # how the title of one brought from GitHub begins
UNTOLD = "a security hole, told on its card alone"  # in place of its title, which would get into a report


def number(item: Item) -> int:
    """The number of the card's key."""
    return int(item["key"].removeprefix("VH-"))


def status(item: Item) -> str:
    """The status a person sees."""
    return item.get("statusName") or item["status"]


def is_hole(item: Item) -> bool:
    """Whether the card is of a security hole: by its label, or by the title such a card had on GitHub."""
    return SECURITY in (item.get("labels") or []) or item["title"].startswith(HOLE)


def line(item: Item) -> str:
    """The card's line in the file; of a security hole only what the checks judge by."""
    card: dict[str, Json] = {
        "key": item["key"],
        "status": status(item),
        "isOpen": item["status"] not in FINISHED,
        "labels": [*(item.get("labels") or [])],
    }
    if not is_hole(item):
        card["title"] = item["title"]
        card["type"] = item["type"]
        card["parent"] = item.get("parent")
        card["blockedBy"] = [*(item.get("blockedBy") or [])]
        card["criteria"] = [*(item.get("criteria") or [])]
    return json.dumps(card, ensure_ascii=False)


def text(items: list[Item], as_of: str) -> str:
    """The whole file: when the site was asked, then one card a line."""
    lines = ",\n".join(line(item) for item in items)
    return f'{{\n"asOf": {json.dumps(as_of)},\n"cards": [\n{lines}\n]\n}}\n'


def write(root: Path, whole: str) -> str | None:
    """Put the file in its place whole; why not, when a link on the way would carry it somewhere else."""
    path = root / FILE
    link = next((way for way in (path.parent.parent, path.parent) if way.is_symlink()), None)
    if link is not None:
        return f"{link.relative_to(root).as_posix()} is a symbolic link: nothing is written through it"
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, fresh = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(handle, "w", encoding="utf-8") as file:
        file.write(whole)
    Path(fresh).replace(path)
    return None


def rank(item: Item) -> tuple[int, int]:
    """Where the card stands in the order of work."""
    if is_hole(item):
        return -1, number(item)
    labels = item.get("labels") or []
    return next((at for at, label in enumerate(ORDER) if label in labels), len(ORDER)), number(item)


def named(items: list[Item]) -> list[str]:
    """Each card on one line, with nothing in it a terminal would obey and nothing told of a security hole."""
    titles = [UNTOLD if is_hole(item) else " ".join(item["title"].split()) for item in items]
    return [
        f"  {item['key']} {''.join(letter for letter in title if letter.isprintable())}"
        for item, title in zip(items, titles, strict=True)
    ]


def free(items: list[Item]) -> list[str]:
    """What can be taken now, as told to the session."""
    ended = {item["key"] for item in items if item["status"] in FINISHED}
    ready = [item for item in sorted(items, key=rank) if ended.issuperset(item.get("blockedBy") or [])]
    waiting = named([item for item in ready if status(item) == "To Do" and item["type"] != "epic"])
    past = named([item for item in ready if status(item) == "Blocked" and item.get("blockedBy")])
    told = ["free, in the order of work:", *waiting] if waiting else ["no card is free"]
    return [*told, *(["blocked, though every blocker is finished: can be taken now", *past] if past else [])]


def lacks(item: Item) -> str:
    """What the card lacks to be taken as it is written; empty when it is whole."""
    parts = {
        "no epic": item.get("parent"),
        "no kind among its labels": set(ORDER).intersection(item.get("labels") or []),
        "no acceptance criteria": item.get("criteria"),
    }
    return ", ".join(missing for missing, held in parts.items() if not held)


def unfit(items: list[Item]) -> list[str]:
    """The cards that cannot be taken as they are written, as told to the session; nothing when there is none."""
    due = [item for item in sorted(items, key=rank) if status(item) in TAKEN and item["type"] != "epic"]
    told = [f"  {item['key']} {missing}" for item in due if not is_hole(item) and (missing := lacks(item))]
    return ["cannot be taken as they are written:", *told] if told else []


def pull(root: Path, site: Site, as_of: str) -> int:
    """Read the cards, write the file as of this moment, tell what is free and what cannot be taken as it is written."""
    found = card_site.items(site)
    if isinstance(found, Unparsed):
        print(f"{found.reason}: {FILE} is as it was", file=sys.stderr)
        return 1
    fault = write(root, text(sorted(found, key=number), as_of))
    if fault is not None:
        print(fault, file=sys.stderr)
        return 1
    still = sum(item["status"] not in FINISHED for item in found)
    print("\n".join([f"{len(found)} cards, {still} open, in {FILE}", *free(found), *unfit(found)]))
    return 0


def main(argv: list[str]) -> int:
    """The command."""
    if argv:
        print(USAGE, file=sys.stderr)
        return 2
    without_callers_git()  # first: else a GIT_* variable could name another config, and so another host for the key
    host = card_site.host_of(ROOT)
    if isinstance(host, Unparsed):
        print(host.reason, file=sys.stderr)
        return 1
    key = card_site.key(command)
    if isinstance(key, Unparsed):
        print(key.reason, file=sys.stderr)
        return 1
    as_of = datetime.now(UTC).isoformat(timespec="seconds")
    return pull(main_copy(ROOT), Site(host, key, card_site.connect, time.sleep), as_of)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
