# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A Vikha that answers from a list over a pair of joined sockets: no port is opened and no key is real.

What it sends is what the server in `apps/gantt/server/src` sends: a tool's answer is an event stream of one message in
chunks, with no `isError` unless it is one, and ends with the workspace it is of, a text piece of its own.
"""

from __future__ import annotations

import json
import socket
from http.client import HTTPSConnection
from pathlib import Path

import card_site
from gitrepo import new_repo, run_git
from parsing import Json

HOST = "vikha.example"
KEY = "vk_invented-key"


class Wire(HTTPSConnection):
    """A connection whose other end has already written its answer; `sent` is what was asked."""

    def __init__(self, host: str, answer: bytes | Exception) -> None:
        super().__init__(host)
        self.answer = answer
        self.sent = b""

    def connect(self) -> None:
        """Join the two ends, or fail as told."""
        if isinstance(self.answer, Exception):
            raise self.answer
        self.sock, self.far = socket.socketpair()
        self.far.sendall(self.answer)
        self.far.shutdown(socket.SHUT_WR)

    def close(self) -> None:
        """Keep what was asked, then close both ends."""
        super().close()
        if not isinstance(self.answer, Exception) and self.far.fileno() != -1:
            self.sent = self.far.recv(65536)
            self.far.close()


class FakeSite:
    """Each connection takes the next answer: a status and its body, the bytes as they are, or the connection's failure."""

    def __init__(self, *answers: tuple[int, str | bytes] | bytes | Exception) -> None:
        self.answers = list(answers)
        self.asked: list[Wire] = []
        self.pauses: list[float] = []

    def connect(self, host: str) -> Wire:
        """The next answer, to whoever connects."""
        answer = self.answers.pop(0)
        self.asked.append(Wire(host, written(*answer) if isinstance(answer, tuple) else answer))
        return self.asked[-1]

    def site(self) -> card_site.Site:
        """The site as the script knows it, with this one behind its host."""
        return card_site.Site(HOST, KEY, self.connect, self.pauses.append)


def written(status: int, body: str | bytes) -> bytes:
    """An answer as it goes over the wire, in one chunk; a redirect leads to another host."""
    held = body.encode() if isinstance(body, str) else body
    lines = [f"HTTP/1.1 {status} As told", "Location: https://elsewhere.example/mcp", "Transfer-Encoding: chunked"]
    chunk = f"{len(held):x}\r\n".encode() + held + b"\r\n" if held else b""
    return "\r\n".join([*lines, "", ""]).encode() + chunk + b"0\r\n\r\n"


def make_item(key: str, status: str = "To Do", name: str | None = None) -> dict[str, Json]:
    """A task as `read_plan` tells it: its status as the chart names it, and as its workspace does."""
    kept: dict[str, Json] = {"statusName": name, "labels": None, "parent": None, "criteria": None}
    return {"key": key, "type": "task", "title": f"Task {key}", "status": status, **kept, "spent": None}


def plan_text(*items: Json, unknown: tuple[str, ...] = ()) -> str:
    """The text a tool answers with: the plan's tasks and what the filter did not know."""
    left: Json = {"applied": {}, "leftOut": {"items": 0}, "unknown": list(unknown)}
    answer: Json = {"plan": {"items": list(items)}, "notes": [], "problems": [], "filter": left}
    return json.dumps(answer, ensure_ascii=False)


def message(text: str, *, is_error: bool = False) -> str:
    """The protocol's message with the text a tool answered with, signed as `signed()` of `agentPlaces.ts` does."""
    place: Json = {"workspace": {"name": "Acme", "address": "acme"}}
    content: Json = [{"type": "text", "text": text}, {"type": "text", "text": json.dumps(place)}]
    result: Json = {"content": content, "isError": True} if is_error else {"content": content}
    answer: Json = {"result": result, "jsonrpc": "2.0", "id": 1}
    return json.dumps(answer, ensure_ascii=False)


def stream(sent: str) -> str:
    """The message as the one event of a stream."""
    return f"event: message\ndata: {sent}\n\n"


def told(text: str, *, is_error: bool = False) -> str:
    """What the site sends when a tool answers with this text."""
    return stream(message(text, is_error=is_error))


def make_copy(where: Path) -> Path:
    """A main copy whose git config names the site."""
    root = new_repo(where)
    run_git(root, "config", "vikha.site", f"https://{HOST}")
    return root
