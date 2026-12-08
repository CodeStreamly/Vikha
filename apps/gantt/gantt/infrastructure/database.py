"""The Gantt's own database (the local Supabase's PostgreSQL, compose.yaml): what people enter in the chart.

The schema is the numbered SQL files in `migrations/`, applied in order at start under an advisory lock, each
exactly once (`schema_migrations`), as the app's own role. The data lives in the Supabase stack's volume, never in git.

A boundary module: psycopg returns rows typed with Any, so every value read here is validated before it leaves.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from psycopg import Connection
from psycopg.rows import class_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool
from pydantic import TypeAdapter

from gantt.domain.payments import REPORTING, Imported
from gantt.domain.types import (
    CostAction,
    CostBilling,
    CostKind,
    CostLogEntry,
    GanttCost,
    GanttReceipt,
    LogEntry,
    PaymentAction,
    PaymentLogEntry,
    PaymentTrigger,
    RateSource,
    Settings,
    StoredFinance,
    StoredPayment,
)
from gantt.infrastructure import parse

MIGRATIONS = Path(__file__).with_name("migrations")
LOCK = 727_001  # pg_advisory_xact_lock key: one migrator at a time


def pool(url: str, password: str | None = None) -> ConnectionPool[Connection[tuple[object, ...]]]:
    """A small pool for the threaded HTTP server; opened, and waits for the database to answer. The password, when
    given, is kept out of the URL (compose passes it as a file)."""
    kwargs = {"password": password} if password else {}
    opened: ConnectionPool[Connection[tuple[object, ...]]] = ConnectionPool(
        url, kwargs=kwargs, min_size=1, max_size=4, open=True
    )
    opened.wait(timeout=60)
    return opened


@dataclass(frozen=True)
class _Version:
    version: str


def migrate(conn: Connection[tuple[object, ...]], folder: Path = MIGRATIONS) -> list[str]:
    """Apply every migration not applied yet, in name order, in one transaction. Returns what was applied."""
    applied: list[str] = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK,))
        conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations ("
            "version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
        )
        with conn.cursor(row_factory=class_row(_Version)) as cur:
            done = {r.version for r in cur.execute("SELECT version FROM schema_migrations").fetchall()}
        for path in sorted(folder.glob("*.sql")):
            if path.stem in done:
                continue
            conn.execute(path.read_bytes())
            conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (path.stem,))
            applied.append(path.stem)
    return applied


@dataclass(frozen=True)
class _SettingsRow:
    value: object
    updated_at: datetime


class _OnPool:
    """An adapter that borrows connections from the shared pool."""

    def __init__(self, connections: ConnectionPool[Connection[tuple[object, ...]]]) -> None:
        self._pool = connections


class DbSettings(_OnPool):
    """application.ports.SettingsStore in the database."""

    def read(self) -> Settings | None:
        with self._pool.connection() as conn, conn.cursor(row_factory=class_row(_SettingsRow)) as cur:
            row = cur.execute("SELECT value, updated_at FROM settings WHERE id = 1").fetchone()
        return None if row is None else parse.settings(row.value)

    def keep(self, document: bytes) -> Settings:
        settings = parse.settings_json(document)
        with self._pool.connection() as conn:
            conn.execute(
                "INSERT INTO settings (id, value) VALUES (1, %s) "
                "ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                (Jsonb(settings),),
            )
        return settings


@dataclass(frozen=True)
class _Finance:
    reporting: str
    rates: object
    paid_share: Decimal
    since: datetime


@dataclass(frozen=True)
class _Payment:
    id: str
    project: str | None
    label: str
    title: str
    epic: str | None
    task: str | None
    amount: Decimal
    currency: str
    due_by_contract: date | None
    terms_days: int
    trigger: str


@dataclass(frozen=True)
class _Invoice:
    payment_id: str
    number: str
    day: date
    amount: Decimal


@dataclass(frozen=True)
class _Receipt:
    payment_id: str
    day: date
    amount: Decimal
    invoice: str | None
    rate: Decimal | None
    rate_source: str | None
    rate_asked: bool


@dataclass(frozen=True)
class _Log:
    """A row of payment_log or cost_log: `owner` is the payment's or the procurement's id."""

    owner: str
    at: datetime
    by_person: str
    action: str
    summary: str
    comment: str


STAMP = "%Y-%m-%dT%H:%M"
RATES = TypeAdapter(dict[str, float])
TRIGGERS: dict[str, PaymentTrigger] = {"before": "before", "after": "after"}
SOURCES: dict[str, RateSource] = {"nbu": "nbu", "manual": "manual"}
ACTIONS: dict[str, PaymentAction] = {
    "receipt.add": "receipt.add",
    "receipt.edit": "receipt.edit",
    "receipt.delete": "receipt.delete",
}


def _receipt(r: _Receipt) -> GanttReceipt:
    out: GanttReceipt = {"date": r.day.isoformat(), "amount": float(r.amount)}
    if r.invoice is not None:
        out["invoice"] = r.invoice
    if r.rate is not None:
        out["rate"] = float(r.rate)
    elif r.rate_asked:
        out["rate"] = None
    if r.rate_source is not None:
        out["rateSource"] = SOURCES[r.rate_source]
    return out


def _log[A: str](e: _Log, actions: dict[str, A]) -> LogEntry[A]:
    return {
        "at": e.at.strftime(STAMP),
        "by": e.by_person,
        "action": actions[e.action],
        "summary": e.summary,
        "comment": e.comment,
    }


@dataclass(frozen=True)
class _Query:
    """Queries over one connection, each with the same arguments (`id`: one row's, or None for every row)."""

    conn: Connection[tuple[object, ...]]
    args: dict[str, str | None]

    def __call__[R](self, row: type[R], sql: str) -> list[R]:
        """Every row the query returns, as `row` (a frozen dataclass of the columns)."""
        with self.conn.cursor(row_factory=class_row(row)) as cur:
            return cur.execute(sql, self.args).fetchall()


class _Rows[T](_OnPool):
    """A table read whole or by its id."""

    def _read(self, key: str | None) -> list[T]:
        with self._pool.connection() as conn:
            return self._rows(conn, {"id": key})

    def _rows(self, conn: Connection[tuple[object, ...]], args: dict[str, str | None]) -> list[T]:
        """The rows whose id is args["id"], or every row when it is None."""
        raise NotImplementedError

    def all(self) -> list[T]:
        return self._read(None)

    def get(self, key: str) -> T | None:
        found = self._read(key)
        return found[0] if found else None


class DbPayments(_Rows[StoredPayment]):
    """application.ports.PaymentsStore in the database."""

    def finance(self) -> StoredFinance | None:
        with self._pool.connection() as conn, conn.cursor(row_factory=class_row(_Finance)) as cur:
            row = cur.execute("SELECT reporting, rates, paid_share, since FROM finance WHERE id = 1").fetchone()
        if row is None:
            return None
        return {
            "reporting": row.reporting,
            "rates": RATES.validate_python(row.rates, strict=True),
            "paidShare": float(row.paid_share),
            "since": row.since.strftime(STAMP),
        }

    def _rows(self, conn: Connection[tuple[object, ...]], args: dict[str, str | None]) -> list[StoredPayment]:
        fetch = _Query(conn, args)
        payments = fetch(
            _Payment,
            "SELECT id, project, label, title, epic, task, amount, currency, due_by_contract, "
            "terms_days, trigger FROM payments WHERE %(id)s::text IS NULL OR id = %(id)s "
            "ORDER BY due_by_contract, id",
        )
        invoices = fetch(
            _Invoice,
            "SELECT payment_id, number, day, amount FROM invoices "
            "WHERE %(id)s::text IS NULL OR payment_id = %(id)s ORDER BY payment_id, position",
        )
        receipts = fetch(
            _Receipt,
            "SELECT payment_id, day, amount, invoice, rate, rate_source, rate_asked FROM receipts "
            "WHERE %(id)s::text IS NULL OR payment_id = %(id)s ORDER BY payment_id, position",
        )
        log = fetch(
            _Log,
            "SELECT payment_id AS owner, at, by_person, action, summary, comment "
            "FROM payment_log WHERE %(id)s::text IS NULL OR payment_id = %(id)s "
            "ORDER BY payment_id, at, id",
        )
        return [
            {
                "id": p.id,
                "project": p.project,
                "label": p.label,
                "title": p.title,
                "epic": p.epic,
                "task": p.task,
                "amount": float(p.amount),
                "currency": p.currency,
                "dueByContract": p.due_by_contract.isoformat() if p.due_by_contract else None,
                "termsDays": p.terms_days,
                "trigger": TRIGGERS[p.trigger],
                "invoices": [
                    {"number": i.number, "date": i.day.isoformat(), "amount": float(i.amount)}
                    for i in invoices
                    if i.payment_id == p.id
                ],
                "received": [_receipt(r) for r in receipts if r.payment_id == p.id],
                "log": [_log(e, ACTIONS) for e in log if e.owner == p.id],
            }
            for p in payments
        ]

    def keep_receipts(self, payment_id: str, received: list[GanttReceipt], entry: PaymentLogEntry) -> StoredPayment:
        with self._pool.connection() as conn, conn.transaction():
            with conn.cursor(row_factory=class_row(_Version)) as cur:
                if (
                    cur.execute("SELECT id AS version FROM payments WHERE id = %s FOR UPDATE", (payment_id,)).fetchone()
                    is None
                ):
                    msg = f"no payment {payment_id}"
                    raise LookupError(msg)
            conn.execute("DELETE FROM receipts WHERE payment_id = %s", (payment_id,))
            _insert_receipts(conn, payment_id, received)
            conn.execute(
                "INSERT INTO payment_log (payment_id, at, by_person, action, summary, comment) "
                "VALUES (%s, %s::timestamp, %s, %s, %s, %s)",
                (payment_id, entry["at"], entry["by"], entry["action"], entry["summary"], entry["comment"]),
            )
        return self._read(payment_id)[0]  # it exists: checked under the lock above, and nothing deletes payments

    def load(self, imported: Imported, since: str) -> list[str]:
        with self._pool.connection() as conn, conn.transaction():
            conn.execute("LOCK TABLE finance, payments IN EXCLUSIVE MODE")
            with conn.cursor(row_factory=class_row(_Version)) as cur:
                held = {r.version for r in cur.execute("SELECT id AS version FROM payments").fetchall()}
            conn.execute(
                "INSERT INTO finance (id, reporting, rates, paid_share, since) "
                "VALUES (1, %s, %s, %s, %s::timestamp) ON CONFLICT (id) DO NOTHING",
                (REPORTING, Jsonb(imported.rates), imported.paid_share, since),
            )
            added = [p for p in imported.payments if p["id"] not in held]
            for p in added:
                conn.execute(
                    "INSERT INTO payments (id, project, label, title, epic, task, amount, currency, due_by_contract,"
                    " terms_days, trigger) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (
                        p["id"],
                        p["project"],
                        p["label"],
                        p["title"],
                        p["epic"],
                        p["task"],
                        p["amount"],
                        p["currency"],
                        p["dueByContract"],
                        p["termsDays"],
                        p["trigger"],
                    ),
                )
                for n, inv in enumerate(p["invoices"]):
                    conn.execute(
                        "INSERT INTO invoices (payment_id, position, number, day, amount) VALUES (%s, %s, %s, %s, %s)",
                        (p["id"], n, inv["number"], date.fromisoformat(inv["date"]), inv["amount"]),
                    )
                _insert_receipts(conn, p["id"], p["received"])
        return [p["id"] for p in added]


