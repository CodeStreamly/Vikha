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
- `POST /api/errors`: an error the page caught, `{"error": {"name", "message", "stack"}, "context": {...}}`, reported
  through the ErrorReporter; answers 202 `{"reported": "<request id>"}`.
- `GET /health`: ok, the product's version (`version`, from version.txt) and when Jira was last pulled.

Errors: what the caller can fix (a malformed body, a refused change, nothing there, a foreign host) is a 4xx with
`{"error": "<readable>"}`; Jira or the NBU failing is a 502 with a readable message, reported; anything else is
reported and answered 500 `{"error": ..., "code": "<request id>"}`. No body holds a stack trace; none is a 200 with
an error inside. A request's id is its safe `X-Request-Id`, else a new one; it is answered in that header and is in
every log line (JSON on stderr) and every report.

The plan holds the PM's money: it is served on this machine only and never written anywhere but the cache.
Every request must name one of the allowed hosts in its Host header (and, when it writes, in its Origin header if
it sends one), else it gets 403: a page on another site cannot reach the server through a DNS name it points at
127.0.0.1 (DNS rebinding) nor make the browser write here (cross-site requests).
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import ClassVar
from urllib.parse import parse_qs, urlsplit

from pydantic import ValidationError

from gantt.application.money import NotFoundError
from gantt.domain.payments import RefusedError
from gantt.interface.answering import JsonHandler
from gantt.interface.bodies import (
    MAX_BODY,
    MAX_REPORT,
    cost_save,
    first_line,
    invalid,
    page_report,
    payment_save,
)
from gantt.interface.log import log_line
from gantt.interface.services import Services
from gantt.interface.static import content_type, static_file

PAYMENT_PATH = re.compile(r"^/api/payments/([A-Za-z0-9._-]{1,64})$")
CURRENCY = re.compile(r"^[A-Z]{3,5}$")
UNEXPECTED = "Something went wrong on the server"


class PlanHandler(JsonHandler):
    """Answers the page; `services`, `static` and `hosts` are bound by server.make_handler."""

    services: ClassVar[Services]
    static: ClassVar[Path]
    hosts: ClassVar[frozenset[str]]

    def do_GET(self) -> None:  # noqa: N802 - http.server calls do_<METHOD>
        self._guarded(self._get)

    def do_POST(self) -> None:  # noqa: N802 - http.server calls do_<METHOD>
        self._guarded(self._post)

    def do_PUT(self) -> None:  # noqa: N802 - http.server calls do_<METHOD>
        self._guarded(self._put)

    def _guarded(self, route: Callable[[], None]) -> None:
        """Answer the request; whatever nobody expected is reported and answered 500 with the request id."""
        try:
            if not self._refused(writes=self.command != "GET"):
                route()
        except Exception as exc:  # noqa: BLE001 - the catch-all: reported and answered, the server keeps running
            self._failed(exc, 500, UNEXPECTED)

    def _failed(self, error: BaseException, status: int, message: str) -> None:
        """Report the error, log it and answer with a readable message and the request id as its code."""
        fields = self._fields()
        self.services.reporter.report(error, {key: str(value) for key, value in fields.items()})
        log_line("error", f"{type(error).__name__} answered {status}", fields)
        self._json(status, {"error": message, "code": self.request_id})

    def _refused(self, *, writes: bool) -> bool:
        """403 unless the Host header (and, for a write, the Origin header when sent) names an allowed host."""
        host = urlsplit("//" + (self.headers.get("Host") or "")).hostname or ""
        origin = self.headers.get("Origin")
        foreign = writes and origin is not None and (urlsplit(origin).hostname or "") not in self.hosts
        if host in self.hosts and not foreign:
            return False
        self._json(403, {"error": "This server answers only on this machine"})
        return True

    def _get(self) -> None:
        path = self.path.split("?")[0]
        if path == "/health":
            health = {"status": "ok", "version": self.services.version, "jiraAsOf": self.services.plan.pulled_at()}
            self._json(200, health)
        elif path == "/api/plan":
            built = self.services.plan.last()
            self._json(200, {"plan": built.plan, "notes": built.notes})
        elif path == "/api/settings":
            self._json(200, {"settings": self.services.settings.read()})
        elif path == "/api/rates":
            self._rate()
        else:
            self._static(path)

    def _post(self) -> None:
        path = self.path.split("?")[0]
        saving = PAYMENT_PATH.match(path)
        if path == "/api/refresh":
            self._refresh()
        elif saving:
            self._saved("payment", lambda body: self.services.money.save(saving.group(1), *payment_save(body)))
        elif path == "/api/costs":
            self._saved("cost", lambda body: self.services.costs.save(*cost_save(body)))
        elif path == "/api/errors":
            self._page_error()
        else:
            self.send_error(404)

    def _put(self) -> None:
        if self.path.split("?")[0] != "/api/settings":
            self.send_error(404)
            return
        body = self._body()
        if body is None:
            return
        try:
            value = self.services.settings.keep(body)
        except ValueError as exc:  # pydantic's ValidationError is a ValueError
            self._json(400, {"error": first_line(exc)})
            return
        self._json(200, {"settings": value})

    def _body(self, limit: int = MAX_BODY) -> bytes | None:
        """The request's JSON body; None after answering 400 when there is none or it is too large."""
        sent = self.headers.get("Content-Length") or "0"
        length = int(sent) if sent.isdigit() else 0
        if not self.headers.get("Content-Type", "").startswith("application/json") or not 0 < length <= limit:
            self._json(400, {"error": f"a JSON body of at most {limit // 1024} KB is expected"})
            return None
        return self.rfile.read(length)

    def _saved(self, name: str, save: Callable[[bytes], object]) -> None:
        """Answer a save: `{name: saved}`, or the error the page's form shows (400 malformed, 422 refused, 404)."""
        body = self._body()
        what = "receipt" if name == "payment" else "procurement"
        if body is None:
            return
        try:
            saved = save(body)
        except ValidationError as exc:
            self._json(400, {"error": invalid(what, exc)})
        except RefusedError as exc:
            self._json(422, {"error": str(exc)})
        except NotFoundError as exc:
            self._json(404, {"error": f"no {'payment' if name == 'payment' else 'procurement'} {exc} on the chart"})
        else:
            self._json(200, {name: saved})

    def _refresh(self) -> None:
        try:
            built = self.services.plan.refresh()
        except Exception as exc:  # noqa: BLE001 - a source failed: reported, the page keeps the plan it has
            self._failed(exc, 502, f"The refresh failed: {first_line(exc)}")
            return
        self._json(200, {"plan": built.plan, "notes": built.notes})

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
            self._failed(exc, 502, f"the NBU did not answer: {type(exc).__name__}")
        else:
            self._json(200, {"rate": rate})

    def _page_error(self) -> None:
        body = self._body(MAX_REPORT)
        if body is None:
            return
        try:
            error, context = page_report(body, self.request_id)
        except ValidationError as exc:
            self._json(400, {"error": invalid("report", exc)})
            return
        self.services.reporter.report(error, context)
        self._json(202, {"reported": self.request_id})

    def _static(self, path: str) -> None:
        target = static_file(self.static, path)
        if target is None:
            self.send_error(404)
            return
        self._send(200, target.read_bytes(), content_type(target))
