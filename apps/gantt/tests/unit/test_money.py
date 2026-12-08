"""Money use cases (application.money): the one-time import, recording money received, the NBU rate of a day."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest
from support import FIXTURES, FakeNbu, MemoryCosts, MemoryPayments, MemoryRates, a_fee, loaded_payments, raw_items, team

from gantt.application.money import Books, CostsService, NotFoundError, PaymentsService, RateService
from gantt.application.refresh import PlanService, PlanSources
from gantt.domain.payments import RefusedError
from gantt.domain.team import Team
from gantt.domain.types import CostChange, RawItem
from gantt.infrastructure.files import JsonPaymentsFile

TZ = ZoneInfo("Europe/Kyiv")


class Clock:
    def now(self) -> datetime:
        return datetime(2026, 12, 3, 20, 15, tzinfo=TZ)


class Jira:
    def pull(self) -> None: ...

    def items(self) -> list[RawItem]:
        return raw_items()

    def pulled_at(self) -> str:
        return "2026-12-03T19:40"


class TeamFile:
    def read(self) -> Team:
        return team()


def service(store: MemoryPayments) -> tuple[PaymentsService, PlanService]:
    plans = PlanService(PlanSources(jira=Jira(), team=TeamFile(), payments=store, clock=Clock()))
    return PaymentsService(Books(store, plans, Clock())), plans


def test_import_fills_the_store_and_the_plan() -> None:
    store = MemoryPayments()
    money, plans = service(store)
    gaps = money.import_file(JsonPaymentsFile(FIXTURES / "payments.json", TZ))
    assert len(store.all()) == 4 and gaps[0] == "added: PL-1, PL-2, PL-3, PL-5" and any("PL-3" in g for g in gaps)
    assert plans.last().plan.get("paymentsAsOf") == "2026-12-03T20:15"
    assert money.import_file(JsonPaymentsFile(FIXTURES / "payments.json", TZ)) == ["added: nothing new"]


def test_import_needs_the_file() -> None:
    money, _ = service(MemoryPayments())
    with pytest.raises(RefusedError, match="no payments file"):
        money.import_file(JsonPaymentsFile(FIXTURES / "nothing.json", TZ))


def test_save_logs_the_change_and_returns_the_payment_as_drawn() -> None:
    store = loaded_payments()
    money, _ = service(store)
    saved = money.save(
        "PL-5", [], {"action": "receipt.delete", "by": "dev-1", "comment": "duplicate", "summary": "Removed 100 $"}
    )
    assert saved["received"] == [] and saved["epic"] is None  # CR-999 is not in Jira
    assert saved.get("log") == [
        {
            "at": "2026-12-03T20:15",
            "by": "dev-1",
            "action": "receipt.delete",
            "summary": "Removed 100 $",
            "comment": "duplicate",
        }
    ]


def test_only_payments_on_the_chart_can_be_saved() -> None:
    money, _ = service(loaded_payments())
    for pid in ("PL-404", "PL-3"):
        with pytest.raises(NotFoundError):
            money.save(pid, [], {"action": "receipt.delete", "by": "dev-1", "comment": "c", "summary": "s"})


def test_a_rate_is_asked_of_the_nbu_once() -> None:
    nbu = FakeNbu()
    rates = RateService(nbu, MemoryRates(), Clock())
    assert rates.usd_per(date(2026, 12, 1), "EUR") == 1.15
    assert rates.usd_per(date(2026, 12, 1), "EUR") == 1.15
    assert nbu.asked == ["EUR", "USD"]


def test_dollars_unknown_currencies_and_the_future() -> None:
    rates = RateService(FakeNbu(), MemoryRates(), Clock())
    assert rates.usd_per(date(2026, 12, 1), "USD") == 1.0
    assert rates.usd_per(date(2026, 12, 1), "USDT") is None
    with pytest.raises(RefusedError, match="after today"):
        rates.usd_per(date(2026, 12, 4), "EUR")


def costs_service() -> tuple[CostsService, MemoryCosts, PlanService]:
    store, payments = MemoryCosts(), loaded_payments()
    plans = PlanService(PlanSources(jira=Jira(), team=TeamFile(), payments=payments, clock=Clock(), costs=store))
    return CostsService(store, Books(payments, plans, Clock())), store, plans


def cost_change(action: str) -> CostChange:
    return {
        "action": action,  # type: ignore[typeddict-item]
        "by": "dev-1",
        "comment": "from Payments 2026",
        "summary": action,
    }


def test_a_fee_is_added_with_an_id_and_its_log_and_shown_in_the_next_plan() -> None:
    money, _, plans = costs_service()
    saved = money.save(a_fee(), cost_change("cost.add"))
    assert saved["id"] == "CO-001" and saved["payments"] == ["PL-1"]
    assert saved["log"] == [
        {
            "at": "2026-12-03T20:15",
            "by": "dev-1",
            "action": "cost.add",
            "summary": "cost.add",
            "comment": "from Payments 2026",
        }
    ]
    assert [c["id"] for c in plans.last().plan.get("costs", [])] == ["CO-001"]
    assert money.save(a_fee(), cost_change("cost.add"))["id"] == "CO-002"


def test_an_edit_keeps_the_log_and_a_delete_removes_it_from_the_plan_but_not_its_id() -> None:
    money, store, plans = costs_service()
    money.save(a_fee(), cost_change("cost.add"))
    edited = money.save(a_fee(id="CO-001", amount=350.0), cost_change("cost.edit"))
    assert edited["amount"] == 350.0 and [e["action"] for e in edited["log"]] == ["cost.add", "cost.edit"]
    gone = money.save(a_fee(id="CO-001"), cost_change("cost.delete"))
    assert [e["action"] for e in gone["log"]] == ["cost.add", "cost.edit", "cost.delete"]
    assert plans.last().plan.get("costs") == [] and store.ids() == ["CO-001"]
    assert money.save(a_fee(), cost_change("cost.add"))["id"] == "CO-002"


def test_a_cost_not_held_cannot_be_changed_and_a_bad_one_says_why() -> None:
    money, _, _ = costs_service()
    with pytest.raises(NotFoundError):
        money.save(a_fee(id="CO-404"), cost_change("cost.edit"))
    with pytest.raises(RefusedError, match="PL-404"):
        money.save(a_fee(payments=["PL-404"]), cost_change("cost.add"))


def test_a_plan_without_a_costs_store_has_no_costs() -> None:
    _, plans = service(loaded_payments())
    assert "costs" not in plans.last().plan
