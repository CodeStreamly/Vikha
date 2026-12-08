"""The chart's local HTTP server on the PM's Mac (OrbStack: https://vikha.local).

- `GET /` and the page's files: the page (web/dist), the design system's bundle and the host script.
- `GET /api/plan`: the plan as last built (Jira from the cache, payments from the database).
- `POST /api/refresh`: pull what changed in Jira, read every other source again, build the plan.
- `GET /api/settings`, `PUT /api/settings`: the viewer's settings, one set for everyone, kept in the database.
- `POST /api/payments/<id>`: record money received, `{"payment": {"received": [...]}, "change": {...}}` (the design
  system's onPaymentSave); answers `{"payment": ...}` with its log, or `{"error": ...}` the form shows.
- `POST /api/costs`: add, change or delete a procurement or a referral fee, `{"cost": {...}, "change": {...}}` (the
  design system's onCostSave); answers `{"cost": ...}` with its id and log, or `{"error": ...}` the window shows.
- `GET /api/rates?date=2026-12-01&currency=EUR`: the NBU rate of that day in dollars per unit (getRate),
  `{"rate": 1.0749}` or `{"rate": null}` when the NBU has none.
- `GET /health`: ok, the product's version (`version`, from version.txt) and when Jira was last pulled.

The plan holds the PM's money: it is served on this machine only and never written anywhere but the cache.
Every request must name one of the allowed hosts in its Host header (and, when it writes, in its Origin header if
it sends one), else it gets 403: a page on another site cannot reach the server through a DNS name it points at
127.0.0.1 (DNS rebinding) nor make the browser write here (cross-site requests).
"""

from __future__ import annotations

import json
import re
import traceback
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import ClassVar, TypedDict
from urllib.parse import parse_qs, urlsplit

from pydantic import TypeAdapter, ValidationError

from gantt.application.money import CostsService, NotFoundError, PaymentsService, RateService
from gantt.application.ports import SettingsStore
from gantt.application.refresh import Built, PlanService
from gantt.domain.payments import RefusedError
from gantt.domain.types import CostChange, GanttCost, GanttReceipt, PaymentChange

MAX_BODY = 64 * 1024
PAYMENT_PATH = re.compile(r"^/api/payments/([A-Za-z0-9._-]{1,64})$")
CURRENCY = re.compile(r"^[A-Z]{3,5}$")


class _Received(TypedDict):
    received: list[GanttReceipt]


class _PaymentSave(TypedDict):
    payment: _Received
    change: PaymentChange


SAVE = TypeAdapter(_PaymentSave)


class _CostSave(TypedDict):
    cost: GanttCost
    change: CostChange


COST_SAVE = TypeAdapter(_CostSave)


@dataclass(frozen=True)
class Services:
    """What the handler answers with; bound by make_handler."""

    plan: PlanService
    settings: SettingsStore
    money: PaymentsService
    rates: RateService
    costs: CostsService
    version: str


STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".svg": "image/svg+xml",
    ".json": "application/json",
}


def static_file(root: Path, url_path: str) -> Path | None:
    """The file under `root` that `url_path` names, or None (missing, a folder, or outside root)."""
    base = root.resolve()
    target = (base / (url_path.lstrip("/") or "index.html")).resolve()
    if base not in target.parents or not target.is_file():
        return None
    return target


