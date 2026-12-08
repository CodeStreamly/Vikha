"""Payments: imported once from the PM's file into our database, placed on the plan, money received recorded. Pure.

Our database is the master of amounts and money received (the PO, 3 Dec 2026); Jira is the master of dates and states
(the milestone, the invoice task). Nothing here corrects a figure: the import reshapes the file, placing says what it
could not place, and recording checks a receipt before it is kept.

Import (`imported`), from me/finance/payments.json:

- `id`, `what` -> `id`, `title`.
- `milestone_epic`, `jira_invoice` -> `epic`, `task`, kept only when Jira has the item. A monthly fee (`trigger`
  «monthly», e.g. support month 3 of 12) gets no epic: the design system dates a payment with an epic by the milestone +
  `termsDays`, which would put every month on the same day; a monthly fee is due by its contract date.
- `amount`, `currency`, `due_by_contract`, `terms_days` -> `amount`, `currency`, `dueByContract`, `termsDays`.
- `invoices[]` (`no`, `date`, `amount`) -> `invoices[]` (`number`, `date`, `amount`).
- `invoices[]` with `received_usd` -> `received[]`: the money in the contract currency, with that day's `rate`.
- `settings.rates_to_usd`, `settings.paid_when_received_share` -> `finance`: USD, planning rates, the paid share.
- `trigger` «start» -> `trigger` «before» (a prepayment before the milestone's work); any other -> «after».
- `plan_status` «Cancelled» -> not imported.
- A row filed under «Referrals» (the sheet's «Referrals, fees») is money we pay to whoever brought a client, not a
  receivable -> not imported, listed in `gaps`; it is recorded as a fee (domain.costs) and tied to the client payment.

A receipt's rate is known only when the invoice is in the contract currency and both its amount and the USD received are
written: rate = USD received / amount received. An invoice marked paid counts as received in full (the dollars it came
to set the rate); otherwise the part the dollars cover at the invoice's own rate. Money received in another currency
than the contract's (a EUR contract paid in USD) has no rate for the contract currency: its contract-currency amount is
counted at the planning rate and `rate` is `null`, so the chart raises noRate and asks for it. A receipt with no day of
its own (`paid_on`, else the invoice date) stands on the first day of its invoice period, and is listed in `gaps`. A
rate taken from the file is marked `manual`: it is the bank's, not the NBU's.

Placing (`place`): a payment whose project is not in the plan, or that has no date at all, is not on the chart but in
`unplaced`, with its reason (the Payments view lists them apart, never in a month). An epic or invoice task Jira does
not have is dropped from the payment. Each is a line in `gaps`.

Recording (`record`): the page sends the payment with one receipt added, fixed or removed. Only `received` is taken from
it; everything else stays as stored. The receipts must fit the action (one more, as many, one fewer), each with a day
not after today, an amount above zero, and for a contract not in dollars a rate above zero with its source. The author
must be a person of the plan; the comment is required.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from gantt.domain.plan import slug
from gantt.domain.types import (
    Change,
    GanttFinance,
    GanttInvoice,
    GanttItem,
    GanttPayment,
    GanttPlan,
    GanttReceipt,
    LogEntry,
    PaymentChange,
    RawInvoice,
    RawPayment,
    RawPaymentsDoc,
    StoredFinance,
    StoredPayment,
    UnplacedPayment,
)

REPORTING = "USD"
PAID_SHARE = 0.95
DELTA = {"receipt.add": 1, "receipt.edit": 0, "receipt.delete": -1}
MAX_COMMENT = 2000
MAX_SUMMARY = 500


class RefusedError(ValueError):
    """A change the database must not keep; the message is shown in the form."""


@dataclass
class Attached:
    payments: list[GanttPayment]
    finance: GanttFinance
    unplaced: list[UnplacedPayment] = field(default_factory=list)  # no project, or no date: listed apart
    gaps: list[str] = field(default_factory=list)  # what could not be placed exactly, one line each


@dataclass(frozen=True)
class Recording:
    """A change to a payment's receipts, who may make it, and the day it is made."""

    change: PaymentChange
    people: frozenset[str]
    today: date


@dataclass
class Imported:
    payments: list[StoredPayment]
    rates: dict[str, float]
    paid_share: float
    gaps: list[str] = field(default_factory=list)


