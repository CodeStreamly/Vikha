"""The local server for the HTTP tests: the fixtures' plan behind it, a fake reporter, and a client."""

import http.client
import threading
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import TypedDict
from zoneinfo import ZoneInfo

from support import ITEMS, FakeNbu, MemoryCosts, MemoryRates, loaded_payments

from gantt.application.money import Books, CostsService, PaymentsService, RateService
from gantt.application.refresh import PlanService, PlanSources
from gantt.domain.types import GanttCost, GanttPayment, GanttPlan, Settings
from gantt.infrastructure import parse
from gantt.infrastructure.atlassian import JiraCache
from gantt.infrastructure.files import TomlTeamFile
from gantt.interface.server import serve
from gantt.interface.services import Services, Site
from gantt.main import NoCredentials

FIXTURES = Path(__file__).parent / "fixtures"


class FakeReporter:
    """application.ports.ErrorReporter that keeps every report, as (error, context)."""

    def __init__(self) -> None:
        self.reports: list[tuple[BaseException, dict[str, str]]] = []

    def report(self, error: BaseException, context: Mapping[str, str]) -> None:
        self.reports.append((error, dict(context)))


class PlanAnswer(TypedDict):
    plan: GanttPlan
    notes: list[str]


class ErrorAnswer(TypedDict):
    error: str


class SettingsAnswer(TypedDict):
    settings: Settings | None


class MemorySettings:
    """application.ports.SettingsStore in memory; the database one is tested in test_database."""

    def __init__(self) -> None:
        self.value: Settings | None = None

    def read(self) -> Settings | None:
        return self.value

    def keep(self, document: bytes) -> Settings:
        self.value = parse.settings_json(document)
        return self.value


class PaymentAnswer(TypedDict):
    payment: GanttPayment


class RateAnswer(TypedDict):
    rate: float | None


class Clock:
    def now(self) -> datetime:
        return datetime(2026, 12, 3, 20, 15, tzinfo=ZoneInfo("Europe/Kyiv"))


class CostAnswer(TypedDict):
    cost: GanttCost


class Health(TypedDict):
    status: str
    version: str
    jiraAsOf: str


def services(tmp_path: Path, reporter: FakeReporter) -> Services:
    """The use cases over the fixtures: Jira from a cache, no credentials, payments and costs in memory."""
    cache = JiraCache(tmp_path / "data" / "jira")
    for raw in ITEMS.validate_json((FIXTURES / "jira_items.json").read_bytes(), strict=True):
        cache.save(raw)
    cache.write_state({"asOf": "2026-12-03T19:40", "updated": {}})
    payments, costs = loaded_payments(), MemoryCosts()
    team = TomlTeamFile(FIXTURES / "config.toml")
    plan = PlanService(PlanSources(jira=NoCredentials(cache), team=team, payments=payments, clock=Clock(), costs=costs))
    return Services(
        plan=plan,
        settings=MemorySettings(),
        money=PaymentsService(Books(payments, plan, Clock())),
        rates=RateService(FakeNbu(), MemoryRates(), Clock()),
        costs=CostsService(costs, Books(payments, plan, Clock())),
        version="1.4.0+abc1234",
        reporter=reporter,
    )


@contextmanager
def running(served: Services, tmp_path: Path) -> Iterator[str]:
    """The server over these services and a page folder holding index.html, on a free port, for the block."""
    static = tmp_path / "static"
    static.mkdir(exist_ok=True)
    (static / "index.html").write_text("<p>page</p>")
    srv = serve(served, Site(static), 0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


@contextmanager
def server(tmp_path: Path) -> Iterator[str]:
    """The server over the fixtures, its reports kept by a reporter nobody reads."""
    with running(services(tmp_path, FakeReporter()), tmp_path) as url:
        yield url


@dataclass(frozen=True)
class Call:
    """A request: its method, its body (sent as JSON unless a Content-Type header says otherwise), its headers."""

    method: str = "GET"
    body: bytes | None = None
    headers: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Answer:
    status: int
    body: bytes
    headers: dict[str, str]


def ask(url: str, call: Call) -> Answer:
    """Send one request to the server and read the whole answer."""
    host_port, _, path = url.removeprefix("http://").partition("/")
    host, _, port = host_port.partition(":")
    conn = http.client.HTTPConnection(host, int(port), timeout=10)
    try:
        sent = ({"Content-Type": "application/json"} if call.body is not None else {}) | call.headers
        conn.request(call.method, "/" + path, body=call.body, headers=sent)
        r = conn.getresponse()
        return Answer(r.status, r.read(), dict(r.getheaders()))
    finally:
        conn.close()


def get(url: str, method: str = "GET", body: bytes | None = None) -> tuple[int, bytes]:
    """The status and body of one request."""
    answer = ask(url, Call(method, body))
    return answer.status, answer.body
