"""The local server: the plan from the cache and the payments, refresh errors, settings, money received, NBU rates,
the page's files only."""

import http.client
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import TypedDict
from zoneinfo import ZoneInfo

from pydantic import TypeAdapter
from support import ITEMS, FakeNbu, MemoryCosts, MemoryRates, loaded_payments

from gantt.application.money import CostsService, PaymentsService, RateService
from gantt.application.refresh import PlanService
from gantt.domain.types import GanttCost, GanttPayment, GanttPlan, Settings
from gantt.infrastructure import parse
from gantt.infrastructure.atlassian import JiraCache
from gantt.infrastructure.files import TomlTeamFile
from gantt.interface.http import Services, serve, static_file
from gantt.main import NoCredentials

FIXTURES = Path(__file__).parents[1] / "fixtures"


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


@contextmanager
def server(tmp_path: Path) -> Iterator[str]:
    cache = JiraCache(tmp_path / "data" / "jira")
    for raw in ITEMS.validate_json((FIXTURES / "jira_items.json").read_bytes(), strict=True):
        cache.save(raw)
    cache.write_state({"asOf": "2026-12-03T19:40", "updated": {}})
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<p>page</p>")
    payments, costs = loaded_payments(), MemoryCosts()
    plan = PlanService(
        jira=NoCredentials(cache),
        team=TomlTeamFile(FIXTURES / "config.toml"),
        payments=payments,
        clock=Clock(),
        costs=costs,
    )
    srv = serve(
        Services(
            plan=plan,
            settings=MemorySettings(),
            money=PaymentsService(payments, plan, Clock()),
            rates=RateService(FakeNbu(), MemoryRates(), Clock()),
            costs=CostsService(costs, payments, plan, Clock()),
            version="1.4.0+abc1234",
        ),
        static,
        0,
    )
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def get(
    url: str,
    method: str = "GET",
    body: bytes | None = None,
    ctype: str = "application/json",
    headers: dict[str, str] | None = None,
) -> tuple[int, bytes]:
    host_port, _, path = url.removeprefix("http://").partition("/")
    host, _, port = host_port.partition(":")
    conn = http.client.HTTPConnection(host, int(port), timeout=10)
    try:
        sent = ({"Content-Type": ctype} if body is not None else {}) | (headers or {})
        conn.request(method, "/" + path, body=body, headers=sent)
        r = conn.getresponse()
        return r.status, r.read()
    finally:
        conn.close()


