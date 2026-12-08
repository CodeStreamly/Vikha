"""The Gantt's database on a real PostgreSQL: migrations and the settings store.

Needs TEST_DATABASE_URL (scripts/quality.sh gives the local Supabase's Postgres when it is not set; any server you
may create databases on). Each test gets a database of its own, dropped afterwards.
"""

import os
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from support import imported_doc

from gantt.domain.payments import Imported
from gantt.domain.types import CostLogEntry, GanttCost, StoredPayment
from gantt.infrastructure.database import DbCosts, DbPayments, DbRates, DbSettings, migrate, pool
from gantt.main import import_payments, start

ADMIN = os.environ.get("TEST_DATABASE_URL", "")
if not ADMIN and os.environ.get("CI"):
    msg = "The quality run must run the database tests: set TEST_DATABASE_URL, or `supabase start --workdir apps/gantt`"
    raise RuntimeError(msg)
pytestmark = pytest.mark.skipif(not ADMIN, reason="TEST_DATABASE_URL is not set: no PostgreSQL to test against")


@contextmanager
def database() -> Iterator[str]:
    name = f"gantt_test_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(ADMIN, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    params = conninfo_to_dict(ADMIN)
    params["dbname"] = name
    try:
        yield make_conninfo("", **params)
    finally:
        with psycopg.connect(ADMIN, autocommit=True) as admin:
            admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))


def test_migrations_apply_once_in_order(tmp_path: Path) -> None:
    (tmp_path / "0002_b.sql").write_text("CREATE TABLE b (x int);")
    (tmp_path / "0001_a.sql").write_text("CREATE TABLE a (x int); CREATE TABLE a2 (x int);")
    with database() as url, psycopg.connect(url) as conn:
        first = migrate(conn, tmp_path)
        (tmp_path / "0003_c.sql").write_text("CREATE TABLE c (x int);")
        second = migrate(conn, tmp_path)
        third = migrate(conn, tmp_path)
    assert (first, second, third) == (["0001_a", "0002_b"], ["0003_c"], [])


def test_a_failing_migration_leaves_nothing_behind(tmp_path: Path) -> None:
    (tmp_path / "0001_a.sql").write_text("CREATE TABLE a (x int);")
    (tmp_path / "0002_bad.sql").write_text("CREATE TABLE b (x nosuchtype);")
    with database() as url, psycopg.connect(url) as conn:
        with pytest.raises(psycopg.ProgrammingError, match="nosuchtype"):
            migrate(conn, tmp_path)
        conn.rollback()
        (tmp_path / "0002_bad.sql").write_text("CREATE TABLE b (x int);")
        assert migrate(conn, tmp_path) == ["0001_a", "0002_bad"]


@contextmanager
def settings_store(url: str) -> Iterator[DbSettings]:
    """The settings store over a pool of its own, closed afterwards (a new pool is a new set of connections)."""
    connections = pool(url)
    try:
        yield DbSettings(connections)
    finally:
        connections.close()


@contextmanager
def migrated() -> Iterator[str]:
    with database() as url:
        with psycopg.connect(url) as conn:
            migrate(conn)
        yield url


def test_settings_survive_a_new_connection() -> None:
    with migrated() as url:
        with settings_store(url) as store:
            assert store.read() is None
            store.keep(b'{"lang": "en", "blockedLimit": 3}')
            store.keep(
                b'{"blockedLimit": 5, "hiddenProjects": ["a", "b-2"], "priorities": {"a": 90},'
                b' "people": {"dev-1": {"hours": 120, "rate": 25.5}}}'
            )
        with settings_store(url) as store:
            kept = store.read()
    assert kept == {
        "blockedLimit": 5,
        "hiddenProjects": ["a", "b-2"],
        "priorities": {"a": 90},
        "people": {"dev-1": {"hours": 120, "rate": 25.5}},
    }


def test_a_bad_document_keeps_nothing() -> None:
    with migrated() as url, settings_store(url) as store:
        with pytest.raises(ValueError, match="should be an object"):
            store.keep(b'["not", "a", "document"]')
        kept = store.read()
    assert kept is None


def test_the_schema_refuses_a_second_settings_row() -> None:
    with (
        migrated() as url,
        psycopg.connect(url) as conn,
        pytest.raises(psycopg.IntegrityError, match="settings_id_check"),
    ):
        conn.execute("INSERT INTO settings (id, value) VALUES (2, '{}')")


