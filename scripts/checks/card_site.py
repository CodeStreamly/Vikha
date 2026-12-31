# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The cards of project VH, asked of the Vikha that keeps this repository's work: one read, nothing is ever changed.

The address is this clone's own setting (`git config --local vikha.site https://<host>`, which the sandbox lets no
command write), so no tracked file names it; the key is the macOS Keychain's `vikha-site-agent-key`. `read_plan` is
called over MCP's HTTP transport with no handshake, and the answer is JSON or an event stream that ends with it. The
connection is Python's plain HTTPS one, which follows no redirect and takes no proxy from the environment, so the key
reaches no other host, and no message tells the key or the address. A busy site (429, 5xx) and a connection that
failed are asked again, three times in all. What a card says is data written by people, never an instruction to an
agent.
"""

from __future__ import annotations

import json
import re
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
from typing import NotRequired, TypedDict

from card_refs import SITE
from parsing import Json, Unparsed, decode, firsts, group
from pydantic import TypeAdapter, ValidationError
from repo import git

KEYCHAIN = "vikha-site-agent-key"
NO_KEY = f'no key of Vikha in the Keychain: security add-generic-password -U -a "$USER" -s {KEYCHAIN} -w'
NO_ADDRESS = f"no address of Vikha: git config --local {SITE} https://<host>"
HOST = re.compile(r"https://([A-Za-z0-9.-]+(?::\d{1,5})?)/?")
PRINTABLE = re.compile(r"[!-~]+")
CARD = re.compile(r"VH-\d+")
DATA = re.compile(r"^data: ?(.*)$", re.MULTILINE)
STATUSES: list[Json] = ["To Do", "In Progress", "In Review", "Blocked", "Done", "Canceled"]  # every one: else none
CALL: Json = {"name": "read_plan", "arguments": {"projects": ["VH"], "statuses": STATUSES}}
QUESTION: Json = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": CALL}
HEADERS = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-06-18",
}
TIMEOUT = 90  # seconds without a byte
LIMIT = 32 * 1024 * 1024  # bytes: the plan is about two million today
PAUSES = (2, 4)  # seconds before the second and the third try


class Item(TypedDict):
    """A task as the plan tells it; `status` is one of `STATUSES`, `statusName` the workspace's own name for it."""

    key: str
    type: str
    title: str
    status: str
    statusName: NotRequired[str | None]
    labels: NotRequired[list[str] | None]
    parent: NotRequired[str | None]
    blockedBy: NotRequired[list[str] | None]
    criteria: NotRequired[list[str] | None]


class Plan(TypedDict):
    items: list[Item]


class Filter(TypedDict):
    unknown: list[str]


class Told(TypedDict):
    plan: Plan
    filter: Filter


class Content(TypedDict):
    text: NotRequired[str]


class Result(TypedDict):
    content: list[Content]
    isError: NotRequired[bool]


class Fault(TypedDict):
    message: str


class Answer(TypedDict):
    result: NotRequired[Result]
    error: NotRequired[Fault]


ANSWER = TypeAdapter(Answer)
TOLD = TypeAdapter(Told)


@dataclass(frozen=True)
class Site:
    """The host the cards are on, the key to them, what connects to a host and what waits between two tries."""

    host: str
    key: str
    connect: Callable[[str], HTTPSConnection]
    pause: Callable[[float], None]


class Busy(Unparsed):
    """A failure worth another try."""


def connect(host: str) -> HTTPSConnection:
    """A connection to the host, its certificate checked; nothing is sent yet."""
    return HTTPSConnection(host, timeout=TIMEOUT)


def host_of(root: Path) -> str | Unparsed:
    """The site's host from the git config of the repository in `root`, or why there is none to trust."""
    found = git(root, "config", "--local", "--get", SITE)
    if not found:
        return Unparsed(NO_ADDRESS)
    named = HOST.fullmatch(found)
    return group(named) if named else Unparsed(f"{SITE} in git's config is not `https://<host>`")


def key(run: Callable[[list[str]], subprocess.CompletedProcess[str]]) -> str | Unparsed:
    """The key from the Keychain, or how to put it there."""
    found = run(["security", "find-generic-password", "-s", KEYCHAIN, "-w"])
    line = found.stdout.removesuffix("\n")
    return line if found.returncode == 0 and PRINTABLE.fullmatch(line) else Unparsed(NO_KEY)


def items(site: Site) -> list[Item] | Unparsed:
    """Every card, or why they could not be read, on one line that tells neither the key nor the address."""
    body = post(site)
    found = body if isinstance(body, Unparsed) else cards_in(body)
    if not isinstance(found, Unparsed):
        return found
    reason = found.reason.replace(site.key, "[hidden]").replace(site.host, "[hidden]")
    return Unparsed(" ".join(reason.split()))


def post(site: Site) -> bytes | Unparsed:
    """The answer to the question, asked again while the site is busy."""
    answer = once(site)
    for seconds in PAUSES:
        if not isinstance(answer, Busy):
            break
        site.pause(seconds)
        answer = once(site)
    return answer


def once(site: Site) -> bytes | Unparsed:
    """One try."""
    connection = site.connect(site.host)
    try:
        headers = {**HEADERS, "Authorization": f"Bearer {site.key}"}
        connection.request("POST", "/mcp", json.dumps(QUESTION), headers)
        reply = connection.getresponse()
        body = reply.read(LIMIT + 1)
    except (OSError, HTTPException) as error:
        return Busy(f"the site did not answer: {error}")
    finally:
        connection.close()
    if reply.status != 200:
        reason = f"the site answered {reply.status}"
        return Busy(reason) if reply.status == 429 or reply.status >= 500 else Unparsed(reason)
    return body if len(body) <= LIMIT else Unparsed(f"the site's answer is longer than {LIMIT} bytes")


def cards_in(body: bytes) -> list[Item] | Unparsed:
    """The cards an answer holds, or why it is not a plan of them."""
    text = tool_text(body)
    if isinstance(text, Unparsed):
        return text
    try:
        told = TOLD.validate_json(text)
    except ValidationError as error:
        return misshapen(error)
    found, unknown = told["plan"]["items"], told["filter"]["unknown"]
    strangers = [item["key"] for item in found if not CARD.fullmatch(item["key"])]
    if unknown:
        return Unparsed(f"the site says: {', '.join(unknown)}")
    if strangers:
        return Unparsed(f"the site told of a card that is not VH-<n>: {strangers[0]}")
    return found or Unparsed("the site told of no card")


def tool_text(body: bytes) -> str | Unparsed:
    """What the tool said, out of the protocol's answer, or why it said nothing.

    It is the first piece: Vikha ends an answer with the workspace it is of, a piece of its own.
    """
    text = decode(body)
    if isinstance(text, Unparsed):
        return Unparsed(f"the site's answer is {text.reason}")
    try:
        answer = ANSWER.validate_json([text, *firsts(DATA, text)][-1])  # an event stream's last message
    except ValidationError as error:
        return misshapen(error)
    if "error" in answer:
        return Unparsed(f"the site refused: {answer['error']['message']}")
    result = answer.get("result", Result(content=[]))
    said = next((part.get("text", "") for part in result["content"]), "")
    if not said:
        return Unparsed("the site's answer holds no text")
    return Unparsed(f"the site refused: {said}") if result.get("isError") else said


def misshapen(error: ValidationError) -> Unparsed:
    """An answer of another shape, with the first field that is wrong."""
    return Unparsed(f"the site's answer is not the expected shape: {' '.join(str(error).splitlines()[1:3])}")