def test_plan_from_cache_with_payments(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        status, body = get(url + "/api/plan")
    plan = TypeAdapter(PlanAnswer).validate_json(body)["plan"]
    assert status == 200 and plan["asOf"] == "2026-12-03T19:40"
    assert {p["id"] for p in plan.get("payments", [])} == {"PL-1", "PL-2", "PL-5"}
    assert plan.get("finance", {"reporting": ""})["reporting"] == "USD"


def test_refresh_without_credentials_says_why(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        status, body = get(url + "/api/refresh", "POST")
    assert status == 502 and "ATLASSIAN_EMAIL" in TypeAdapter(ErrorAnswer).validate_json(body)["error"]


def test_page_and_health(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        assert get(url + "/")[0] == 200
        status, body = get(url + "/health")
    health = TypeAdapter(Health).validate_json(body)
    assert status == 200 and health["jiraAsOf"] == "2026-12-03T19:40"
    assert health["version"] == "1.4.0+abc1234"


def test_static_files_stay_inside_their_folder(tmp_path: Path) -> None:
    (tmp_path / "site").mkdir()
    (tmp_path / "site" / "a.js").write_text("x")
    (tmp_path / "secret.txt").write_text("no")
    assert static_file(tmp_path / "site", "/a.js") == (tmp_path / "site" / "a.js").resolve()
    assert static_file(tmp_path / "site", "/../secret.txt") is None
    assert static_file(tmp_path / "site", "/") is None


def test_settings_are_kept_for_every_browser(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        assert TypeAdapter(SettingsAnswer).validate_json(get(url + "/api/settings")[1])["settings"] is None
        sent = b'{"lang": "en", "theme": "dark", "blockedLimit": 5, "horizonWeeks": 6, "emptyMonths": "hide"}'
        status, _ = get(url + "/api/settings", "PUT", sent)
        kept = TypeAdapter(SettingsAnswer).validate_json(get(url + "/api/settings")[1])["settings"]
    assert status == 200 and kept == {
        "lang": "en",
        "theme": "dark",
        "blockedLimit": 5,
        "horizonWeeks": 6,
        "emptyMonths": "hide",
    }


def test_settings_refuse_what_is_not_a_flat_document(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        nested = get(url + "/api/settings", "PUT", b'[{"lang": "en"}]')[0]
        not_json = get(url + "/api/settings", "PUT", b"lang=en")[0]
        wrong_type = get(url + "/api/settings", "PUT", b'{"lang": "en"}', "text/plain")[0]
        huge = get(url + "/api/settings", "PUT", b'{"a": "' + b"x" * 17000 + b'"}')[0]
        elsewhere = get(url + "/api/plan", "PUT", b"{}")[0]
        kept = TypeAdapter(SettingsAnswer).validate_json(get(url + "/api/settings")[1])["settings"]
    assert (nested, not_json, wrong_type, huge, elsewhere, kept) == (400, 400, 400, 400, 404, None)


RECEIPT = (
    b'{"payment": {"received": [{"date": "2026-12-02", "amount": 1000, "rate": 1.15, "rateSource": "manual"},'
    b' {"date": "2026-12-03", "amount": 150, "rate": 1.15, "rateSource": "nbu"}]},'
    b' "change": {"action": "receipt.add", "by": "dev-1", "comment": "bank", "summary": "Received 150 EUR"}}'
)


def test_money_received_is_kept_logged_and_in_the_next_plan(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        status, body = get(url + "/api/payments/PL-1", "POST", RECEIPT)
        plan = TypeAdapter(PlanAnswer).validate_json(get(url + "/api/plan")[1])["plan"]
    saved = TypeAdapter(PaymentAnswer).validate_json(body)["payment"]
    assert status == 200 and [r["amount"] for r in saved["received"]] == [1000, 150]
    assert saved.get("log") == [
        {
            "at": "2026-12-03T20:15",
            "by": "dev-1",
            "action": "receipt.add",
            "summary": "Received 150 EUR",
            "comment": "bank",
        }
    ]
    assert plan.get("paymentsAsOf") == "2026-12-03T20:15"
    assert len({p["id"]: p for p in plan.get("payments", [])}["PL-1"]["received"]) == 2


def test_a_receipt_that_cannot_be_kept_says_why(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        refused = get(url + "/api/payments/PL-1", "POST", RECEIPT.replace(b'"by": "dev-1"', b'"by": "nobody"'))
        malformed = get(url + "/api/payments/PL-1", "POST", b'{"payment": {"received": "x"}, "change": {}}')
        unknown = get(url + "/api/payments/PL-404", "POST", RECEIPT)
        hidden = get(url + "/api/payments/PL-3", "POST", RECEIPT)  # no project on the chart
        bad_id = get(url + "/api/payments/..%2F", "POST", RECEIPT)[0]
    assert refused[0] == 422 and "not a person" in TypeAdapter(ErrorAnswer).validate_json(refused[1])["error"]
    assert malformed[0] == 400 and "not a receipt" in TypeAdapter(ErrorAnswer).validate_json(malformed[1])["error"]
    assert (unknown[0], hidden[0], bad_id) == (404, 404, 404)


def test_nbu_rate_crossed_to_dollars_and_kept(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        eur = get(url + "/api/rates?date=2026-12-01&currency=EUR")
        again = get(url + "/api/rates?date=2026-12-01&currency=EUR")
        usd = get(url + "/api/rates?date=2026-12-01&currency=USD")
        usdt = get(url + "/api/rates?date=2026-12-01&currency=USDT")
    rate = TypeAdapter(RateAnswer)
    assert (eur[0], rate.validate_json(eur[1])["rate"]) == (200, 1.15)  # 48.3 / 42.0
    assert rate.validate_json(again[1])["rate"] == 1.15
    assert rate.validate_json(usd[1])["rate"] == 1.0 and rate.validate_json(usdt[1])["rate"] is None


def test_nbu_rate_errors(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        future = get(url + "/api/rates?date=2026-12-31&currency=EUR")[0]
        malformed = get(url + "/api/rates?date=1-12&currency=eur")[0]
        impossible = get(url + "/api/rates?date=2026-02-30&currency=EUR")[0]
        down = get(url + "/api/rates?date=2025-12-01&currency=EUR")
    assert (future, malformed, impossible) == (400, 400, 400)
    assert down[0] == 502 and "NBU did not answer" in TypeAdapter(ErrorAnswer).validate_json(down[1])["error"]


FEE = (
    b'{"cost": {"id": null, "kind": "fee", "title": "Referral fee", "vendor": "", "project": null,'
    b' "payments": ["PL-1"], "amount": 300, "currency": "USD", "billing": "once", "from": "2026-02-01",'
    b' "to": null, "seats": null, "owner": null, "note": "", "log": []},'
    b' "change": {"action": "cost.add", "by": "dev-1", "comment": "Payments 2026", "summary": "Added 300 USD"}}'
)


def test_a_fee_is_kept_with_its_id_and_in_the_next_plan(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        status, body = get(url + "/api/costs", "POST", FEE)
        plan = TypeAdapter(PlanAnswer).validate_json(get(url + "/api/plan")[1])["plan"]
    saved = TypeAdapter(CostAnswer).validate_json(body)["cost"]
    assert status == 200 and saved["id"] == "CO-001" and saved.get("payments") == ["PL-1"]
    assert [c["id"] for c in plan.get("costs", [])] == ["CO-001"]


def test_a_cost_that_cannot_be_kept_says_why(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        refused = get(url + "/api/costs", "POST", FEE.replace(b'"PL-1"', b'"PL-404"'))
        malformed = get(url + "/api/costs", "POST", b'{"cost": {"kind": "x"}, "change": {}}')
        unknown = get(
            url + "/api/costs",
            "POST",
            FEE.replace(b'"id": null', b'"id": "CO-404"').replace(b'"cost.add"', b'"cost.edit"'),
        )
    assert refused[0] == 422 and "PL-404" in TypeAdapter(ErrorAnswer).validate_json(refused[1])["error"]
    assert malformed[0] == 400 and "not a procurement" in TypeAdapter(ErrorAnswer).validate_json(malformed[1])["error"]
    assert unknown[0] == 404


def test_a_foreign_host_is_refused(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        assert get(url + "/api/plan", headers={"Host": "attacker.example:63200"})[0] == 403
        assert get(url + "/health", headers={"Host": "localhost:63200"})[0] == 200


def test_a_write_from_another_site_is_refused(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        status, _ = get(url + "/api/settings", "PUT", b"{}", headers={"Origin": "https://attacker.example"})
        assert status == 403
        status, _ = get(url + "/api/refresh", "POST", b"", headers={"Origin": "http://127.0.0.1:63200"})
        assert status != 403
