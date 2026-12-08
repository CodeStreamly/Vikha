"""Payments (gantt.domain.payments): imported from the PM's file as written, placed on the plan with every gap
named, and money received checked before it is kept."""
from datetime import date

import pytest
from support import imported_doc, payments_doc, sources

from gantt.domain.payments import Imported, RefusedError, imported, logged, place, record
from gantt.domain.plan import build_plan
from gantt.domain.types import (
    GanttPayment,
    GanttReceipt,
    PaymentAction,
    PaymentChange,
    RawPayment,
    StoredFinance,
    StoredPayment,
)

TODAY = date(2026, 12, 3)
PEOPLE = {"dev-1", "pm-1"}


def stored(pid: str, doc: Imported | None = None) -> StoredPayment:
    return {p["id"]: p for p in (doc or imported_doc()).payments}[pid]


def placed() -> dict[str, GanttPayment]:
    got = imported_doc()
    plan = build_plan(sources())
    finance: StoredFinance = {"reporting": "USD", "rates": got.rates, "paidShare": got.paid_share,
                              "since": "2026-12-01T10:00"}
    return {p["id"]: p for p in place(got.payments, finance, plan["items"], {p["id"] for p in plan["projects"]}).payments}


def test_import_keeps_the_settings_and_every_payment_but_the_cancelled() -> None:
    got = imported_doc()
    assert (got.rates, got.paid_share) == ({"USD": 1.0, "EUR": 1.2}, 0.95)
    assert {p["id"] for p in got.payments} == {"PL-1", "PL-2", "PL-3", "PL-5"}


def test_milestone_payment_joined_to_jira() -> None:
    p = stored("PL-1")
    assert (p["project"], p["epic"], p["task"], p["trigger"]) == ("acmewebsite", "CR-2", "CR-5", "after")
    assert (p["amount"], p["currency"], p["dueByContract"], p["termsDays"]) == (1000, "EUR", "2026-12-28", 10)
    assert p["invoices"] == [{"number": "A-1", "date": "2026-12-01", "amount": 1000}]
    # marked paid: all 1000 EUR arrived and came to 1150 USD -> that day's rate is 1.15, the bank's
    assert p["received"] == [{"date": "2026-12-02", "amount": 1000, "rate": 1.15, "rateSource": "manual"}]


def test_a_payment_on_start_is_a_prepayment() -> None:
    assert stored("PL-2")["trigger"] == "before"


def test_part_paid_invoice_counts_the_part_the_dollars_cover() -> None:
    doc = payments_doc()
    doc["payments"][0]["invoices"][0]["status"] = "issued"
    plan = build_plan(sources())
    r = stored("PL-1", imported(doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]}))["received"][0]
    rate = r.get("rate")
    assert rate is not None
    assert r["amount"] == 958.33 and abs(r["amount"] * rate - 1150) < 0.01  # 1150 of the 1200 dollars arrived


def test_money_in_another_currency_has_no_rate() -> None:
    got = imported_doc()
    assert stored("PL-2", got)["received"] == [{"date": "2026-11-01", "amount": 508.33, "rate": None}]
    assert "PL-2: money received in 2026-11 has no day; shown on the 1st" in got.gaps


def test_unmatched_is_kept_without_a_project_and_not_shown() -> None:
    got = imported_doc()
    assert stored("PL-3", got)["project"] is None and stored("PL-3", got)["label"] == "Unknown"
    assert "PL-3: no Jira project matches «Unknown»; kept without a project" in got.gaps
    assert "PL-3" not in placed()


