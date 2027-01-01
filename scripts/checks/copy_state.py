# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a copy of Vikha holds, put in and read back through its own API as a browser does (copy_back.sh, #375).

`fill` enters a new copy by name as two invented people, records a procurement, makes a second workspace and one of the
second person's own, and keeps an invented tracker token in the second; its tracker's address is under `.invalid`, a
name that never resolves, so no tracker is ever asked. `read` prints every workspace the two belong to with its
settings, people and money, as JSON with sorted keys: the same text from the copy brought back is the proof. It fails
when something put in is not there, so two empty copies never pass for equal. Standard library only: GitHub Actions runs
it on the runner's own python3.

    python3 scripts/checks/copy_state.py fill http://127.0.0.1:<port> <token>
    python3 scripts/checks/copy_state.py read http://127.0.0.1:<port>
"""

from __future__ import annotations

import json
import sys
from collections.abc import Mapping
from dataclasses import dataclass, field
from http.client import HTTPConnection
from pathlib import Path
from typing import Protocol
from urllib.parse import urlsplit

from parsing import Json, Unparsed, parse_json

OWNER, COLLEAGUE = "Nadia", "Omar"
SECOND_WORKSPACE = "Lumen Works"
COLLEAGUES_WORKSPACE = "Quillbrook Studio"
PAYMENT, PROCUREMENT = "PAY-1", "Design tool"
BODIES = Path(__file__).with_name("copy_state_bodies.json")
MONEY = ("payments", "unplaced", "finance", "paymentsAsOf", "costs")
SECONDS = 60


class CopyError(Exception):
    """The copy answered something else than it should."""


@dataclass(frozen=True)
class Answer:
    """An HTTP answer: its status, its body and its Set-Cookie lines."""

    status: int
    body: str
    cookies: tuple[str, ...] = ()


class Door(Protocol):
    """Where a copy is reached."""

    def ask(self, call: str, body: str, cookie: str) -> Answer:
        """The answer to `<METHOD> <path>` with this JSON body (empty: none) and Cookie header."""
        ...


@dataclass(frozen=True)
class HttpDoor:
    """A copy on this machine, over plain HTTP, each request with these headers over the usual ones."""

    address: str
    headers: Mapping[str, str] = field(default_factory=dict)

    def ask(self, call: str, body: str, cookie: str) -> Answer:
        """The answer to one request, on a connection of its own; bytes that are no text, a picture's, are spelt out."""
        method, path = call.split(" ", 1)
        connection = HTTPConnection(self.address, timeout=SECONDS)
        headers = {"Content-Type": "application/json", "Cookie": cookie, **self.headers}
        connection.request(method, path, body.encode() or None, headers)
        answer = connection.getresponse()
        text = answer.read().decode(errors="backslashreplace")
        connection.close()
        return Answer(answer.status, text, tuple(answer.headers.get_all("Set-Cookie") or ()))


@dataclass
class Browser:
    """One person's browser on the copy. It keeps the cookies by hand: they are `Secure`, and this is plain HTTP."""

    door: Door
    cookies: dict[str, str] = field(default_factory=dict)

    def answer(self, call: str, body: str = "") -> Answer:
        """Whatever is answered to a request with this body, its cookies kept."""
        cookie = "; ".join(f"{name}={value}" for name, value in self.cookies.items())
        answer = self.door.ask(call, body, cookie)
        for line in answer.cookies:
            name, _, value = line.split(";", 1)[0].partition("=")
            self.cookies[name] = value
        return answer

    def ask(self, call: str, sent: Json = None) -> dict[str, Json]:
        """The JSON object answered; a CopyError for a refusal or for anything else."""
        return self.taken(call, "" if sent is None else json.dumps(sent))

    def taken(self, call: str, text: str) -> dict[str, Json]:
        """The JSON object answered to a request with this body; a CopyError for a refusal or for anything else."""
        answer = self.answer(call, text)
        body = parse_json(answer.body)
        if answer.status not in {200, 201} or isinstance(body, Unparsed) or not isinstance(body, dict):
            message = f"{call} answered {answer.status}: {answer.body[:300]}"
            raise CopyError(message)
        return body

    def enter(self, name: str) -> None:
        """Enter the copy by this name."""
        self.ask("POST /api/who", {**kept_body("entry"), "name": name})

    def make(self, name: str, start: str = "empty") -> None:
        """Make a workspace of this name, from the example or empty, and have it open."""
        self.ask("POST /api/workspaces", {**kept_body("making"), "name": name, "start": start})


def objects(value: Json) -> list[dict[str, Json]]:
    """The objects of a JSON list; none for anything else."""
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def part(document: dict[str, Json], key: str) -> dict[str, Json]:
    """The object under this key; an empty one when there is none."""
    value = document.get(key)
    return value if isinstance(value, dict) else {}


