"""Answers of the network as the adapters receive them, for fakes that stand in for Jira, Slack and the rest."""

from __future__ import annotations

import json
from dataclasses import dataclass

import requests


@dataclass(frozen=True)
class Text:
    """A body sent as this text, not as JSON (an iCal file, an HTML error page)."""

    value: str


def response(body: object = None, status: int = 200, headers: dict[str, str] | None = None) -> requests.Response:
    """A real requests.Response: `body` sent as JSON (a `Text` as it is); with this status and these headers."""
    out = requests.Response()
    out.status_code = status
    raw = body.value.encode() if isinstance(body, Text) else json.dumps(body).encode()
    out._content = b"" if body is None else raw  # noqa: SLF001 - how requests stores a body
    out.headers.update(headers or {})
    out.encoding = "utf-8"
    return out
