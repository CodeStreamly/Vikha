"""Money: the one-time import of the payments file, recording money received, procurements and referral fees, and
the NBU rate of a day.

Recording keeps the receipts and the log entry in one transaction, then puts the saved payment into the last
plan, so the next page load shows it without pulling Jira again.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from gantt.application.ports import Clock, CostsStore, NbuRates, PaymentsFile, PaymentsStore, RatesCache
from gantt.application.refresh import PlanService
from gantt.domain import costs
from gantt.domain.payments import REPORTING, Recording, RefusedError, imported, logged, record, shown
from gantt.domain.types import CostChange, GanttCost, GanttPayment, GanttReceipt, PaymentChange


class NotFoundError(LookupError):
    """No such payment, or one the plan does not show."""


@dataclass(frozen=True)
class Books:
    """What recording money needs: the payments in our database, the plan they are drawn on, and the clock."""

    payments: PaymentsStore
    plans: PlanService
    clock: Clock


class PaymentsService:
    def __init__(self, books: Books) -> None:
        self._store, self._plans, self._clock = books.payments, books.plans, books.clock

    def import_file(self, file: PaymentsFile) -> list[str]:
        """Add the PM's payments file's payments the database does not hold yet (by id; nothing held is changed);
        returns what was added and what could not be placed."""
        document = file.read()
        if document is None:
            msg = "no payments file to import"
            raise RefusedError(msg)
        plan = self._plans.last().plan
        got = imported(document.doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]})
        added = self._store.load(got, self._clock.now().strftime("%Y-%m-%dT%H:%M"))
        self._plans.reload_payments()
        return [f"added: {', '.join(added) or 'nothing new'}", *(g for g in got.gaps if g.split(":")[0] in added)]

    def save(self, payment_id: str, received: list[GanttReceipt], change: PaymentChange) -> GanttPayment:
        """Record money received on one payment; raises NotFoundError or RefusedError (its message goes to the form)."""
        stored = self._store.get(payment_id)
        plan = self._plans.last().plan
        due = stored["dueByContract"] if stored is not None else None
        if stored is None or due is None or stored["project"] not in {p["id"] for p in plan["projects"]}:
            raise NotFoundError(payment_id)
        now = self._clock.now()
        kept = record(stored, received, Recording(change, frozenset(p["id"] for p in plan["people"]), now.date()))
        saved = self._store.keep_receipts(payment_id, kept, logged(change, now.strftime("%Y-%m-%dT%H:%M")))
        self._plans.reload_payments()
        return shown(saved, due, {it["key"]: it for it in plan["items"]})


class CostsService:
    """Recording procurements and referral fees (GanttApp onCostSave)."""

    def __init__(self, store: CostsStore, books: Books) -> None:
        self._store, self._payments, self._plans, self._clock = store, books.payments, books.plans, books.clock

    def save(self, cost: GanttCost, change: CostChange) -> GanttCost:
        """Add, change or delete one procurement; raises NotFoundError or RefusedError (its message goes to the
        window). Returns it as kept, with its log (for a delete, the one removed, its log ending with the delete)."""
        plan = self._plans.last().plan
        now = self._clock.now()
        known = costs.Known(
            people=frozenset(p["id"] for p in plan["people"]),
            projects=frozenset(p["id"] for p in plan["projects"]),
            payments=frozenset(p["id"] for p in self._payments.all()),
            today=now.date(),
        )
        kept = costs.checked(cost, change, known)
        held = kept["id"]
        if held is not None and self._store.get(held) is None:
            raise NotFoundError(held)
        entry = logged(change, now.strftime("%Y-%m-%dT%H:%M"))
        if change["action"] == "cost.delete" and held is not None:
            saved: GanttCost = {**kept, "log": self._store.remove(held, entry)}
        else:
            saved = self._store.keep({**kept, "id": held or costs.next_id(self._store.ids())}, entry)
        self._plans.reload_payments()
        return saved


class RateService:
    """The NBU official rate of a day, crossed to US dollars (index.d.ts GanttAppProps.getRate)."""

    def __init__(self, nbu: NbuRates, cache: RatesCache, clock: Clock) -> None:
        self._nbu, self._cache, self._clock = nbu, cache, clock

    def usd_per(self, day: date, currency: str) -> float | None:
        """Dollars per one unit of the currency on that day; None when the NBU has no rate for it."""
        if day > self._clock.now().date():
            msg = "no rate for a day after today"
            raise RefusedError(msg)
        if currency == REPORTING:
            return 1.0
        unit, usd = self._uah(day, currency), self._uah(day, REPORTING)
        return None if unit is None or usd is None else round(unit / usd, 6)

    def _uah(self, day: date, currency: str) -> float | None:
        cached = self._cache.get(day, currency)
        if cached is not None:
            return cached
        fetched = self._nbu.uah(day, currency)
        if fetched is not None:
            self._cache.put(day, currency, fetched)
        return fetched
