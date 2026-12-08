"""The plan GanttApp draws, from raw Jira items (gantt.plan)."""

import re
from dataclasses import replace
from datetime import date

from support import raw_items, sources

from gantt.domain.plan import Sources, build_plan
from gantt.domain.types import GanttItem, GanttPlan
from vekhacommon.timeoff import TimeOff


def plan_of(src: Sources) -> tuple[GanttPlan, dict[str, GanttItem]]:
    p = build_plan(src)
    return p, {it["key"]: it for it in p["items"]}


def test_top_level_shape() -> None:
    p, _ = plan_of(sources())
    assert p["today"] == "2026-12-03" and p["asOf"] == "2026-12-03T19:40"
    assert p["jiraBase"] == "https://example.atlassian.net/browse/"
    assert p["historyStart"] == "2026-11-09"
    assert set(p) == {"today", "asOf", "historyStart", "jiraBase", "people", "timeOff", "projects", "items", "worklogs"}


def test_items_take_project_and_epic_from_their_parents() -> None:
    _, by = plan_of(sources())
    assert by["CR-2"]["project"] == "acmewebsite" and by["CR-2"]["epic"] is None
    assert by["CR-3"]["epic"] == "CR-2"
    assert by["CR-4"]["project"] == "acmewebsite" and by["CR-4"]["epic"] == "CR-2"  # sub-task: from its parent


def test_item_without_project_is_left_out() -> None:
    _, by = plan_of(sources())
    assert "CR-6" not in by


def test_loe_invoice_and_types() -> None:
    _, by = plan_of(sources())
    assert by["CR-1"]["loe"] is True and by["CR-1"]["type"] == "epic"
    assert by["CR-5"]["invoice"] is True and by["CR-5"]["type"] == "task"
    assert by["CR-4"]["type"] == "subtask" and "loe" not in by["CR-2"]


def test_statuses_map_to_the_chart() -> None:
    _, by = plan_of(sources())
    assert (by["CR-4"]["status"], by["CR-4"]["cat"]) == ("In Review", "progress")  # In Testing
    assert (by["CR-5"]["status"], by["CR-5"]["cat"], by["CR-5"]["closed"]) == ("Done", "done", "2026-12-02")
    assert by["CR-2"]["closed"] is None


def test_hours_only_on_subtasks() -> None:
    _, by = plan_of(sources())
    assert (by["CR-4"]["estimate"], by["CR-4"]["spent"]) == (8.0, 1.5)
    assert by["CR-3"]["estimate"] is None and by["CR-3"]["spent"] is None


def test_blocks_keep_only_links_inside_the_plan() -> None:
    _, by = plan_of(sources())
    assert by["CR-3"]["blocks"] == ["CR-5"]


def test_blocked_since_and_note() -> None:
    _, by = plan_of(sources())
    assert by["CR-3"]["blockedSince"] == "2026-11-25"
    assert by["CR-3"]["blockedNote"] == "Waiting for the client's texts"


def test_date_history() -> None:
    _, by = plan_of(sources())
    assert by["CR-2"]["history"] == [
        {"field": "due", "from": "2026-12-11", "to": "2026-12-18", "by": "pm-1", "at": "2026-11-20"}
    ]


def test_people_from_the_bot_config_with_jira_names() -> None:
    p, _ = plan_of(sources())
    people = {x["id"]: x for x in p["people"]}
    assert people["dev-1"] == {"id": "dev-1", "name": "Dana Developer", "short": "DD", "norm": 30}


def test_time_off_from_calendar_aliases_and_config_away() -> None:
    p, _ = plan_of(sources())
    assert p["timeOff"] == [
        {"person": "dev-1", "from": "2026-12-07", "to": "2026-12-08", "note": "Vacation — Danka", "hours": None},
        {"person": "dev-1", "from": "2026-12-24", "to": "2026-12-26", "note": "Day off", "hours": None},
    ]


def _calendar_only(*events: TimeOff) -> list[dict[str, object]]:
    src = replace(sources(), time_off=list(events))
    return [dict(t) for t in plan_of(src)[0]["timeOff"] if t["note"] != "Day off"]


def test_an_event_whose_title_names_nobody_belongs_to_its_creator() -> None:
    ev = TimeOff("Appointment with doctor ", date(2026, 12, 2), date(2026, 12, 2), creator="dana@acme.example", hours=2)
    assert _calendar_only(ev) == [
        {"person": "dev-1", "from": "2026-12-02", "to": "2026-12-02", "note": "Appointment with doctor", "hours": 2},
    ]


