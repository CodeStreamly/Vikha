# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Invented records put into a copy of Vikha and read back through its answers, as a page does (from_stable.sh).

What is put in, what is read and what of an answer may differ stand in RECORDS. A step there is a request with its body;
`{name}` in either is something an earlier answer held, named by the step's `keep`: the path to it, where `-1` is the
last of a list and `?code` a field of an address's query. A step may name the releases it holds for: a Stable newer than
`after`, and none newer than `until`. `shows` is what the copy's answers must hold once every step is done, so a
record nobody reads back is noticed. Standard library only: GitHub Actions runs it on the runner's own python3.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from copy_state import Browser, CopyError, Door, objects, part
from parsing import Json, Unparsed, parse_json
from upgrade_files import release_key

RECORDS = Path(__file__).with_name("from_stable.json")
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
TOOLS: Json = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}

type Doors = Callable[[dict[str, str]], Door]
"""A way into the copy whose every request carries these headers."""


@dataclass(frozen=True)
class Kept:
    """What the browser of the person who put the records in has: its cookies, and what the answers gave it by name."""

    cookies: dict[str, str]
    names: dict[str, str]


def records() -> dict[str, Json]:
    """RECORDS, read."""
    document = parse_json(RECORDS.read_text(encoding="utf-8"))
    if isinstance(document, Unparsed) or not isinstance(document, dict):
        message = f"{RECORDS} is not a JSON object"
        raise CopyError(message)
    return document


def strings(value: Json) -> dict[str, str]:
    """The texts of a JSON object, by key; none for anything else."""
    pairs = value.items() if isinstance(value, dict) else ()
    return {key: one for key, one in pairs if isinstance(one, str)}


def texts(value: Json) -> list[str]:
    """The texts of a JSON list; none for anything else."""
    return [one for one in value if isinstance(one, str)] if isinstance(value, list) else []


def steps_of(database: str, stable: str) -> list[dict[str, Json]]:
    """The steps that fill this database of a copy on the release `stable`."""
    steps = objects(part(records(), "databases").get(database))
    on = release_key(stable)
    return [step for step in steps if release_key(str(step.get("after", ""))) < on <= until(step, on)]


def until(step: dict[str, Json], on: tuple[int, ...]) -> tuple[int, ...]:
    """The last release a step holds for: this one when it names none."""
    return release_key(str(step["until"])) if "until" in step else on


def filled(text: str, names: dict[str, str]) -> str:
    """The text with each `{name}` in it replaced."""
    for name, value in names.items():
        text = text.replace(f"{{{name}}}", value)
    return text


def found(answer: Json, path: str) -> str:
    """The text at this path of an answer; a CopyError when none is there."""
    value = answer
    for key in path.split("."):
        match value:
            case dict():
                value = value.get(key)
            case list() if value:
                value = value[int(key)]
            case str() if key.startswith("?"):
                value = parse_qs(urlsplit(value).query).get(key[1:], [""])[0]
            case _:
                value = None
    if not isinstance(value, str) or not value:
        message = f"no text at {path} of {json.dumps(answer)[:300]}"
        raise CopyError(message)
    return value


@dataclass
class Filling:
    """The records going into a copy in one browser: what the answers gave by name, and what refused ones did not."""

    doors: Doors
    page: Browser
    names: dict[str, str]
    lost: set[str] = field(default_factory=set)
    refused: list[str] = field(default_factory=list)

    def take(self, step: dict[str, Json]) -> None:
        """This step asked, unless it says something only a refused one would have given; a refusal is kept by name."""
        given = strings(step.get("keep"))
        missing = sorted(name for name in self.lost if f"{{{name}}}" in json.dumps(step))
        if missing:
            self.refused.append(f"{step['call']} was not asked: no answer gave {', '.join(missing)}")
            self.lost |= set(given)
            return
        try:
            answer = self.answer(step)
            self.names |= {name: found(answer, path) for name, path in given.items()}
        except CopyError as error:
            self.refused.append(str(error))
            self.lost |= set(given)

    def answer(self, step: dict[str, Json]) -> dict[str, Json]:
        """The answer to this step; a CopyError for a refusal."""
        call = filled(str(step["call"]), self.names)
        if step.get("form") is True:
            fields = {key: filled(one, self.names) for key, one in strings(step.get("body")).items()}
            return Browser(self.doors(FORM), self.page.cookies).taken(call, urlencode(fields))
        return self.page.taken(call, filled(json.dumps(step["body"]), self.names) if "body" in step else "")


def put_in(doors: Doors, steps: list[dict[str, Json]], names: dict[str, str]) -> Kept:
    """Every step asked of the copy in one browser; a CopyError naming each one refused or left out, once all were."""
    filling = Filling(doors, Browser(doors({})), names)
    for step in steps:
        filling.take(step)
    if filling.refused:
        raise CopyError("\n".join(filling.refused))
    return Kept(filling.page.cookies, filling.names)


def told(browser: Browser, call: str) -> Json:
    """What is answered: the status, and the body as JSON or as the text it is."""
    answer = browser.answer(call)
    body = parse_json(answer.body)
    return {"status": answer.status, "body": answer.body if isinstance(body, Unparsed) else body}


def kept_in_vikha(answer: Json) -> Json:
    """A plan's answer without the projects a tracker keeps and their tasks: in the demo studio the code draws both."""
    body = part(answer, "body") if isinstance(answer, dict) else {}
    plan = part(body, "plan")
    if not isinstance(answer, dict) or not plan:
        return answer
    projects: list[Json] = [one for one in objects(plan.get("projects")) if one.get("own") is True]
    own = {one.get("id") for one in objects(projects)}
    items: list[Json] = [one for one in objects(plan.get("items")) if one.get("project") in own]
    return {**answer, "body": {**body, "plan": {**plan, "projects": projects, "items": items}}}


def let_in(doors: Doors, names: dict[str, str]) -> dict[str, Json]:
    """Whether the copy still lets in each agent whose secret was kept: the status of its tools alone, which are the
    version's own."""
    read: dict[str, Json] = {}
    for name, agent in strings(part(records(), "reads").get("agents")).items():
        if name in names:
            door = doors({"Authorization": f"Bearer {names[name]}", "Accept": "application/json, text/event-stream"})
            read[agent] = {"status": door.ask("POST /mcp", json.dumps(TOOLS), "").status}
    return read


def read_back(doors: Doors, kept: Kept) -> dict[str, Json]:
    """Every answer RECORDS names, by where it was asked: the copy's own, each workspace's, and an agent's."""
    reads = part(records(), "reads")
    page = Browser(doors({}), dict(kept.cookies))
    read = {path: told(page, f"GET {path}") for path in texts(reads.get("copy"))}
    for row in objects(part(part(read, "/api/workspaces"), "body").get("workspaces")):
        names = {**kept.names, "workspace": str(row["id"])}
        page.ask("PUT /api/session", {"workspace": row["id"]})
        for path in texts(reads.get("workspace")):
            read[f"{row['name']}: {path}"] = kept_in_vikha(told(page, f"GET {filled(path, names)}"))
    return read | let_in(doors, kept.names)


def not_shown(database: str, stable: str, read: dict[str, Json]) -> list[str]:
    """What the steps of this database put in that no answer shows."""
    answers = json.dumps(read, ensure_ascii=False)
    shows = [str(step["shows"]) for step in steps_of(database, stable) if "shows" in step]
    return [words for words in shows if words not in answers]
