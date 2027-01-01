# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy of Vikha in memory for the tests of the step from the last Stable (stable_records.py, from_stable.py), and the
few invented records they put into it.

It answers as the server does: a person is who their cookie names, the workspace open is the one the cookie says, a
form is taken by the token's route alone, and an agent is let in by its secret.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs

from copy_state import Answer
from parsing import Json, parse_json

FORM = "application/x-www-form-urlencoded"

RECORDS: dict[str, Json] = {
    "databases": {
        "empty": [],
        "one": [
            {"call": "POST /api/who", "body": {"name": "Nadia"}},
            {"call": "POST /api/workspaces", "body": {"name": "Lumen Works"}},
            {"call": "POST /api/workspaces", "body": {"name": "Acme"}, "keep": {"workspace": "workspace.id"}},
            {"call": "POST /api/tasks", "body": {"title": "Pay by card"}, "keep": {"task": "tasks.-1.key"}},
            {"call": "POST /api/tasks", "body": {"title": "After {task}"}, "shows": "After HARB-1"},
            {"call": "POST /api/risks", "after": "1.4.0", "body": {"title": "Ice"}, "shows": "Ice"},
            {"call": "POST /api/ideas", "until": "1.3.9", "body": {"title": "Ice"}},
            {"call": "POST /mcp/consent", "body": {"workspace": "{workspace}"}, "keep": {"code": "redirect.?code"}},
            {"call": "POST /mcp/token", "form": True, "body": {"code": "{code}"}, "keep": {"token": "access_token"}},
        ],
    },
    "reads": {
        "copy": ["/api/session", "/api/workspaces"],
        "workspace": ["/api/plan", "/api/workspaces/{workspace}/agent-key"],
        "agents": {"token": "an AI client let in", "key": "an agent with the workspace's key"},
    },
    "ordered": [],
    "differs": {"/api/plan plan.today": "the day it is"},
    "empty": {"invoices": "come with an imported file"},
}


def write_records(folder: Path, **changes: Json) -> Path:
    """RECORDS with these changes, in a file."""
    path = folder / "records.json"
    path.write_text(json.dumps(RECORDS | changes))
    return path


@dataclass
class FakeStable:
    """A copy on some version: its workspaces by id, and every call it was asked."""

    kept: dict[str, dict[str, Json]] = field(default_factory=dict)
    asked: list[str] = field(default_factory=list)
    today: str = "2027-01-01"

    def write(self, call: str, sent: dict[str, Json], cookies: dict[str, str]) -> Answer:
        """A record put in, or a workspace made or opened."""
        match call:
            case "POST /api/who":
                return Answer(200, "{}", (f"who={sent['name']}; Path=/",))
            case "POST /api/workspaces":
                made = f"w{len(self.kept)}"
                none: list[Json] = []
                self.kept[made] = {"name": sent["name"], "tasks": none}
                return Answer(201, f'{{"workspace": {{"id": "{made}"}}}}', (f"open={made}; Path=/",))
            case "PUT /api/session":
                return Answer(200, "{}", (f"open={sent['workspace']}; Path=/",))
            case "POST /mcp/consent":
                address = f"http://localhost:4100/callback?code=code-{sent['workspace']}&state=1"
                return Answer(200, f'{{"redirect": "{address}"}}')
            case "POST /api/tasks":
                return self.task(sent, cookies["open"])
            case _:
                return Answer(404, '{"error": "Not Found"}')

    def task(self, sent: dict[str, Json], workspace: str) -> Answer:
        """A task kept in the workspace open, under the next key."""
        tasks = self.kept[workspace]["tasks"]
        assert isinstance(tasks, list)
        tasks.append({"key": f"HARB-{len(tasks) + 1}", **sent, "project": "harbor"})
        answer: Json = {"tasks": tasks}
        return Answer(200, json.dumps(answer))

    def read(self, path: str, cookies: dict[str, str]) -> Answer:
        """What is answered at this path to the person the cookies name."""
        if "who" not in cookies:
            return Answer(401, '{"error": "Enter first"}')
        drawn: list[Json] = [{"key": "DEMO-1", "project": "drawn"}]
        held = self.kept[cookies["open"]]["tasks"] if "open" in cookies else None
        items: list[Json] = [*drawn, *held] if isinstance(held, list) else drawn
        projects: Json = [{"id": "harbor", "own": True}, {"id": "drawn"}]
        rows: Json = [{"id": one, "name": kept["name"]} for one, kept in self.kept.items()]
        answers: dict[str, Json] = {
            "/api/session": {"person": cookies["who"]},
            "/api/workspaces": {"workspaces": rows},
            "/api/plan": {"plan": {"today": self.today, "projects": projects, "items": items}},
        }
        if path not in answers:
            return Answer(200, f"no JSON at {path}")
        return Answer(200, json.dumps(answers[path]))


@dataclass(frozen=True)
class FakeDoor:
    """A way into the copy whose requests carry these headers."""

    copy: FakeStable
    headers: dict[str, str]

    def ask(self, call: str, body: str, cookie: str) -> Answer:
        """The answer as the server gives it."""
        self.copy.asked.append(call)
        cookies = dict(pair.split("=", 1) for pair in cookie.split("; ") if pair)
        if call == "POST /mcp":
            return Answer(
                200 if self.headers.get("Authorization") == "Bearer token of code-w1" else 401, "event: tools"
            )
        if call == "POST /mcp/token":
            code = parse_qs(body).get("code", ["none"])[0] if self.headers.get("Content-Type") == FORM else "none"
            return Answer(200, f'{{"access_token": "token of {code}"}}')
        sent = parse_json(body or "{}")
        if call.startswith("GET "):
            return self.copy.read(call.removeprefix("GET "), cookies)
        return self.copy.write(call, sent if isinstance(sent, dict) else {}, cookies)
