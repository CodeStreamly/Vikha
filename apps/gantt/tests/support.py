"""Test data: invented Jira items, team and payments (tests/fixtures), validated exactly as the server validates
real ones. Plain functions, called by the tests (no pytest fixtures, so everything stays typed). No real client
data, no money. `a_fee` casts its result: a test varies one key at a time, sometimes to a value the type forbids,
to see the domain refuse it (.claude/rules/types.md, a deliberately invalid input)."""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import cast

from pydantic import TypeAdapter

from gantt.domain.payments import Imported, imported
from gantt.domain.plan import Sources, build_plan
from gantt.domain.team import Team
from gantt.domain.types import (
    CostLogEntry,
    GanttCost,
    GanttReceipt,
    PaymentLogEntry,
    RawItem,
    RawPaymentsDoc,
    StoredFinance,
    StoredPayment,
)
from gantt.infrastructure import parse
from gantt.infrastructure.files import TomlTeamFile
from vikhacommon.timeoff import TimeOff

FIXTURES = Path(__file__).parent / "fixtures"
ITEMS = TypeAdapter(list[RawItem])


def raw_items() -> list[RawItem]:
    return ITEMS.validate_json((FIXTURES / "jira_items.json").read_bytes(), strict=True)


def team() -> Team:
    return TomlTeamFile(FIXTURES / "config.toml").read()


def sources() -> Sources:
    return Sources(
        items=raw_items(),
        team=team(),
        time_off=[
            TimeOff("Vacation — Danka", date(2026, 12, 7), date(2026, 12, 8)),
            TimeOff("Vacation — Someone", date(2026, 12, 9), date(2026, 12, 9)),
        ],
        priorities={"Acme — Website": 9},
        today=date(2026, 12, 3),
        as_of="2026-12-03T19:40",
        jira_base="https://example.atlassian.net/browse/",
    )


def payments_doc() -> RawPaymentsDoc:
    return parse.PAYMENTS.validate_json((FIXTURES / "payments.json").read_bytes(), strict=True)


class _Memory[T]:
    """A store's rows in memory, by id."""

    def __init__(self) -> None:
        self.stored: dict[str, T] = {}

    def all(self) -> list[T]:
        return list(self.stored.values())

    def get(self, key: str) -> T | None:
        return self.stored.get(key)


class MemoryPayments(_Memory[StoredPayment]):
    """application.ports.PaymentsStore in memory (the database one is tested in integration/test_database)."""

    def __init__(self) -> None:
        super().__init__()
        self.fin: StoredFinance | None = None

    def finance(self) -> StoredFinance | None:
        return self.fin

    def keep_receipts(self, payment_id: str, received: list[GanttReceipt], entry: PaymentLogEntry) -> StoredPayment:
        p = self.stored[payment_id]
        self.stored[payment_id] = {**p, "received": received, "log": [*p["log"], entry]}
        return self.stored[payment_id]

    def load(self, imported: Imported, since: str) -> list[str]:
        if self.fin is None:
            self.fin = {"reporting": "USD", "rates": imported.rates, "paidShare": imported.paid_share, "since": since}
        added = [p for p in imported.payments if p["id"] not in self.stored]
        self.stored.update({p["id"]: p for p in added})
        return [p["id"] for p in added]


def imported_doc() -> Imported:
    plan = build_plan(sources())
    return imported(payments_doc(), plan["items"], {p["id"]: p["name"] for p in plan["projects"]})


def loaded_payments() -> MemoryPayments:
    store = MemoryPayments()
    store.load(imported_doc(), "2026-12-01T10:00")
    return store


class FakeNbu:
    """The NBU: hryvnias per unit (USD 42.0, EUR 48.3) on any day; nothing for other currencies; down in 2025."""

    def __init__(self) -> None:
        self.asked: list[str] = []

    def uah(self, day: date, currency: str) -> float | None:
        self.asked.append(currency)
        if day.year == 2025:
            msg = "NBU down"
            raise ConnectionError(msg)
        return {"USD": 42.0, "EUR": 48.3}.get(currency)


class MemoryRates:
    """application.ports.RatesCache in memory."""

    def __init__(self) -> None:
        self.kept: dict[tuple[date, str], float] = {}

    def get(self, day: date, currency: str) -> float | None:
        return self.kept.get((day, currency))

    def put(self, day: date, currency: str, uah: float) -> None:
        self.kept[day, currency] = uah


class MemoryCosts(_Memory[GanttCost]):
    """application.ports.CostsStore in memory (the database one is tested in integration/test_database)."""

    def __init__(self) -> None:
        super().__init__()
        self.logs: dict[str, list[CostLogEntry]] = {}

    def ids(self) -> list[str]:
        return list(self.logs)

    def keep(self, cost: GanttCost, entry: CostLogEntry) -> GanttCost:
        cid = cost["id"] or ""
        self.logs[cid] = [*self.logs.get(cid, []), entry]
        self.stored[cid] = {**cost, "log": self.logs[cid]}
        return self.stored[cid]

    def remove(self, cost_id: str, entry: CostLogEntry) -> list[CostLogEntry]:
        del self.stored[cost_id]
        self.logs[cost_id] = [*self.logs[cost_id], entry]
        return self.logs[cost_id]


def a_fee(**over: object) -> GanttCost:
    """A referral fee of 300 USD paid on 1 Feb 2026 for PL-1, new (no id); `over` changes keys."""
    cost: GanttCost = {
        "id": None,
        "kind": "fee",
        "title": "Referral fee",
        "vendor": "",
        "project": None,
        "payments": ["PL-1"],
        "amount": 300.0,
        "currency": "USD",
        "billing": "once",
        "from": "2026-02-01",
        "to": None,
        "seats": None,
        "owner": None,
        "note": "",
        "log": [],
    }
    varied: dict[str, object] = {**cost, **over}
    return cast("GanttCost", varied)


def refuse() -> None:
    """Raise the error the telemetry tests report: money and an email in its message."""
    msg = "refused 1200 USD for dana@acme.example"
    raise ValueError(msg)


def raised() -> ValueError:
    """That error, raised and caught, so it carries a traceback."""
    try:
        refuse()
    except ValueError as exc:
        return exc
    raise AssertionError
