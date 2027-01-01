# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What of an answer counts as lost or changed between the last Stable and the next version (stable_compare.py)."""

from __future__ import annotations

import pytest
from parsing import Json
from stable_compare import Comparison, differences

PIER: Json = {"id": "pier", "title": "The pier opens"}
CARD: Json = {"id": "card", "title": "Pay by card"}


def answers(body: Json, status: int = 200) -> dict[str, Json]:
    """What Acme's plan is answered with."""
    return {"Acme: /api/plan": {"status": status, "body": body}}


def faults(was: Json, now: Json) -> list[str]:
    """What is said of the second body after the first, `today` being left out and the order of `steps` a record."""
    return differences(answers(was), answers(now), Comparison({"/api/plan today"}, {"/api/plan steps"}))


@pytest.mark.parametrize(
    ("was", "now"),
    [
        ({"title": "Harbor"}, {"title": "Harbor", "code": None}),
        ({"items": [PIER]}, {"items": [CARD, PIER]}),
        ({"items": [PIER, CARD]}, {"items": [CARD, PIER]}),
        ({"items": [PIER]}, {"items": [{"id": "pier", "title": "The pier opens", "code": "P"}]}),
        ({"labels": ["Launch", "Till"]}, {"labels": ["Till", "New", "Launch"]}),
        ({"log": [{"by": "Nadia"}, {"by": None}]}, {"log": [{"by": None}, {"by": "Nadia", "agent": None}]}),
        ({"today": "2027-01-01"}, {"today": "2027-01-02"}),
        ({"today": "2027-01-01"}, {}),
        ({"steps": [PIER, CARD]}, {"steps": [PIER, {"id": "new"}, CARD]}),
        ({"items": []}, {"items": [PIER]}),
    ],
)
def test_ac2_what_a_new_version_adds_or_may_say_otherwise_is_no_difference(was: Json, now: Json) -> None:
    assert faults(was, now) == []


@pytest.mark.parametrize(
    ("was", "now", "said"),
    [
        ({"code": "HARB"}, {}, 'code is gone, it was "HARB"'),
        ({"code": "HARB"}, {"code": None}, 'code was "HARB" and is now null'),
        ({"paid": True}, {"paid": 1}, "paid was true and is now 1"),
        (
            {"items": [PIER, CARD]},
            {"items": [CARD]},
            f'items[pier] is gone, it was {{"id": "pier", "title": "{"The pier opens"}"}}',
        ),
        (
            {"items": [PIER]},
            {"items": [{"id": "pier", "title": "Pier"}]},
            'items[pier].title was "The pier opens" and is now "Pier"',
        ),
        (
            {"tasks": [{"key": "HARB-1", "due": 4}]},
            {"tasks": [{"key": "HARB-1"}]},
            "tasks[HARB-1].due is gone, it was 4",
        ),
        ({"items": [PIER]}, {"items": None}, 'items was [{"id": "pier", "title": "The pier opens"}] and is now null'),
        ({"labels": ["Till", "Till"]}, {"labels": ["Till"]}, 'labels[1] is gone or changed, it was "Till"'),
        ({"labels": [None]}, {"labels": []}, "labels[0] is gone or changed, it was null"),
        (
            {"steps": [PIER, CARD]},
            {"steps": [CARD]},
            'steps[pier] is gone, it was {"id": "pier", "title": "The pier opens"}',
        ),
        ({"log": [{"by": "Nadia"}]}, {"log": [{"by": "Omar"}]}, 'log[0] is gone or changed, it was {"by": "Nadia"}'),
        (
            {"steps": [PIER, CARD]},
            {"steps": [CARD, PIER]},
            'steps stands in another order: it was ["pier", "card"] and is now ["card", "pier"]',
        ),
    ],
)
def test_ac3_a_record_gone_or_changed_is_named_with_what_it_was(was: Json, now: Json, said: str) -> None:
    assert faults(was, now) == [f"Acme: /api/plan {said}"]


def test_ac3_a_long_value_is_cut_in_the_fault() -> None:
    assert faults({"text": "a" * 200}, {}) == [f'Acme: /api/plan text is gone, it was "{"a" * 119}…']


def test_ac3_entries_that_share_an_id_are_known_by_all_of_themselves() -> None:
    twins: Json = [{"id": "a", "on": 1}, {"id": "a", "on": 2}]
    one: Json = [{"id": "a", "on": 1}]
    assert faults({"marks": twins}, {"marks": one}) == [
        'Acme: /api/plan marks[1] is gone or changed, it was {"id": "a", "on": 2}'
    ]


@pytest.mark.parametrize(
    ("now", "said"),
    [
        (answers({"error": "broken"}, 500), 'answered 200 and now answers 500: {"error": "broken"}'),
        ({}, "answered 200 and now answers null: null"),
    ],
)
def test_ac3_an_answer_refused_or_not_given_any_more_is_named(now: dict[str, Json], said: str) -> None:
    assert differences(answers({}), now, Comparison(set())) == [f"Acme: /api/plan {said}"]