def _project_id(p: RawPayment, by_key: dict[str, GanttItem], project_ids: dict[str, str]) -> str | None:
    """The chart's project: from the Jira item the payment hangs on, else by name, else by the client's name."""
    for key in (p.get("jira_invoice"), p.get("milestone_epic")):
        item = by_key.get(key) if key else None
        if item is not None and item["project"]:
            return item["project"]
    name = (p.get("project") or "").strip()
    if slug(name) in project_ids:
        return slug(name)
    client = (p.get("client") or "").strip().lower()
    for pid, pname in project_ids.items():
        if client and (pname.lower().startswith(client) or client.startswith(pname.lower())):
            return pid
    return None


def _receipt_day(pid: str, inv: RawInvoice, gaps: list[str]) -> str | None:
    if day := inv.get("paid_on") or inv.get("date"):
        return day
    if period := inv.get("period"):
        gaps.append(f"{pid}: money received in {period[:7]} has no day; shown on the 1st")
        return period[:7] + "-01"
    gaps.append(f"{pid}: money received with no day and no period; not shown")
    return None


def _receipt(currency: str, inv: RawInvoice, planning: float) -> tuple[float, float | None, bool]:
    """(amount in the contract currency, that day's rate, whether a rate applies at all); `planning`: its plan rate."""
    usd, amount, amount_usd = inv.get("received_usd") or 0.0, inv.get("amount"), inv.get("amount_usd")
    if inv.get("currency") == currency and amount and amount_usd:
        # paid: the whole invoice arrived, whatever the dollars came to; else the part the dollars cover
        received = amount if inv.get("status") == "paid" else amount * usd / amount_usd
        return received, usd / received, currency != REPORTING
    if currency == REPORTING:
        return usd, None, False
    return usd / planning, None, True


def _receipt_order(r: GanttReceipt) -> str:
    return r["date"]


def _receipts(p: RawPayment, currency: str, book: Imported) -> list[GanttReceipt]:
    out: list[GanttReceipt] = []
    for inv in p.get("invoices", []):
        usd = inv.get("received_usd")
        day = _receipt_day(p["id"], inv, book.gaps) if usd else None
        if not usd or day is None:
            continue
        amount, rate, has_rate = _receipt(currency, inv, book.rates.get(currency, 1.0))
        r: GanttReceipt = {"date": day, "amount": round(amount, 2)}
        if has_rate:
            r["rate"] = round(rate, 6) if rate is not None else None
            if rate is not None:
                r["rateSource"] = "manual"
        out.append(r)
    return sorted(out, key=_receipt_order)


def _invoices(p: RawPayment) -> list[GanttInvoice]:
    out: list[GanttInvoice] = []
    for inv in p.get("invoices", []):
        day = inv.get("date") or ((inv.get("period") or "")[:7] + "-01" if inv.get("period") else None)
        if day:
            out.append({"number": inv.get("no") or "", "date": day, "amount": inv.get("amount") or 0.0})
    return out


def _stored(p: RawPayment, pid: str | None, book: Imported) -> StoredPayment:
    invoices = _invoices(p)
    due = p.get("due_by_contract")
    if not due:
        first = sorted(i["date"] for i in invoices)
        due = first[0] if first else None
        book.gaps.append(
            f"{p['id']}: no date by contract; "
            + ("the first invoice's date is used" if first else "no invoice date either; kept without a date")
        )
    currency = p.get("currency") or REPORTING
    return {
        "id": p["id"],
        "project": pid,
        "label": (p.get("project") or p.get("client") or "").strip(),
        "title": p.get("what") or p["id"],
        "epic": None if p.get("trigger") == "monthly" else p.get("milestone_epic"),
        "task": p.get("jira_invoice"),
        "amount": p.get("amount") or 0.0,
        "currency": currency,
        "dueByContract": due,
        "termsDays": p.get("terms_days") or 0,
        "trigger": "before" if p.get("trigger") == "start" else "after",
        "invoices": invoices,
        "received": _receipts(p, currency, book),
        "log": [],
    }


def _is_referral(p: RawPayment) -> bool:
    names = (p.get("client") or "", p.get("project") or "")
    return any(name.strip().lower().startswith("referral") for name in names)


def imported(doc: RawPaymentsDoc, items: list[GanttItem], project_ids: dict[str, str]) -> Imported:
    """payments.json -> the database's payments, each placed in a project where one matches."""
    settings = doc.get("settings", {})
    rates = settings.get("rates_to_usd", {}) or {REPORTING: 1.0}
    by_key = {it["key"]: it for it in items}
    book = Imported(payments=[], rates=rates, paid_share=settings.get("paid_when_received_share", PAID_SHARE))
    gaps, out = book.gaps, book.payments
    for p in doc.get("payments", []):
        if (p.get("plan_status") or "").lower() == "cancelled":
            continue
        if _is_referral(p):
            gaps.append(f"{p['id']}: a referral fee we pay, not a receivable; not imported")
            continue
        pid = _project_id(p, by_key, project_ids)
        if pid is None:
            gaps.append(f"{p['id']}: no Jira project matches «{p.get('project')}»; kept without a project")
        out.append(_stored(p, pid, book))
    return book