def test_the_title_wins_over_the_creator() -> None:
    """Dana puts Pat's day off in the calendar: it is Pat's."""
    ev = TimeOff("Day off — Pat", date(2026, 12, 2), date(2026, 12, 2), creator="dana@acme.example")
    assert [t["person"] for t in _calendar_only(ev)] == ["pm-1"]


def test_an_event_of_nobody_on_the_chart_is_dropped() -> None:
    ev = TimeOff("Dentist", date(2026, 12, 2), date(2026, 12, 2), creator="stranger@acme.example", hours=1)
    assert _calendar_only(ev) == []


def test_part_of_a_day_takes_at_most_the_persons_day() -> None:
    """Dana works 30 h a week, so her day is 6 h: a 9-hour absence takes 6."""
    ev = TimeOff("Half day — Danka", date(2026, 12, 2), date(2026, 12, 2), hours=9)
    assert _calendar_only(ev)[0]["hours"] == 6


def test_projects_with_priority_and_team() -> None:
    p, _ = plan_of(sources())
    assert p["projects"] == [{"id": "acmewebsite", "name": "Acme — Website", "priority": 9, "team": ["dev-1", "pm-1"]}]


def test_same_input_same_plan() -> None:
    assert build_plan(sources()) == build_plan(sources())


def test_project_ids_read_back_from_the_address() -> None:
    """The design system parses `#/project/<id>` with [a-z0-9]+; an id it cannot read would show no project."""
    ids = [p["id"] for p in build_plan(sources())["projects"]]
    assert ids and all(re.fullmatch(r"[a-z0-9]+", i) for i in ids)


def test_who_changed_a_date_is_named_even_outside_the_team() -> None:
    raw = raw_items()
    raw[0]["changelog"] = {
        "histories": [
            {
                "created": "2026-11-20T10:00:00.000+0200",
                "author": {"accountId": "acc-outside", "displayName": "Outside Person"},
                "items": [],
            }
        ]
    }
    src = sources()
    people = {p["id"]: p for p in build_plan(replace(src, items=raw))["people"]}
    assert people["acc-outside"]["name"] == "Outside Person"


def test_a_jira_login_gives_way_to_the_config_name() -> None:
    raw = raw_items()
    for r in raw:
        if (r.get("fields", {}).get("assignee") or {}).get("accountId") == "dev-1":
            r["fields"]["assignee"] = {"accountId": "dev-1", "displayName": "dana.d"}
    people = {x["id"]: x for x in build_plan(replace(sources(), items=raw))["people"]}
    assert people["dev-1"]["name"] == "Dana"


def test_hours_logged_in_the_last_26_weeks_by_their_author() -> None:
    raw = raw_items()
    key = next(r["key"] for r in raw if r["key"] in {it["key"] for it in plan_of(sources())[0]["items"]})
    for r in raw:
        if r["key"] == key:
            r["worklogs"] = [
                {"author": {"accountId": "dev-1"}, "started": "2026-12-01T10:00:00.000+0200", "timeSpentSeconds": 5400},
                {"author": {"accountId": "pm-1"}, "started": "2026-11-30T23:30:00.000+0200", "timeSpentSeconds": 3600},
                {"author": {"accountId": "dev-1"}, "started": "2026-01-01T10:00:00.000+0200", "timeSpentSeconds": 3600},
                {"author": {"accountId": "dev-1"}, "started": "2026-12-02T10:00:00.000+0200", "timeSpentSeconds": 0},
                {"started": "2026-12-02T10:00:00.000+0200", "timeSpentSeconds": 600},
            ]
    p = build_plan(replace(sources(), items=raw))
    assert p["worklogs"] == [
        {"person": "pm-1", "date": "2026-11-30", "hours": 1.0, "key": key},
        {"person": "dev-1", "date": "2026-12-01", "hours": 1.5, "key": key},
    ]


def test_an_app_account_is_not_a_person() -> None:
    raws = raw_items()
    by_key = {r["key"]: r for r in raws}
    histories = by_key["CR-2"]["changelog"]["histories"]
    histories.append(
        {
            "created": "2026-11-21T12:00:00.000+0200",
            "author": {"accountId": "bot-1", "displayName": "Automation for Jira", "accountType": "app"},
            "items": [{"field": "status", "fieldId": "status", "from": "1", "to": "3"}],
        }
    )
    histories.append(
        {
            "created": "2026-11-22T12:00:00.000+0200",
            "author": {"accountId": "guest-1", "displayName": "Gina Guest", "accountType": "atlassian"},
            "items": [{"field": "status", "fieldId": "status", "from": "3", "to": "1"}],
        }
    )
    ids = {x["id"] for x in plan_of(replace(sources(), items=raws))[0]["people"]}
    assert "bot-1" not in ids and "guest-1" in ids
