"""What the chart needs from outside, as interfaces. Infrastructure implements them; tests give fakes."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol

from gantt.domain.payments import Imported
from gantt.domain.team import Team
from gantt.domain.types import (
    CostLogEntry,
    GanttCost,
    GanttReceipt,
    PaymentLogEntry,
    RawItem,
    RawPaymentsDoc,
    Settings,
    StoredFinance,
    StoredPayment,
)
from vikhacommon.timeoff import TimeOff


@dataclass(frozen=True)
class PaymentsDocument:
    """The PM's payments file as read and validated, and when it last changed."""

    doc: RawPaymentsDoc
    changed: datetime


class JiraItems(Protocol):
    def pull(self) -> None:
        """Fetch what changed in Jira since the last pull. Raises when Jira cannot be read."""

    def items(self) -> list[RawItem]:
        """Every item as last pulled."""

    def pulled_at(self) -> str:
        """When Jira was last pulled, «2026-12-03T19:40» in the team's time zone; '' before the first pull."""


class Priorities(Protocol):
    def read(self) -> dict[str, int]:
        """Project name -> priority, 10 first."""


class TimeOffCalendar(Protocol):
    def events(self) -> list[TimeOff]: ...


class TeamFile(Protocol):
    def read(self) -> Team: ...


class PaymentsFile(Protocol):
    def read(self) -> PaymentsDocument | None:
        """None when there is no file. Read once, to import it into the database."""


class PaymentsStore(Protocol):
    """Payments in our database: the master of amounts and money received."""

    def finance(self) -> StoredFinance | None:
        """Planning rates and when the payments were imported; None before the import."""

    def all(self) -> list[StoredPayment]: ...

    def get(self, payment_id: str) -> StoredPayment | None: ...

    def keep_receipts(self, payment_id: str, received: list[GanttReceipt], entry: PaymentLogEntry) -> StoredPayment:
        """Replace the payment's receipts and add the entry to its log, in one transaction."""

    def load(self, imported: Imported, since: str) -> list[str]:
        """Add the imported payments the database does not hold (by id) and, the first time, the planning rates;
        a payment already held is never changed. Returns the ids added."""


class CostsStore(Protocol):
    """Procurements and referral fees in our database, each with its log."""

    def all(self) -> list[GanttCost]: ...

    def get(self, cost_id: str) -> GanttCost | None: ...

    def ids(self) -> list[str]:
        """Every id ever given, deleted ones included (their log stays), so an id is never given twice."""

    def keep(self, cost: GanttCost, entry: CostLogEntry) -> GanttCost:
        """Insert or replace the procurement (its id set) and add the entry to its log, in one transaction."""

    def remove(self, cost_id: str, entry: CostLogEntry) -> list[CostLogEntry]:
        """Delete the procurement and add the entry to its log, in one transaction; returns the whole log."""


class NbuRates(Protocol):
    def uah(self, day: date, currency: str) -> float | None:
        """The NBU's official hryvnias per one unit on that day; None when the NBU has none. Raises when the NBU
        cannot be reached."""


class RatesCache(Protocol):
    """NBU rates once fetched: an official rate of a past day never changes."""

    def get(self, day: date, currency: str) -> float | None: ...

    def put(self, day: date, currency: str, uah: float) -> None: ...


class Clock(Protocol):
    def now(self) -> datetime:
        """Now, in the team's time zone."""


class SettingsStore(Protocol):
    def read(self) -> Settings | None:
        """The saved settings; None before anyone saved any."""

    def keep(self, document: bytes) -> Settings:
        """Validate the settings the page sent (JSON) and keep them for everyone. Raises ValueError on a bad
        document; nothing is kept then."""


class ErrorReporter(Protocol):
    """Where an error nobody expected goes: one report each, scrubbed of money, secrets and emails before it leaves.

    `context` names what was going on (`request_id`, `method`, `path`, `source`); an adapter never raises.
    """

    def report(self, error: BaseException, context: Mapping[str, str]) -> None: ...