def _insert_receipts(conn: Connection[tuple[object, ...]], payment_id: str, received: list[GanttReceipt]) -> None:
    for n, r in enumerate(received):
        conn.execute(
            "INSERT INTO receipts (payment_id, position, day, amount, invoice, rate, rate_source, rate_asked)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (
                payment_id,
                n,
                date.fromisoformat(r["date"]),
                r["amount"],
                r.get("invoice"),
                r.get("rate"),
                r.get("rateSource"),
                "rate" in r and r.get("rate") is None,
            ),
        )


@dataclass(frozen=True)
class _Cost:
    id: str
    kind: str
    title: str
    vendor: str
    project: str | None
    amount: Decimal
    currency: str
    billing: str
    from_day: date
    to_day: date | None
    seats: int | None
    owner: str | None
    note: str
    rate: Decimal | None
    rate_source: str | None


@dataclass(frozen=True)
class _CostPayment:
    cost_id: str
    payment_id: str


KINDS: dict[str, CostKind] = {"tool": "tool", "contractor": "contractor", "other": "other", "fee": "fee"}
BILLING: dict[str, CostBilling] = {"month": "month", "year": "year", "once": "once"}
COST_ACTIONS: dict[str, CostAction] = {"cost.add": "cost.add", "cost.edit": "cost.edit", "cost.delete": "cost.delete"}
COST_COLUMNS = (
    "id, kind, title, vendor, project, amount, currency, billing, from_day, to_day, seats, owner, note, "
    "rate, rate_source"
)