def kept_body(name: str) -> dict[str, Json]:
    """The body kept under this name in BODIES, which the server's own test reads too
    (`apps/gantt/server/test/interface/copyStateBodies.test.ts`): what the server takes and what is sent are one."""
    bodies = parse_json(BODIES.read_text())
    body = part(bodies, name) if isinstance(bodies, dict) else {}
    if not body:
        message = f"{BODIES} holds no body «{name}»"
        raise CopyError(message)
    return body


def procurement(person: Json) -> Json:
    """An invented monthly tool, recorded by this person of the plan, as the page's window sends it."""
    body = kept_body("procurement")
    cost: Json = {**part(body, "cost"), "title": PROCUREMENT}
    return {**body, "cost": cost, "change": {**part(body, "change"), "by": person}}


def tracker_settings(token: str) -> Json:
    """The second workspace's settings with the invented tracker and this token, as Settings sends them."""
    body = kept_body("settings")
    return {**body, "workspace": {**part(body, "workspace"), "name": SECOND_WORKSPACE, "token": token}}


def fill(door: Door, token: str) -> None:
    """Put the invented data in: a procurement, a second workspace with a tracker's token, a second person."""
    owner = Browser(door)
    owner.enter(OWNER)
    team = objects(part(owner.ask("GET /api/workspace"), "workspace").get("team"))
    ids = [person.get("id") for person in team if person.get("name") == OWNER]
    if len(ids) != 1:
        message = f"the first workspace's team does not hold {OWNER} once: {json.dumps(team)}"
        raise CopyError(message)
    owner.ask("POST /api/costs", procurement(ids[0]))
    owner.make(SECOND_WORKSPACE)
    owner.ask("PUT /api/workspace", tracker_settings(token))
    colleague = Browser(door)
    colleague.enter(COLLEAGUE)
    colleague.make(COLLEAGUES_WORKSPACE)


def workspaces_of(door: Door, name: str) -> list[Json]:
    """Every workspace the person entered by this name belongs to: its settings, its people and its money."""
    browser = Browser(door)
    browser.enter(name)
    held: list[Json] = []
    for row in objects(browser.ask("GET /api/workspaces").get("workspaces")):
        browser.ask("PUT /api/session", {"workspace": row.get("id")})
        plan = part(browser.ask("GET /api/plan"), "plan")
        money: Json = {key: plan.get(key) for key in MONEY}
        settings = part(browser.ask("GET /api/workspace"), "workspace")
        about: dict[str, Json] = {"id": row.get("id"), "name": row.get("name"), "role": row.get("role")}
        held.append({**about, "settings": settings, "people": plan.get("people"), "money": money})
    return held


def missing_from(state: dict[str, list[Json]]) -> list[str]:
    """What `fill` and the copy's own files put in that the state does not hold."""
    owned = objects(state[OWNER])
    second = [one for one in owned if one.get("name") == SECOND_WORKSPACE]
    tokens = [part(part(one, "settings"), "tracker").get("tokenSet") for one in second]
    others = [one for one in owned if one.get("name") != SECOND_WORKSPACE]
    first = json.dumps(others)
    wanted = {
        f"{OWNER} in the team": f'"name": "{OWNER}"' in first,
        f"{COLLEAGUE} in the team": f'"name": "{COLLEAGUE}"' in first,
        f"the payment {PAYMENT}": f'"id": "{PAYMENT}"' in first,
        f"the procurement {PROCUREMENT}": f'"title": "{PROCUREMENT}"' in first,
        f"the workspace {SECOND_WORKSPACE} with its tracker's token": tokens == [True],
        f"{COLLEAGUE}'s own workspace": len(state[COLLEAGUE]) > 0,
    }
    return [what for what, is_there in wanted.items() if not is_there]


def read(door: Door) -> str:
    """The copy's state as JSON with sorted keys; a CopyError naming what is not in it."""
    state = {name: workspaces_of(door, name) for name in (OWNER, COLLEAGUE)}
    missing = missing_from(state)
    if missing:
        message = f"the copy does not hold {', '.join(missing)}"
        raise CopyError(message)
    return json.dumps(state, indent=2, sort_keys=True)


def main(argv: list[str]) -> int:
    """Fill the copy at the address, or print what it holds; 1 with the reason when it answers something else."""
    try:
        match argv:
            case ["fill", url, token]:
                fill(HttpDoor(urlsplit(url).netloc), token)
            case ["read", url]:
                print(read(HttpDoor(urlsplit(url).netloc)))
            case _:
                print(__doc__, file=sys.stderr)
                return 2
    except (CopyError, OSError) as error:
        print(f"copy_state: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
