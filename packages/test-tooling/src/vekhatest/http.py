"""Answers of the network as the adapters receive them, for fakes that stand in for Jira, Slack and the rest."""
from __future__ import annotations

import json

import requests


def response(body: object = None, text: str = "", status: int = 200,
             headers: dict[str, str] | None = None) -> requests.Response:
    """A real requests.Response: `body` sent as JSON, else `text`; with this status and these headers."""
    out = requests.Response()
    out.status_code = status
    out._content = text.encode() if body is None else json.dumps(body).encode()  # noqa: SLF001 - how requests stores a body
    out.headers.update(headers or {})
    out.encoding = "utf-8"
    return out
