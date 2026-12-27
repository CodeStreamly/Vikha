# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The pages that say what Vikha does (`Docs/Product.md` and `Docs/Product/`): part of the stage `docs-site`.

A hub leads to the pages under it: `Docs/Product.md` to each area, an area's `<area>.md` to `<area>/<page>.md`. A
page fails when it is not in the navigation of `docs.json` (the site would hide it from its search and from agents)
or its hub does not link to it; when it is an area's hub and no group opens at it; when it has no title or
description or is longer than `LONGEST` lines; when an inline link leads to a file of this repository that is not on
the disk, so a moved code file brings its page back to be read; and when a «- » line under «Not yet» or «Not built
yet» names no issue, or any line there one that is closed. A page that is well formed and wrong passes: only reading
it beside the app finds that.
"""

from __future__ import annotations

import posixpath
import re
from pathlib import Path

import known_issues
from parsing import firsts, groups

LONGEST = 40  # lines of a page, its front matter counted: change it here and nowhere else
TOP = "Docs/Product.md"
FOLDER = "Docs/Product"
SOURCE = re.compile(r"^https://github\.com/CodeStreamly/Vikha/(?:blob|tree)/main/")
LINK = re.compile(r"\]\(([^)\s]+)\)")
FRONT = re.compile(r"\A---\n(.*?)\n---\n", re.DOTALL)
MISSING = re.compile(r"^## (Not yet|Not built yet)\n(.*?)(?=^## |\Z)", re.MULTILINE | re.DOTALL)
HEADS = ("title", "description")


def targets(page: str, text: str) -> list[str]:
    """Each file of this repository the page links to, from the repository's root."""
    found = []
    for link in firsts(LINK, text):
        address = link.split("#", 1)[0]
        if SOURCE.match(address):
            found.append(SOURCE.sub("", address))
        elif address and "://" not in address:
            found.append(posixpath.normpath(posixpath.join(posixpath.dirname(page), address)))
    return found


def shape_problems(text: str) -> list[str]:
    """A head that lacks its words, and a page that is too long."""
    front = "".join(firsts(FRONT, text))
    found = [
        f"has no {head} in its front matter"
        for head in HEADS
        if not re.search(rf"^{head}: *['\"]?[^\s'\"]", front, re.MULTILINE)
    ]
    lines = len(text.splitlines())
    return [*found, f"{lines} lines, over {LONGEST}: split it by question"] if lines > LONGEST else found


def line_problems(line: str, states: dict[int, str]) -> list[str]:
    """What is wrong with the issues one line names: none, one that is closed, one the board does not hold."""
    numbers = [int(number) for number in firsts(known_issues.ISSUE, line)]
    if not numbers and line.startswith("- "):
        return [f"names no issue: {line}"]
    unknown = [f"#{number} is not on the board" for number in numbers if number not in states]
    closed = [number for number in numbers if states.get(number) == known_issues.CLOSED]
    return unknown + [f"#{number} is closed: say what works now" for number in closed]


def issue_problems(text: str, states: dict[int, str]) -> list[str]:
    """Each line under «Not yet» or «Not built yet» that does not stand on an open issue."""
    return [
        f"«{title}» {fault}"
        for title, body in groups(MISSING, text)
        for line in body.splitlines()
        for fault in line_problems(line, states)
    ]


def menu_problems(page: str, named: list[str], roots: list[str]) -> list[str]:
    """A page the navigation leaves out, and an area's hub that is not the page its group opens at."""
    name = page.removesuffix(".md")
    if name not in named:
        return ["not in the navigation of docs.json"]
    if posixpath.dirname(page) == FOLDER and name not in roots:
        return ["a hub, but not the root of a group in docs.json"]
    return []


def hub_problems(page: str, texts: dict[str, str]) -> list[str]:
    """A page its hub does not lead to."""
    hub = f"{posixpath.dirname(page)}.md"
    linked = page == TOP or page in targets(hub, texts.get(hub, ""))
    return [] if linked else [f"{hub}, its hub, does not link to it"]


def problems(root: Path, named: list[str], roots: list[str]) -> list[str]:
    """Everything wrong with the tree, each finding with its page; nothing when the repository has no such tree."""
    paths = [path for path in (root / TOP, *sorted((root / FOLDER).rglob("*.md"))) if path.is_file()]
    texts = {path.relative_to(root).as_posix(): path.read_text(encoding="utf-8") for path in paths}
    if not texts:
        return []
    states = known_issues.board_states(root)
    if states is None:
        return [known_issues.UNREAD]
    found = []
    for page, text in texts.items():
        gone = [target for target in targets(page, text) if not (root / target).exists()]
        faults = menu_problems(page, named, roots) + hub_problems(page, texts)
        faults += shape_problems(text) + issue_problems(text, states)
        faults += [f"leads to {target}, which is not there" for target in gone]
        found += [f"{page}: {fault}" for fault in faults]
    return found
