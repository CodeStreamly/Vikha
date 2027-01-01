# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the check of a copy brought back puts in and reads (copy_state.py, #375), over a copy in memory.

`FakeCopy` answers the few routes the check asks as the server does (`apps/gantt/server/src/interface/`): a person
is who their cookie names, a workspace is open as the cookie says, and a new one is opened by making it.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import copy_state
import pytest
from copy_state import Answer, Browser, CopyError, HttpDoor
from parsing import Json, parse_json
from repo import ROOT


def workspace(name: str, people: list[str]) -> dict[str, Json]:
    """A workspace as the copy keeps it, with these people and no money."""
    team: list[Json] = [{"id": f"id-{person}", "name": person, "email": None} for person in people]
    tracker: Json = {"site": "", "tokenSet": False}
    return {"name": name, "settings": {"name": name, "tracker": tracker, "team": team}, "payments": [], "costs": []}


@dataclass
class FakeCopy:
    """A copy whose first workspace is Acme's, Nadia its owner, with one payment imported."""

    kept: dict[str, dict[str, Json]] = field(default_factory=dict)
    owners: dict[str, str] = field(default_factory=dict)
    asked: dict[str, Json] = field(default_factory=dict)

    def __post_init__(self) -> None:
        """Acme's workspace, as the first start drafts it from the team file."""
        self.kept["w0"] = {**workspace("Acme", ["Nadia", "Omar"]), "payments": [{"id": "PAY-1"}]}

    def make(self, name: str, owner: str, people: list[str]) -> Answer:
        """A workspace of this person's beside the others, opened."""
        made = f"w{len(self.kept)}"
        self.kept[made] = workspace(name, people)
        self.owners[made] = owner
        return Answer(201, "{}", (f"open={made}; Path=/; Secure",))

    def enter(self, name: str) -> Answer:
        """Entered by name: the first person owns the first workspace, any other is in none until they make one."""
        self.owners.setdefault("w0", name)
        own = [one for one, owner in self.owners.items() if owner == name]
        opened = (f"open={own[0]}; Path=/",) if own else ()
        return Answer(200, "{}", (*opened, f"who={name}; Path=/; Secure"))

    def write(self, call: str, sent: dict[str, Json], cookies: dict[str, str]) -> Answer:
        """A change to the open workspace, a switch or a new workspace."""
        if call == "POST /api/workspaces":
            return self.make(str(sent["name"]), cookies["who"], [])
        held = self.kept[cookies["open"]]
        match call:
            case "POST /api/costs":
                if not copy_state.part(sent, "change")["comment"]:
                    return Answer(422, '{"error": "a comment is required (up to 2000 characters)"}')
                held["costs"] = [sent["cost"]]
            case "PUT /api/workspace":
                settings = copy_state.part(sent, "workspace")
                tracker = {**copy_state.part(settings, "tracker"), "tokenSet": settings["token"] is not None}
                held["settings"] = {"name": settings["name"], "tracker": tracker, "team": []}
                held["name"] = settings["name"]
            case _:
                return Answer(200, "{}", (f"open={sent['workspace']}",))
        return Answer(200, "{}")

    def ask(self, call: str, body: str, cookie: str) -> Answer:
        """The answer as the server gives it."""
        cookies = dict(pair.split("=", 1) for pair in cookie.split("; ") if pair)
        read = parse_json(body or "{}")
        sent = read if isinstance(read, dict) else {}
        self.asked[call] = sent
        if call == "POST /api/who":
            return self.enter(str(sent["name"]))
        if "who" not in cookies:
            return Answer(401, '{"error": "Enter first"}')
        if not call.startswith("GET "):
            return self.write(call, sent, cookies)
        rows: Json = [
            {"id": one, "name": self.kept[one]["name"], "role": "owner", "current": one == cookies.get("open")}
            for one, owner in self.owners.items()
            if owner == cookies["who"]
        ]
        if call == "GET /api/workspaces":
            listed: Json = {"workspaces": rows}
            return Answer(200, json.dumps(listed))
        held = self.kept[cookies["open"]]
        plan: Json = {"people": [], "payments": held["payments"], "costs": held["costs"], "asOf": "now"}
        answers: dict[str, Json] = {
            "GET /api/workspace": {"workspace": held["settings"]},
            "GET /api/plan": {"plan": plan},
        }
        return Answer(200, json.dumps(answers[call]))


@pytest.fixture(name="filled")
def fixture_filled() -> FakeCopy:
    """A copy the check has filled."""
    copy = FakeCopy()
    copy_state.fill(copy, "invented-token")
    return copy


def test_ac1_the_data_put_in_is_read_back_for_every_workspace_of_both_people(filled: FakeCopy) -> None:
    state = parse_json(copy_state.read(filled))
    assert isinstance(state, dict)
    named = {person: [row["name"] for row in copy_state.objects(rows)] for person, rows in state.items()}
    assert named == {"Nadia": ["Acme", "Lumen Works"], "Omar": ["Quillbrook Studio"]}
    acme = copy_state.objects(state["Nadia"])[0]
    costs = copy_state.objects(copy_state.part(acme, "money")["costs"])
    assert [cost["title"] for cost in costs] == ["Design tool"]