def test_placing_drops_what_jira_does_not_have_and_says_so() -> None:
    got = imported_doc()
    plan = build_plan(sources())
    finance: StoredFinance = {"reporting": "USD", "rates": got.rates, "paidShare": got.paid_share,
                              "since": "2026-12-01T10:00"}
    attached = place(got.payments, finance, plan["items"], {p["id"] for p in plan["projects"]})
    p5 = {p["id"]: p for p in attached.payments}["PL-5"]
    assert p5["epic"] is None and p5["dueByContract"] == "2026-03-05" and "log" not in p5
    assert "PL-5: CR-999 is not in Jira CR" in attached.gaps
    assert "PL-3: no Jira project for «Unknown»; listed as not on the chart" in attached.gaps
    assert attached.unplaced == [{"id": "PL-3", "label": "Unknown", "title": stored("PL-3")["title"],
                                  "amount": stored("PL-3")["amount"], "currency": stored("PL-3")["currency"],
                                  "dueByContract": stored("PL-3")["dueByContract"],
                                  "received": stored("PL-3")["received"], "reason": "noProject"}]
    assert attached.finance == {"reporting": "USD", "rates": {"USD": 1.0, "EUR": 1.2}, "paidShare": 0.95}


def test_money_in_the_reporting_currency_needs_no_rate() -> None:
    assert placed()["PL-5"]["received"] == [{"date": "2026-03-20", "amount": 100}]


def test_money_with_no_day_and_no_period_is_named_and_left_out() -> None:
    doc = payments_doc()
    doc["payments"][1]["invoices"][0]["period"] = None
    plan = build_plan(sources())
    got = imported(doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]})
    assert stored("PL-2", got)["received"] == []
    assert "PL-2: money received with no day and no period; not shown" in got.gaps


def test_a_payment_with_no_date_at_all_is_kept_and_listed_apart() -> None:
    doc = payments_doc()
    doc["payments"][4]["invoices"] = []
    plan = build_plan(sources())
    got = imported(doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]})
    assert stored("PL-5", got)["dueByContract"] is None
    assert "PL-5: no date by contract; no invoice date either; kept without a date" in got.gaps
    finance: StoredFinance = {"reporting": "USD", "rates": got.rates, "paidShare": got.paid_share,
                              "since": "2026-12-01T10:00"}
    attached = place(got.payments, finance, plan["items"], {p["id"] for p in plan["projects"]})
    assert "PL-5" not in {p["id"] for p in attached.payments}
    assert [(u["id"], u["reason"]) for u in attached.unplaced] == [("PL-3", "noProject"), ("PL-5", "noDate")]


def test_a_project_named_differently_is_found_by_its_client() -> None:
    doc = payments_doc()
    doc["payments"][1]["project"] = "Acme retainer"
    plan = build_plan(sources())
    got = imported(doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]})
    assert stored("PL-2", got)["project"] == "acmewebsite"


# ------------------------------------------------------------------ recording money received

EUR_RECEIPT: GanttReceipt = {"date": "2026-12-03", "amount": 200, "rate": 1.07, "rateSource": "nbu"}


def change(action: PaymentAction = "receipt.add", *, by: str = "pm-1", comment: str = "bank statement",
           summary: str = "Получено 200 € 3 дек") -> PaymentChange:
    return {"action": action, "by": by, "comment": comment, "summary": summary}


def test_a_receipt_is_kept_in_day_order() -> None:
    p = stored("PL-1")
    kept = record(p, [EUR_RECEIPT, *p["received"]], change(), PEOPLE, TODAY)
    assert [r["date"] for r in kept] == ["2026-12-02", "2026-12-03"]


def test_fixing_and_removing_keep_the_count_the_action_says() -> None:
    p = stored("PL-1")
    assert record(p, [{**p["received"][0], "amount": 900}], change("receipt.edit"), PEOPLE, TODAY)[0]["amount"] == 900
    assert record(p, [], change("receipt.delete"), PEOPLE, TODAY) == []
    with pytest.raises(RefusedError, match="does not match"):
        record(p, [], change("receipt.edit"), PEOPLE, TODAY)


@pytest.mark.parametrize(("receipt", "reason"), [
    ({"date": "2026-12-04", "amount": 200, "rate": 1.07, "rateSource": "nbu"}, "after today"),
    ({"date": "2026-12-03", "amount": 0, "rate": 1.07, "rateSource": "nbu"}, "above zero"),
    ({"date": "2026-12-03", "amount": 200, "rate": None}, "rate of EUR"),
    ({"date": "2026-12-03", "amount": 200, "rate": 1.07}, "its source"),
])
def test_a_receipt_that_cannot_be_right_is_refused(receipt: GanttReceipt, reason: str) -> None:
    p = stored("PL-1")
    with pytest.raises(RefusedError, match=reason):
        record(p, [receipt, *p["received"]], change(), PEOPLE, TODAY)