def _cost(c: _Cost, payments: list[str], log: list[CostLogEntry]) -> GanttCost:
    out: GanttCost = {
        "id": c.id,
        "kind": KINDS[c.kind],
        "title": c.title,
        "vendor": c.vendor,
        "project": c.project,
        "amount": float(c.amount),
        "currency": c.currency,
        "billing": BILLING[c.billing],
        "from": c.from_day.isoformat(),
        "to": c.to_day.isoformat() if c.to_day else None,
        "seats": c.seats,
        "owner": c.owner,
        "note": c.note,
        "log": log,
    }
    if c.kind == "fee":
        out["payments"] = payments
    if c.rate is not None:
        out["rate"] = float(c.rate)
    if c.rate_source is not None:
        out["rateSource"] = SOURCES[c.rate_source]
    return out


class DbCosts(_Rows[GanttCost]):
    """application.ports.CostsStore in the database."""

    def ids(self) -> list[str]:
        with self._pool.connection() as conn, conn.cursor(row_factory=class_row(_Version)) as cur:
            return [
                r.version
                for r in cur.execute(
                    "SELECT id AS version FROM costs UNION SELECT cost_id FROM cost_log ORDER BY 1"
                ).fetchall()
            ]

    def _logs(self, conn: Connection[tuple[object, ...]], cost_id: str | None) -> list[_Log]:
        return _Query(conn, {"id": cost_id})(
            _Log,
            "SELECT cost_id AS owner, at, by_person, action, summary, comment FROM cost_log "
            "WHERE %(id)s::text IS NULL OR cost_id = %(id)s ORDER BY cost_id, at, id",
        )

    def _rows(self, conn: Connection[tuple[object, ...]], args: dict[str, str | None]) -> list[GanttCost]:
        fetch = _Query(conn, args)
        costs = fetch(
            _Cost,
            f"SELECT {COST_COLUMNS} FROM costs "  # noqa: S608 - a constant column list
            "WHERE %(id)s::text IS NULL OR id = %(id)s ORDER BY from_day, id",
        )
        links = fetch(
            _CostPayment,
            "SELECT cost_id, payment_id FROM cost_payments "
            "WHERE %(id)s::text IS NULL OR cost_id = %(id)s ORDER BY cost_id, position",
        )
        log = self._logs(conn, args["id"])
        return [
            _cost(
                c,
                [x.payment_id for x in links if x.cost_id == c.id],
                [_log(e, COST_ACTIONS) for e in log if e.owner == c.id],
            )
            for c in costs
        ]

    def keep(self, cost: GanttCost, entry: CostLogEntry) -> GanttCost:
        cid = cost["id"] or ""
        with self._pool.connection() as conn, conn.transaction():
            conn.execute(
                f"INSERT INTO costs ({COST_COLUMNS}) "  # noqa: S608 - a constant column list
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (id) DO UPDATE SET "
                "kind = EXCLUDED.kind, title = EXCLUDED.title, vendor = EXCLUDED.vendor, project = EXCLUDED.project, "
                "amount = EXCLUDED.amount, currency = EXCLUDED.currency, billing = EXCLUDED.billing, "
                "from_day = EXCLUDED.from_day, to_day = EXCLUDED.to_day, seats = EXCLUDED.seats, "
                "owner = EXCLUDED.owner, note = EXCLUDED.note, rate = EXCLUDED.rate, "
                "rate_source = EXCLUDED.rate_source",
                (
                    cid,
                    cost["kind"],
                    cost["title"],
                    cost["vendor"],
                    cost["project"],
                    cost["amount"],
                    cost["currency"],
                    cost["billing"],
                    date.fromisoformat(cost["from"]),
                    date.fromisoformat(cost["to"]) if cost["to"] else None,
                    cost["seats"],
                    cost["owner"],
                    cost["note"],
                    cost.get("rate"),
                    cost.get("rateSource"),
                ),
            )
            conn.execute("DELETE FROM cost_payments WHERE cost_id = %s", (cid,))
            for n, pid in enumerate(cost.get("payments") or []):
                conn.execute(
                    "INSERT INTO cost_payments (cost_id, position, payment_id) VALUES (%s, %s, %s)", (cid, n, pid)
                )
            _insert_cost_log(conn, cid, entry)
        return self._read(cid)[0]  # written in the transaction above

    def remove(self, cost_id: str, entry: CostLogEntry) -> list[CostLogEntry]:
        with self._pool.connection() as conn:
            with conn.transaction():
                conn.execute("DELETE FROM costs WHERE id = %s", (cost_id,))
                _insert_cost_log(conn, cost_id, entry)
            return [_log(e, COST_ACTIONS) for e in self._logs(conn, cost_id)]