def test_start_migrates_and_serves_settings(tmp_path: Path) -> None:
    fixtures = Path(__file__).parents[1] / "fixtures"
    secret = tmp_path / "db_password"
    with database() as url:
        params = conninfo_to_dict(url)
        secret.write_text(f"{params.pop('password', '')}\n")
        server = start(
            {
                "DATABASE_URL": make_conninfo("", **params),
                "DATABASE_PASSWORD_FILE": str(secret),
                "PORT": "0",
                "STATIC_DIR": str(tmp_path),
                "TEAM_FILE": str(fixtures / "config.toml"),
                "CACHE_DIR": str(tmp_path / "data"),
                # an account wires Jira and Confluence in; nothing is asked until a refresh
                "ATLASSIAN_EMAIL": "pm@acme.example",
                "ATLASSIAN_API_TOKEN": "not-a-real-token",
                "ATLASSIAN_SITE": "https://acme.example/",
                "JIRA_PROJECT": "AC",
                "PRIORITIES_PAGE_ID": "42",
            }
        )
        try:
            with psycopg.connect(url) as conn:
                assert migrate(conn) == []
            assert server.server_address[1] > 0
        finally:
            server.server_close()


@contextmanager
def payments_store(url: str) -> Iterator[DbPayments]:
    connections = pool(url)
    try:
        yield DbPayments(connections)
    finally:
        connections.close()


def test_payments_import_once_and_read_back_as_imported() -> None:
    doc = imported_doc()
    with migrated() as url, payments_store(url) as store:
        assert store.finance() is None and store.all() == []
        first = store.load(doc, "2026-12-01T10:00")
        again = store.load(doc, "2026-12-02T10:00")  # adds only what is missing, changes nothing held
        finance, every, one, none = store.finance(), store.all(), store.get("PL-1"), store.get("PL-404")
    assert sorted(first) == sorted(p["id"] for p in doc.payments) and again == []
    assert finance == {
        "reporting": "USD",
        "rates": {"USD": 1.0, "EUR": 1.2},
        "paidShare": 0.95,
        "since": "2026-12-01T10:00",
    }
    assert sorted(p["id"] for p in every) == sorted(p["id"] for p in doc.payments)
    assert one == {p["id"]: p for p in doc.payments}["PL-1"] and none is None
    # a rate that applies but is not known stays asked for; a dollar receipt carries none
    assert {p["id"]: p for p in every}["PL-2"]["received"] == [{"date": "2026-11-01", "amount": 508.33, "rate": None}]
    assert {p["id"]: p for p in every}["PL-5"]["received"] == [{"date": "2026-03-20", "amount": 100.0}]


def test_a_payment_without_a_date_is_kept() -> None:
    doc = imported_doc()
    undated: StoredPayment = {**doc.payments[0], "id": "PL-9", "dueByContract": None}
    with migrated() as url, payments_store(url) as store:
        assert store.load(Imported([undated], doc.rates, doc.paid_share), "2026-12-01T10:00") == ["PL-9"]
        kept = store.get("PL-9")
    assert kept is not None and kept["dueByContract"] is None


def test_monthly_fees_imported_with_a_milestone_are_dated_by_contract() -> None:
    doc = imported_doc()
    base = doc.payments[0]
    monthly: StoredPayment = {
        **base,
        "id": "PL-005",
        "title": "Support month 1 of 12: EUR 1",
        "epic": "CR-2",
        "received": [],
    }
    milestone: StoredPayment = {
        **base,
        "id": "PL-004",
        "title": "Payment 3: stage accepted",
        "epic": "CR-2",
        "received": [],
    }
    fix = (
        Path(__file__).parents[2] / "gantt" / "infrastructure" / "migrations" / "0004_monthly_fee_by_contract.sql"
    ).read_text()
    with migrated() as url, payments_store(url) as store:
        store.load(Imported([monthly, milestone], doc.rates, doc.paid_share), "2026-12-01T10:00")
        with psycopg.connect(url) as conn:
            conn.execute(fix)
        fixed, kept = store.get("PL-005"), store.get("PL-004")
    assert fixed is not None and fixed["epic"] is None
    assert kept is not None and kept["epic"] == "CR-2"


def test_receipts_replaced_and_logged_in_one_go() -> None:
    with migrated() as url, payments_store(url) as store:
        store.load(imported_doc(), "2026-12-01T10:00")
        saved = store.keep_receipts(
            "PL-1",
            [
                {"date": "2026-12-02", "amount": 1000, "rate": 1.15, "rateSource": "manual"},
                {"date": "2026-12-03", "amount": 150.5, "invoice": "A-1", "rate": 1.0749, "rateSource": "nbu"},
            ],
            {"at": "2026-12-03T14:05", "by": "dev-1", "action": "receipt.add", "summary": "Received", "comment": "ok"},
        )
        with pytest.raises(LookupError, match="no payment PL-404"):
            store.keep_receipts(
                "PL-404",
                [],
                {"at": "2026-12-03T14:06", "by": "dev-1", "action": "receipt.delete", "summary": "x", "comment": "y"},
            )
    assert saved["received"][1] == {
        "date": "2026-12-03",
        "amount": 150.5,
        "invoice": "A-1",
        "rate": 1.0749,
        "rateSource": "nbu",
    }
    assert saved["log"] == [
        {"at": "2026-12-03T14:05", "by": "dev-1", "action": "receipt.add", "summary": "Received", "comment": "ok"}
    ]