def test_dollars_need_no_rate() -> None:
    p = stored("PL-5")
    kept = record(p, [*p["received"], {"date": "2026-12-01", "amount": 50}], change(), PEOPLE, TODAY)
    assert kept[-1] == {"date": "2026-12-01", "amount": 50}


@pytest.mark.parametrize(("bad", "reason"), [
    (change(by="stranger"), "not a person"),
    (change(comment="  "), "comment is required"),
    (change(summary=""), "summary"),
])
def test_who_why_and_what_are_required(bad: PaymentChange, reason: str) -> None:
    p = stored("PL-1")
    with pytest.raises(RefusedError, match=reason):
        record(p, [EUR_RECEIPT, *p["received"]], bad, PEOPLE, TODAY)


def test_the_log_entry_says_who_when_what_and_why() -> None:
    entry = logged(change(comment=" bank statement "), "2026-12-03T14:05")
    assert entry == {"at": "2026-12-03T14:05", "by": "pm-1", "action": "receipt.add",
                     "summary": "Получено 200 € 3 дек", "comment": "bank statement"}


def test_a_monthly_fee_is_due_by_its_contract_date_not_by_the_milestone() -> None:
    doc = payments_doc()
    doc["payments"][0]["trigger"] = "monthly"   # support month n of 12, after the milestone CR-2
    plan = build_plan(sources())
    p = stored("PL-1", imported(doc, plan["items"], {p["id"]: p["name"] for p in plan["projects"]}))
    # with the epic the chart would date every month at the milestone + terms; without it, by the contract date
    assert (p["epic"], p["task"], p["dueByContract"], p["trigger"]) == (None, "CR-5", "2026-12-28", "after")


@pytest.mark.parametrize("amount", [0, 0.0, -5.0])
def test_a_payment_of_nothing_is_not_a_receivable(amount: float) -> None:
    """An «old sheet» row with 0 in it (PL-072, Expertwin, Dec 2026) burned red as overdue: nothing is owed by it.
    It goes neither on the chart nor in the list of what the chart cannot place, and the log says why."""
    got = imported_doc()
    zero: StoredPayment = {**stored("PL-5", got), "amount": amount, "received": []}
    plan = build_plan(sources())
    finance: StoredFinance = {"reporting": "USD", "rates": got.rates, "paidShare": got.paid_share,
                              "since": "2026-12-01T10:00"}
    attached = place([zero], finance, plan["items"], {p["id"] for p in plan["projects"]})
    assert attached.payments == [] and attached.unplaced == []
    assert attached.gaps == ["PL-5: nothing to receive (amount 0 or less); not shown"]


def test_a_payment_of_nothing_does_not_hide_the_payments_after_it() -> None:
    got = imported_doc()
    zero: StoredPayment = {**stored("PL-5", got), "id": "PL-0", "amount": 0.0, "received": []}
    plan = build_plan(sources())
    finance: StoredFinance = {"reporting": "USD", "rates": got.rates, "paidShare": got.paid_share,
                              "since": "2026-12-01T10:00"}
    attached = place([zero, stored("PL-5", got)], finance, plan["items"], {p["id"] for p in plan["projects"]})
    assert [p["id"] for p in attached.payments] == ["PL-5"]


@pytest.mark.parametrize("label", ["Referrals, fees", "referrals", " Referrals "])
def test_a_referral_row_is_money_we_pay_not_a_receivable(label: str) -> None:
    doc = payments_doc()
    row: RawPayment = {**doc["payments"][0], "id": "PL-9", "client": label, "project": label}
    plan = build_plan(sources())
    got = imported({**doc, "payments": [row]}, plan["items"], {p["id"]: p["name"] for p in plan["projects"]})
    assert got.payments == [] and got.gaps == ["PL-9: a referral fee we pay, not a receivable; not imported"]