class PlanHandler(BaseHTTPRequestHandler):
    """Answers the page; `services` and `static` are bound by make_handler."""

    services: ClassVar[Services]
    static: ClassVar[Path]
    hosts: ClassVar[frozenset[str]]

    def _refused(self, *, writes: bool) -> bool:
        """403 unless the Host header (and, for a write, the Origin header when sent) names an allowed host."""
        host = urlsplit("//" + (self.headers.get("Host") or "")).hostname or ""
        origin = self.headers.get("Origin")
        foreign = writes and origin is not None and (urlsplit(origin).hostname or "") not in self.hosts
        if host in self.hosts and not foreign:
            return False
        self._json(403, {"error": "This server answers only on this machine"})
        return True

    def do_GET(self) -> None:
        if self._refused(writes=False):
            return
        path = self.path.split("?")[0]
        if path == "/health":
            self._json(
                200,
                {"status": "ok", "version": self.services.version, "jiraAsOf": self.services.plan.pulled_at()},
            )
        elif path == "/api/plan":
            self._built(refresh=False)
        elif path == "/api/settings":
            self._json(200, {"settings": self.services.settings.read()})
        elif path == "/api/rates":
            self._rate()
        else:
            self._static(path)

    def do_POST(self) -> None:
        if self._refused(writes=True):
            return
        path = self.path.split("?")[0]
        saving = PAYMENT_PATH.match(path)
        if path == "/api/refresh":
            self._built(refresh=True)
        elif saving:
            self._save_payment(saving.group(1))
        elif path == "/api/costs":
            self._save_cost()
        else:
            self.send_error(404)

    def do_PUT(self) -> None:
        if self._refused(writes=True):
            return
        if self.path.split("?")[0] != "/api/settings":
            self.send_error(404)
            return
        body = self._body()
        if body is None:
            return
        try:
            value = self.services.settings.keep(body)
        except ValueError as exc:  # pydantic's ValidationError is a ValueError
            self._json(400, {"error": str(exc).splitlines()[0]})
            return
        self._json(200, {"settings": value})

    def _body(self) -> bytes | None:
        """The request's JSON body; None after answering 400 when there is none or it is too large."""
        length = int(self.headers.get("Content-Length") or 0)
        if not self.headers.get("Content-Type", "").startswith("application/json") or not 0 < length <= MAX_BODY:
            self._json(400, {"error": "a JSON body of at most 64 KB is expected"})
            return None
        return self.rfile.read(length)

    def _save_payment(self, payment_id: str) -> None:
        def save(body: bytes) -> object:
            request = SAVE.validate_json(body, strict=True)
            return self.services.money.save(payment_id, request["payment"]["received"], request["change"])

        self._saved("payment", "receipt", save)

    def _save_cost(self) -> None:
        def save(body: bytes) -> object:
            request = COST_SAVE.validate_json(body, strict=True)
            return self.services.costs.save(request["cost"], request["change"])

        self._saved("cost", "procurement", save)

    def _saved(self, name: str, what: str, save: Callable[[bytes], object]) -> None:
        """Answer a save: `{name: saved}`, or the error the page's form shows (400 malformed, 422 refused, 404)."""
        body = self._body()
        if body is None:
            return
        try:
            saved = save(body)
        except ValidationError as exc:
            self._json(400, {"error": f"not a {what} the chart sends: " + " ".join(str(exc).splitlines()[1:3])})
        except RefusedError as exc:
            self._json(422, {"error": str(exc)})
        except NotFoundError as exc:
            self._json(404, {"error": f"no {'payment' if name == 'payment' else 'procurement'} {exc} on the chart"})
        else:
            self._json(200, {name: saved})

    def _rate(self) -> None:
        query = parse_qs(urlsplit(self.path).query)
        day, currency = (query.get("date") or [""])[0], (query.get("currency") or [""])[0]
        if not CURRENCY.match(currency) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            self._json(400, {"error": "date=YYYY-MM-DD and currency=EUR are expected"})
            return
        try:
            rate = self.services.rates.usd_per(date.fromisoformat(day), currency)
        except (RefusedError, ValueError) as exc:
            self._json(400, {"error": str(exc)})
        except OSError as exc:  # requests' errors are OSErrors: the NBU did not answer
            self._json(502, {"error": f"the NBU did not answer: {type(exc).__name__}"})
        else:
            self._json(200, {"rate": rate})

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002 - http.server's signature
        if not self.path.startswith("/health"):
            super().log_message(format, *args)

    def _built(self, *, refresh: bool) -> None:
        try:
            built: Built = self.services.plan.refresh() if refresh else self.services.plan.last()
        except Exception as exc:  # noqa: BLE001 - any failure is answered, the server keeps running
            traceback.print_exc()
            self._json(502, {"error": str(exc)})
            return
        self._json(200, {"plan": built.plan, "notes": built.notes})

    def _static(self, path: str) -> None:
        target = static_file(self.static, path)
        if target is None:
            self.send_error(404)
            return
        self._send(200, target.read_bytes(), STATIC_TYPES.get(target.suffix, "application/octet-stream"))

    def _json(self, status: int, obj: object) -> None:
        self._send(status, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def _send(self, status: int, body: bytes, ctype: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost"})


def make_handler(services: Services, static: Path, hosts: frozenset[str] = LOCAL_HOSTS) -> type[PlanHandler]:
    """A PlanHandler bound to these services, the page's folder and the hosts it answers on."""
    bound_services, bound_static, bound_hosts = services, static, LOCAL_HOSTS | hosts

    class BoundPlanHandler(PlanHandler):
        services = bound_services
        static = bound_static
        hosts = bound_hosts

    return BoundPlanHandler


def serve(services: Services, static: Path, port: int, hosts: frozenset[str] = LOCAL_HOSTS) -> ThreadingHTTPServer:
    return ThreadingHTTPServer(("0.0.0.0", port), make_handler(services, static, hosts))  # noqa: S104 - inside the container