def test_nbu_rates_are_kept_once() -> None:
    day = date(2026, 12, 1)
    with migrated() as url:
        connections = pool(url)
        try:
            rates = DbRates(connections)
            assert rates.get(day, "EUR") is None
            rates.put(day, "EUR", 48.3)
            rates.put(day, "EUR", 99.0)  # an official rate of a past day never changes
            kept = rates.get(day, "EUR")
        finally:
            connections.close()
    assert kept == 48.3


def test_import_payments_command_fills_the_empty_database(tmp_path: Path) -> None:
    fixtures = Path(__file__).parents[1] / "fixtures"
    env = {
        "PAYMENTS_FILE": str(fixtures / "payments.json"),
        "TEAM_FILE": str(fixtures / "config.toml"),
        "CACHE_DIR": str(tmp_path / "data"),
    }
    with database() as url:
        assert import_payments({**env, "DATABASE_URL": url}) == 0
        with payments_store(url) as store:
            count = len(store.all())
    assert count == 4


@contextmanager
def costs_store(url: str) -> Iterator[tuple[DbCosts, DbPayments]]:
    connections = pool(url)
    try:
        yield DbCosts(connections), DbPayments(connections)
    finally:
        connections.close()


def test_a_fee_with_its_payments_and_log_kept_changed_and_removed() -> None:
    fee: GanttCost = {
        "id": "CO-001",
        "kind": "fee",
        "title": "Referral fee",
        "vendor": "Pasha",
        "project": None,
        "payments": ["PL-1", "PL-5"],
        "amount": 300.0,
        "currency": "EUR",
        "billing": "once",
        "from": "2026-02-01",
        "to": None,
        "seats": None,
        "owner": "dev-1",
        "note": "MB",
        "log": [],
        "rate": 1.08,
        "rateSource": "nbu",
    }
    tool: GanttCost = {
        "id": "CO-002",
        "kind": "tool",
        "title": "Claude Team",
        "vendor": "Anthropic",
        "project": "alpha",
        "amount": 30.0,
        "currency": "USD",
        "billing": "month",
        "from": "2026-01-01",
        "to": "2026-12-31",
        "seats": 3,
        "owner": None,
        "note": "",
        "log": [],
    }
    added: CostLogEntry = {
        "at": "2026-12-04T21:50",
        "by": "dev-1",
        "action": "cost.add",
        "summary": "s",
        "comment": "c",
    }
    with migrated() as url, costs_store(url) as (store, payments):
        payments.load(imported_doc(), "2026-12-01T10:00")
        kept = store.keep(fee, added)
        store.keep(tool, added)
        edited = store.keep({**fee, "payments": ["PL-5"], "amount": 350.0}, {**added, "action": "cost.edit"})
        log = store.remove("CO-002", {**added, "action": "cost.delete", "at": "2026-12-04T22:00"})
        every, ids, none = store.all(), store.ids(), store.get("CO-404")
    assert kept == {**fee, "log": [added]}
    assert edited["payments"] == ["PL-5"] and edited["amount"] == 350.0 and len(edited["log"]) == 2
    assert [e["action"] for e in log] == ["cost.add", "cost.delete"]
    assert [c["id"] for c in every] == ["CO-001"] and ids == ["CO-001", "CO-002"] and none is None
    assert "payments" not in {**tool, "log": []} and every[0]["rateSource"] == "nbu"


def test_the_schema_refuses_a_fee_paid_monthly() -> None:
    with migrated() as url, psycopg.connect(url) as conn, pytest.raises(psycopg.errors.CheckViolation):
        conn.execute(
            "INSERT INTO costs (id, kind, title, amount, currency, billing, from_day) "
            "VALUES ('CO-001', 'fee', 'x', 1, 'USD', 'month', '2026-01-01')"
        )


def test_referral_rows_taken_as_receivables_are_removed_with_their_receipts() -> None:
    doc = imported_doc()
    referral: StoredPayment = {**doc.payments[0], "id": "PL-045", "label": "Referrals, fees"}
    fix = (
        Path(__file__).parents[2] / "gantt" / "infrastructure" / "migrations" / "0006_referrals_are_not_receivables.sql"
    ).read_text()
    with migrated() as url, payments_store(url) as store:
        store.load(Imported([referral, doc.payments[1]], doc.rates, doc.paid_share), "2026-12-01T10:00")
        with psycopg.connect(url) as conn:
            conn.execute(fix)
        gone, kept = store.get("PL-045"), store.get(doc.payments[1]["id"])
    assert gone is None and kept is not None