def _insert_cost_log(conn: Connection[tuple[object, ...]], cost_id: str, entry: CostLogEntry) -> None:
    conn.execute(
        "INSERT INTO cost_log (cost_id, at, by_person, action, summary, comment) "
        "VALUES (%s, %s::timestamp, %s, %s, %s, %s)",
        (cost_id, entry["at"], entry["by"], entry["action"], entry["summary"], entry["comment"]),
    )


@dataclass(frozen=True)
class _Rate:
    uah_per_unit: Decimal


class DbRates(_OnPool):
    """application.ports.RatesCache in the database."""

    def get(self, day: date, currency: str) -> float | None:
        with self._pool.connection() as conn, conn.cursor(row_factory=class_row(_Rate)) as cur:
            row = cur.execute(
                "SELECT uah_per_unit FROM nbu_rates WHERE day = %s AND currency = %s", (day, currency)
            ).fetchone()
        return None if row is None else float(row.uah_per_unit)

    def put(self, day: date, currency: str, uah: float) -> None:
        with self._pool.connection() as conn:
            conn.execute(
                "INSERT INTO nbu_rates (day, currency, uah_per_unit) VALUES (%s, %s, %s) "
                "ON CONFLICT (day, currency) DO NOTHING",
                (day, currency, uah),
            )
