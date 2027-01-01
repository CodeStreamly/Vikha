# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What is put into a copy of the last Stable and read back from it and from the next version (stable_records.py)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import stable_records
from copy_state import CopyError
from fake_stable import FakeDoor, FakeStable, write_records
from parsing import Json
from stable_records import Kept, found, not_shown, put_in, read_back, steps_of

STABLE = "1.4.0"


@pytest.fixture(name="records", autouse=True)
def fixture_records(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """The invented records in place of the check's own."""
    monkeypatch.setattr(stable_records, "RECORDS", write_records(tmp_path))


def filled(copy: FakeStable, database: str = "one") -> Kept:
    """What the browser has once the records of this database are in the copy."""
    return put_in(lambda headers: FakeDoor(copy, headers), steps_of(database, STABLE), {"origin": "http://here"})


def read(copy: FakeStable, kept: Kept) -> dict[str, Json]:
    """What the copy answers that browser."""
    return read_back(lambda headers: FakeDoor(copy, headers), kept)


def test_ac1_each_record_is_put_in_over_what_the_answers_before_it_gave() -> None:
    copy = FakeStable()
    kept = filled(copy)
    assert copy.kept == {
        "w0": {"name": "Lumen Works", "tasks": []},
        "w1": {
            "name": "Acme",
            "tasks": [
                {"key": "HARB-1", "title": "Pay by card", "project": "harbor"},
                {"key": "HARB-2", "title": "After HARB-1", "project": "harbor"},
            ],
        },
    }
    names = {"workspace": "w1", "task": "HARB-1", "code": "code-w1", "token": "token of code-w1"}
    assert kept == Kept({"who": "Nadia", "open": "w1"}, {"origin": "http://here", **names})


@pytest.mark.parametrize(
    ("stable", "asked"),
    [
        ("1.3.9", ["POST /api/ideas"]),
        ("1.3.10", []),
        ("1.4.0", []),
        ("1.4.1", ["POST /api/risks"]),
        ("2.0.0", ["POST /api/risks"]),
    ],
)
def test_ac1_a_record_is_asked_only_of_the_stables_that_take_it(stable: str, asked: list[str]) -> None:
    calls = [step["call"] for step in steps_of("one", stable)]
    assert [call for call in calls if call in {"POST /api/ideas", "POST /api/risks"}] == asked


def answered(body: Json) -> Json:
    """This body, answered with 200."""
    return {"status": 200, "body": body}


def plan_with(*items: Json) -> Json:
    """The answer of a workspace whose own project «harbor» has these tasks."""
    projects: Json = [{"id": "harbor", "own": True}]
    plan: Json = {"today": "2027-01-01", "projects": projects, "items": list(items)}
    return answered({"plan": plan})


def test_ac2_every_workspace_is_read_by_where_it_was_asked_without_what_the_code_draws() -> None:
    copy = FakeStable()
    pay: Json = {"key": "HARB-1", "title": "Pay by card", "project": "harbor"}
    after: Json = {"key": "HARB-2", "title": "After HARB-1", "project": "harbor"}
    rows: Json = [{"id": "w0", "name": "Lumen Works"}, {"id": "w1", "name": "Acme"}]
    key = "/api/workspaces/{workspace}/agent-key"
    assert read(copy, filled(copy)) == {
        "/api/session": answered({"person": "Nadia"}),
        "/api/workspaces": answered({"workspaces": rows}),
        "Lumen Works: /api/plan": plan_with(),
        f"Lumen Works: {key}": answered("no JSON at /api/workspaces/w0/agent-key"),
        "Acme: /api/plan": plan_with(pay, after),
        f"Acme: {key}": answered("no JSON at /api/workspaces/w1/agent-key"),
        "an AI client let in": {"status": 200},
    }


def test_ac2_an_empty_copy_is_read_by_whoever_did_not_enter() -> None:
    copy = FakeStable()
    refused: Json = {"status": 401, "body": {"error": "Enter first"}}
    assert read(copy, filled(copy, "empty")) == {"/api/session": refused, "/api/workspaces": refused}


@pytest.mark.parametrize(("stable", "missing"), [("1.4.0", []), ("1.5.0", ["Ice"])])
def test_ac2_a_record_no_answer_shows_is_noticed(stable: str, missing: list[str]) -> None:
    copy = FakeStable()
    assert not_shown("one", stable, read(copy, filled(copy))) == missing


def test_ac3_a_record_that_is_refused_is_named_with_the_answer() -> None:
    steps: list[dict[str, Json]] = [{"call": "POST /api/risks", "body": {"title": "Ice"}}]
    with pytest.raises(CopyError, match=r'^POST /api/risks answered 404: {"error": "Not Found"}$'):
        put_in(lambda headers: FakeDoor(FakeStable(), headers), steps, {})


def test_ac3_every_record_that_is_refused_is_named_and_what_waited_for_one_is_not_asked() -> None:
    copy = FakeStable()
    steps: list[dict[str, Json]] = [
        {"call": "POST /api/risks", "body": {"title": "Ice"}, "keep": {"risk": "risk.id"}},
        {"call": "POST /api/risks/{risk}", "body": {"title": "Thin ice"}},
        {"call": "POST /api/ideas", "body": {"title": "{origin}"}},
        {"call": "POST /api/workspaces", "body": {"name": "Acme"}},
    ]
    with pytest.raises(CopyError) as refused:
        put_in(lambda headers: FakeDoor(copy, headers), steps, {"origin": "http://here"})
    assert str(refused.value).splitlines() == [
        'POST /api/risks answered 404: {"error": "Not Found"}',
        "POST /api/risks/{risk} was not asked: no answer gave risk",
        'POST /api/ideas answered 404: {"error": "Not Found"}',
    ]
    assert copy.kept == {"w0": {"name": "Acme", "tasks": []}}


@pytest.mark.parametrize(
    ("answer", "path"),
    [({}, "task.key"), ({"task": []}, "task.-1"), ({"task": {"key": 7}}, "task.key"), ({"to": "/x?a=1"}, "to.?code")],
)
def test_an_answer_without_the_text_a_later_step_needs_is_named(answer: Json, path: str) -> None:
    with pytest.raises(CopyError, match=f"^no text at {re.escape(path)} of "):
        found(answer, path)


@pytest.mark.parametrize("text", ["[]", "not JSON"])
def test_a_file_of_records_that_does_not_read_is_named(text: str) -> None:
    stable_records.RECORDS.write_text(text)
    with pytest.raises(CopyError, match=r"records\.json is not a JSON object$"):
        steps_of("one", STABLE)