def shown(p: StoredPayment, due: str, by_key: dict[str, GanttItem]) -> GanttPayment:
    """A stored payment as the chart draws it: the epic and invoice task only when Jira has them."""
    out: GanttPayment = {
        "id": p["id"],
        "project": p["project"] or "",
        "title": p["title"],
        "epic": p["epic"] if p["epic"] in by_key else None,
        "task": p["task"] if p["task"] in by_key else None,
        "amount": p["amount"],
        "currency": p["currency"],
        "dueByContract": due,
        "termsDays": p["termsDays"],
        "trigger": p["trigger"],
        "invoices": p["invoices"],
        "received": p["received"],
    }
    if p["log"]:
        out["log"] = p["log"]
    return out


def place(stored: list[StoredPayment], finance: StoredFinance, plan: GanttPlan) -> Attached:
    """The database's payments on the plan; what cannot be placed is listed, never guessed."""
    by_key = {it["key"]: it for it in plan["items"]}
    project_ids = {project["id"] for project in plan["projects"]}
    terms = GanttFinance(reporting=finance["reporting"], rates=finance["rates"], paidShare=finance["paidShare"])
    got = Attached(payments=[], finance=terms)
    gaps, out, unplaced = got.gaps, got.payments, got.unplaced
    for p in stored:
        due = p["dueByContract"]
        if p["amount"] <= 0:  # an «old sheet» row with nothing in it: nothing is owed, so nothing can be overdue
            gaps.append(f"{p['id']}: nothing to receive (amount 0 or less); not shown")
            continue
        if p["project"] not in project_ids or due is None:
            reason: Literal["noProject", "noDate"] = "noProject" if p["project"] not in project_ids else "noDate"
            gaps.append(
                f"{p['id']}: "
                + (f"no Jira project for «{p['label']}»" if reason == "noProject" else "no date")
                + "; listed as not on the chart"
            )
            unplaced.append(
                {
                    "id": p["id"],
                    "label": p["label"],
                    "title": p["title"],
                    "amount": p["amount"],
                    "currency": p["currency"],
                    "dueByContract": due,
                    "received": p["received"],
                    "reason": reason,
                }
            )
            continue
        gaps += [f"{p['id']}: {key} is not in Jira CR" for key in (p["epic"], p["task"]) if key and key not in by_key]
        out.append(shown(p, due, by_key))
    return got


def _receipt_problem(r: GanttReceipt, currency: str, today: date) -> str | None:
    if not 0 < r["amount"] < 1e12:
        return "the amount must be above zero"
    if date.fromisoformat(r["date"]) > today:
        return "the day money came cannot be after today"
    if currency == REPORTING:
        return None
    if r.get("rate") is None or not 0 < (r.get("rate") or 0) < 1e6:
        return f"a rate of {currency} to USD above zero is needed"
    if r.get("rateSource") not in ("nbu", "manual"):
        return "the rate needs its source (nbu or manual)"
    return None


def record(stored: StoredPayment, received: list[GanttReceipt], recording: Recording) -> list[GanttReceipt]:
    """The receipts to keep for this change, checked; raises RefusedError with the reason the form shows."""
    change = recording.change
    if change["by"] not in recording.people:
        msg = "who enters it is not a person of the plan"
        raise RefusedError(msg)
    if not change["comment"].strip() or len(change["comment"]) > MAX_COMMENT:
        msg = "a comment is required (up to 2000 characters)"
        raise RefusedError(msg)
    if not change["summary"].strip() or len(change["summary"]) > MAX_SUMMARY:
        msg = "the change needs its summary (up to 500 characters)"
        raise RefusedError(msg)
    if len(received) - len(stored["received"]) != DELTA[change["action"]]:
        msg = f"{change['action']} does not match the receipts sent"
        raise RefusedError(msg)
    for r in received:
        problem = _receipt_problem(r, stored["currency"], recording.today)
        if problem:
            raise RefusedError(f"{r['date']}: {problem}")
    return sorted(received, key=_receipt_order)


def logged[A: str](change: Change[A], at: str) -> LogEntry[A]:
    """The log entry for a kept change to a payment or a procurement, at «2026-12-03T14:05» in the team's time
    zone."""
    return {
        "at": at,
        "by": change["by"],
        "action": change["action"],
        "summary": change["summary"].strip(),
        "comment": change["comment"].strip(),
    }
