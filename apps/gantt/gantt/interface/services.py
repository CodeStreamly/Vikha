"""What the HTTP handler answers with, and where: the use cases, the reporter, the page's folder, the hosts."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from gantt.application.money import CostsService, PaymentsService, RateService
from gantt.application.ports import ErrorReporter, SettingsStore
from gantt.application.refresh import PlanService


@dataclass(frozen=True)
class Services:
    """The use cases and stores the handler calls, the product's version, and the reporter of what fails."""

    plan: PlanService
    settings: SettingsStore
    money: PaymentsService
    rates: RateService
    costs: CostsService
    version: str
    reporter: ErrorReporter


@dataclass(frozen=True)
class Site:
    """The page's folder, and the host names answered besides 127.0.0.1 and localhost."""

    static: Path
    hosts: frozenset[str] = frozenset()
