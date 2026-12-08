"""Building the plan (application.refresh): what a failing source costs, with a fake for every port."""

from dataclasses import replace
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from support import MemoryPayments, imported_doc, loaded_payments, raw_items

from gantt.application.refresh import PlanService, PlanSources
from gantt.domain.team import Member, Team
from gantt.domain.types import RawItem
from vikhacommon.timeoff import TimeOff

NOW = datetime(2026, 12, 3, 19, 40, tzinfo=ZoneInfo("Europe/Kyiv"))
TEAM = Team(timezone="Europe/Kyiv", members=(Member(id="dev-1", name="Dana"),))


class Jira:
    def __init__(self, items: list[RawItem], *, fail: bool = False) -> None:
        self._items, self.fail, self.pulls = items, fail, 0

    def pull(self) -> None:
        if self.fail:
            raise RuntimeError("Jira down")
        self.pulls += 1

    def items(self) -> list[RawItem]:
        return self._items

    def pulled_at(self) -> str:
        return "2026-12-03T19:40"


class TeamFile:
    def read(self) -> Team:
        return TEAM


class Clock:
    def now(self) -> datetime:
        return NOW


class Priorities:
    def __init__(self, value: dict[str, int] | None) -> None:
        self.value = value

    def read(self) -> dict[str, int]:
        if self.value is None:
            raise RuntimeError("down")
        return self.value


class Calendar:
    def events(self) -> list[TimeOff]:
        raise RuntimeError("down")


def plan_sources(jira: Jira, payments: MemoryPayments | None = None) -> PlanSources:
    """Jira, the team, the payments (none by default) and the clock; a test replaces what it varies."""
    return PlanSources(
        jira=jira, team=TeamFile(), payments=MemoryPayments() if payments is None else payments, clock=Clock()
    )


def test_last_builds_from_the_cache_without_pulling() -> None:
    jira = Jira(raw_items())
    built = PlanService(plan_sources(jira)).last()
    assert jira.pulls == 0 and built.plan["asOf"] == "2026-12-03T19:40"
    assert "Payments: none imported yet; the chart shows no payments" in built.notes


def test_refresh_pulls_and_reads_priorities() -> None:
    jira = Jira(raw_items())
    built = PlanService(replace(plan_sources(jira), priorities=Priorities({"Acme — Website": 9}))).refresh()
    assert jira.pulls == 1 and built.plan["projects"][0]["priority"] == 9


def test_jira_failing_is_an_error() -> None:
    service = PlanService(plan_sources(Jira(raw_items(), fail=True)))
    with pytest.raises(RuntimeError, match="Jira down"):
        service.refresh()


def test_other_sources_failing_cost_only_themselves() -> None:
    built = PlanService(
        replace(plan_sources(Jira(raw_items())), priorities=Priorities(None), calendar=Calendar())
    ).refresh()
    assert built.plan["items"] and any("priorities not read" in n for n in built.notes)
    assert any("calendar not read" in n for n in built.notes)


def test_payments_attached_as_of_the_import() -> None:
    built = PlanService(plan_sources(Jira(raw_items()), loaded_payments())).last()
    assert built.plan.get("paymentsAsOf") == "2026-12-01T10:00"
    assert built.plan.get("finance", {"reporting": ""})["reporting"] == "USD"
    assert "Payments: PL-3: no Jira project for «Unknown»; listed as not on the chart" in built.notes
    assert [u["id"] for u in built.plan.get("unplaced", [])] == ["PL-3"]


def test_a_saved_receipt_reaches_the_last_plan_without_a_pull() -> None:
    store = loaded_payments()
    jira = Jira(raw_items())
    service = PlanService(plan_sources(jira, store))
    service.last()
    store.keep_receipts(
        "PL-5",
        [],
        {"at": "2026-12-03T20:10", "by": "dev-1", "action": "receipt.delete", "summary": "Removed", "comment": "wrong"},
    )
    service.reload_payments()
    plan = service.last().plan
    assert jira.pulls == 0 and plan.get("paymentsAsOf") == "2026-12-03T20:10"
    assert {p["id"]: p for p in plan.get("payments", [])}["PL-5"]["received"] == []
    assert sum(n.startswith("Payments: ") for n in service.last().notes) == 2  # the notes are not doubled


def test_reloading_before_any_build_waits_for_the_first() -> None:
    service = PlanService(plan_sources(Jira(raw_items()), loaded_payments()))
    service.reload_payments()
    assert service.last().plan.get("paymentsAsOf") == "2026-12-01T10:00"


def test_payments_changed_elsewhere_show_on_the_next_read() -> None:
    store = MemoryPayments()
    service = PlanService(plan_sources(Jira(raw_items()), store))
    assert "payments" not in service.last().plan
    store.load(imported_doc(), "2026-12-03T23:40")  # the import, run as another process
    assert service.last().plan.get("paymentsAsOf") == "2026-12-03T23:40"
