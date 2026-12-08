"""Building the plan: pull Jira if asked, read every other source, join them. One build at a time.

Payments, procurements and fees come from our database (application.money records them); a receipt or a
procurement saved puts them into the last plan again without pulling Jira. A source other than Jira that cannot be
read does not cost the plan: the plan is built without it and the reason is listed in `notes` (the server's log
shows them). Jira failing on a pull is an error:
the caller keeps the last plan and the page says the refresh failed.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, field

from gantt.application.ports import (
    Clock,
    CostsStore,
    JiraItems,
    PaymentsStore,
    Priorities,
    TeamFile,
    TimeOffCalendar,
)
from gantt.domain.payments import place
from gantt.domain.plan import Sources, build_plan
from gantt.domain.types import GanttPlan
from vikhacommon.timeoff import TimeOff


@dataclass(frozen=True)
class Built:
    plan: GanttPlan
    notes: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class PlanSources:
    """Where the plan comes from: Jira, the team, our database, the clock, and the sources it can do without."""

    jira: JiraItems
    team: TeamFile
    payments: PaymentsStore
    clock: Clock
    priorities: Priorities | None = None
    calendar: TimeOffCalendar | None = None
    costs: CostsStore | None = None
    jira_base: str = ""


class PlanService:
    def __init__(self, sources: PlanSources) -> None:
        s = sources
        self._jira, self._team, self._payments, self._clock, self._costs = s.jira, s.team, s.payments, s.clock, s.costs
        self._priorities, self._calendar, self._jira_base = s.priorities, s.calendar, s.jira_base
        self._known_priorities: dict[str, int] = {}
        self._lock = threading.Lock()
        self._last: Built | None = None

    def last(self) -> Built:
        """The plan as last built, with the database's payments as they are now (another process, the import, may
        have changed them); built from the cache the first time, without pulling."""
        with self._lock:
            self._last = self._build(pull=False) if self._last is None else self._repaid(self._last)
            return self._last

    def refresh(self) -> Built:
        """Pull Jira and build again."""
        with self._lock:
            self._last = self._build(pull=True)
            return self._last

    def reload_payments(self) -> None:
        """Put the database's payments and procurements into the last plan again (after an import, a receipt or a
        procurement saved)."""
        with self._lock:
            if self._last is not None:
                self._last = self._repaid(self._last)

    def _repaid(self, built: Built) -> Built:
        notes = [n for n in built.notes if not n.startswith("Payments: ")]
        return Built(plan=built.plan, notes=notes + self._attach(built.plan))

    def pulled_at(self) -> str:
        return self._jira.pulled_at()

    def _build(self, *, pull: bool) -> Built:
        notes: list[str] = []
        if pull:
            self._jira.pull()
            if self._priorities is not None:
                try:
                    self._known_priorities = self._priorities.read()
                except Exception as exc:  # noqa: BLE001 - the order of projects is not worth losing the plan
                    notes.append(f"Confluence priorities not read: {exc}")
        events: list[TimeOff] = []
        if self._calendar is not None:
            try:
                events = self._calendar.events()
            except Exception as exc:  # noqa: BLE001 - time off is not worth losing the plan
                notes.append(f"Time off calendar not read: {exc}")
        now = self._clock.now()
        plan = build_plan(
            Sources(
                items=self._jira.items(),
                team=self._team.read(),
                time_off=events,
                priorities=self._known_priorities,
                today=now.date(),
                as_of=self._jira.pulled_at(),
                jira_base=self._jira_base,
            )
        )
        return Built(plan=plan, notes=notes + self._attach(plan))

    def _attach(self, plan: GanttPlan) -> list[str]:
        """The database's payments, procurements and fees on the plan, in place; returns the notes («Payments: …»)."""
        plan.pop("costs", None)
        if self._costs is not None:
            plan["costs"] = self._costs.all()
        finance = self._payments.finance()
        plan.pop("payments", None)
        plan.pop("unplaced", None)
        plan.pop("finance", None)
        plan.pop("paymentsAsOf", None)
        if finance is None:
            return ["Payments: none imported yet; the chart shows no payments"]
        stored = self._payments.all()
        got = place(stored, finance, plan)
        plan["payments"], plan["finance"] = got.payments, got.finance
        if got.unplaced:
            plan["unplaced"] = got.unplaced
        plan["paymentsAsOf"] = max([finance["since"]] + [e["at"] for p in stored for e in p["log"]])
        return [f"Payments: {gap}" for gap in got.gaps]