def test_ac1_reading_twice_gives_the_same_text(filled: FakeCopy) -> None:
    assert copy_state.read(filled) == copy_state.read(filled)


def test_ac1_an_empty_copy_never_passes_for_the_one_filled() -> None:
    with pytest.raises(CopyError, match="does not hold the procurement Design tool, the workspace Lumen Works with"):
        copy_state.read(FakeCopy())


def test_ac1_a_payment_that_did_not_come_back_is_named(filled: FakeCopy) -> None:
    filled.kept["w0"]["payments"] = []
    with pytest.raises(CopyError, match=r"^the copy does not hold the payment PAY-1$"):
        copy_state.read(filled)


def test_ac2_a_token_that_did_not_come_back_is_named(filled: FakeCopy) -> None:
    filled.kept["w1"] = workspace("Lumen Works", [])
    with pytest.raises(CopyError, match=r"does not hold the workspace Lumen Works with its tracker's token$"):
        copy_state.read(filled)


def test_the_bodies_sent_are_those_the_server_is_tested_with_and_the_script_s_own_words(filled: FakeCopy) -> None:
    bodies = parse_json((ROOT / "scripts/checks/copy_state_bodies.json").read_text())
    assert isinstance(bodies, dict)
    procurement, settings = copy_state.part(bodies, "procurement"), copy_state.part(bodies, "settings")
    cost = {**copy_state.part(procurement, "cost"), "title": "Design tool"}
    change = {**copy_state.part(procurement, "change"), "by": "id-Nadia"}
    workspace_sent = {**copy_state.part(settings, "workspace"), "name": "Lumen Works", "token": "invented-token"}
    calls = ("POST /api/who", "POST /api/costs", "PUT /api/workspace")
    assert [filled.asked[call] for call in calls] == [
        {**copy_state.part(bodies, "entry"), "name": "Omar"},
        {"cost": cost, "change": change},
        {**settings, "workspace": workspace_sent},
    ]


@pytest.mark.parametrize("text", ["[]", "{}", "not JSON"])
def test_a_body_the_file_does_not_hold_is_named(text: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    bodies = tmp_path / "bodies.json"
    bodies.write_text(text)
    monkeypatch.setattr(copy_state, "BODIES", bodies)
    with pytest.raises(CopyError, match=r"bodies\.json holds no body «settings»$"):
        copy_state.tracker_settings("invented-token")


def test_a_first_workspace_without_the_team_file_s_people_is_not_filled() -> None:
    copy = FakeCopy()
    copy.kept["w0"] = workspace("Acme", ["Omar"])
    with pytest.raises(CopyError, match="team does not hold Nadia once"):
        copy_state.fill(copy, "invented-token")


def test_a_refusal_is_said_with_the_call_and_the_answer() -> None:
    with pytest.raises(CopyError, match=r'^GET /api/plan answered 401: {"error": "Enter first"}$'):
        Browser(FakeCopy()).ask("GET /api/plan")


def test_a_copy_that_does_not_answer_is_said_and_fails(capsys: pytest.CaptureFixture[str]) -> None:
    assert copy_state.main(["read", "http://127.0.0.1:1"]) == 1
    assert capsys.readouterr().err.startswith("copy_state: ")


def test_a_call_with_no_command_shows_how_it_is_run(capsys: pytest.CaptureFixture[str]) -> None:
    assert copy_state.main([]) == 2
    assert "copy_state.py read http://127.0.0.1:<port>" in capsys.readouterr().err


@dataclass
class Wire:
    """An HTTP connection that answers a picture's bytes and a cookie, and keeps what it was asked; a server's answer too."""

    asked: list[tuple[object, ...]]
    status: int = 200

    @property
    def headers(self) -> Wire:
        """The answer's headers."""
        return self

    def get_all(self, name: str) -> list[str] | None:
        """The lines of this header."""
        return ["who=Nadia; Path=/"] if name == "Set-Cookie" else None

    def request(self, *asked: object) -> None:
        """A request, kept."""
        self.asked.append(asked)

    def getresponse(self) -> Wire:
        """The answer."""
        return self

    def read(self) -> bytes:
        """The answer's body."""
        return b"\x89PNG"

    def close(self) -> None:
        """Nothing was open."""


def test_a_request_carries_the_door_s_headers_and_an_answer_that_is_no_text_is_spelt_out(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    wire = Wire([])

    def connected(_address: str, timeout: float) -> Wire:
        assert timeout > 0
        return wire

    monkeypatch.setattr(copy_state, "HTTPConnection", connected)
    door = HttpDoor("127.0.0.1:1", {"Content-Type": "text/plain", "Authorization": "Bearer acme"})
    assert door.ask("POST /mcp", "Nadia", "a=1") == Answer(200, "\\x89PNG", ("who=Nadia; Path=/",))
    headers = {"Content-Type": "text/plain", "Cookie": "a=1", "Authorization": "Bearer acme"}
    assert wire.asked == [("POST", "/mcp", b"Nadia", headers)]
