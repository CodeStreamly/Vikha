"""Procurements and referral fees: what the procurement window (CostDialog, GanttApp `onCostSave`) may record. Pure.

A procurement is a tool or subscription, a contractor, a one-off purchase, or a fee (a commission or referral fee
paid out of what came in). The design system draws them and counts them (GanttCosts); our database keeps them, each
change with its author and a comment, as payments. The server gives a new one its id (`CO-001`, then the next).

Checking (`checked`), the reason in the error the window shows:
- the author is a person of the plan; the comment (up to 2000 characters) and the summary (up to 500) are given;
- a new one comes with no id, an edit or a delete with the id of the one it changes;
- a title; an amount from 0 below a trillion; a currency code (USD, EUR, USDT); a billing the design system knows;
- days as YYYY-MM-DD, the last not before the first; seats a whole number from 1, or none;
- the project and the owner, when given, are of the plan; a note up to 2000 characters;
- a fee is paid once, and the client payments it names are in our database; only a fee names payments;
- in another currency than the reporting one, a rate given is above zero and has its source (nbu or manual).
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

from gantt.domain.payments import MAX_COMMENT, MAX_SUMMARY, REPORTING, RefusedError
from gantt.domain.types import CostChange, CostLogEntry, GanttCost

KINDS = ("tool", "contractor", "other", "fee")
BILLING = ("month", "year", "once")
CURRENCY = re.compile(r"^[A-Z]{3,5}$")
ID = re.compile(r"^CO-(\d{3,})$")
MAX_NOTE = 2000
MAX_TEXT = 200
MAX_AMOUNT = 1e12


@dataclass(frozen=True)
class Known:
    """What a procurement may refer to: the plan's people and projects, our database's payments, and today."""

    people: frozenset[str]
    projects: frozenset[str]
    payments: frozenset[str]
    today: date


def _refuse(msg: str) -> RefusedError:
    return RefusedError(msg)


def _day(value: str, name: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise _refuse(f"{name}: a day as YYYY-MM-DD is needed") from None


def _change_problem(change: CostChange, cost: GanttCost, known: Known) -> str | None:
    if change["by"] not in known.people:
        return "who enters it is not a person of the plan"
    if not change["comment"].strip() or len(change["comment"]) > MAX_COMMENT:
        return "a comment is required (up to 2000 characters)"
    if not change["summary"].strip() or len(change["summary"]) > MAX_SUMMARY:
        return "the change needs its summary (up to 500 characters)"
    if change["action"] == "cost.add" and cost["id"] is not None:
        return "a new procurement has no id: the server gives it"
    if change["action"] != "cost.add" and cost["id"] is None:
        return "which procurement: an edit or a delete needs its id"
    return None


def _money_problem(cost: GanttCost) -> str | None:
    if not 0 <= cost["amount"] < MAX_AMOUNT:
        return "the amount is 0 or more"
    if not CURRENCY.match(cost["currency"]):
        return "a currency code is needed (USD, EUR, USDT)"
    if cost["billing"] not in BILLING or cost["kind"] not in KINDS:
        return "a kind and a billing the chart knows are needed"
    return _rate_problem(cost)


def _rate_problem(cost: GanttCost) -> str | None:
    rate = cost.get("rate")
    if cost["currency"] == REPORTING or rate is None:
        return None
    if not 0 < rate < MAX_AMOUNT:
        return "the rate must be above zero"
    if cost.get("rateSource") not in ("nbu", "manual"):
        return "the rate needs its source (nbu or manual)"
    return None


def _refs_problem(cost: GanttCost, known: Known) -> str | None:
    for name, value, held in (("project", cost["project"], known.projects), ("owner", cost["owner"], known.people)):
        if value is not None and value not in held:
            return f"{name} {value} is not on the plan"
    payments = cost.get("payments")
    if payments is not None and cost["kind"] != "fee":
        return "only a fee names the client payments it was paid for"
    if cost["kind"] == "fee" and cost["billing"] != "once":
        return "a fee is paid once"
    missing = [p for p in payments or [] if p not in known.payments]
    if missing:
        return f"no client payment {', '.join(missing)} in our database"
    return None


def _shape_problem(cost: GanttCost) -> str | None:
    if not cost["title"].strip() or len(cost["title"]) > MAX_TEXT or len(cost["vendor"]) > MAX_TEXT:
        return "say what we buy (up to 200 characters), and the vendor in up to 200"
    if len(cost["note"]) > MAX_NOTE:
        return "the note is up to 2000 characters"
    first = _day(cost["from"], "from")
    last = cost["to"]
    if last is not None and _day(last, "to") < first:
        return "the last day is not before the first"
    seats = cost["seats"]
    if seats is not None and seats < 1:
        return "seats: a whole number, 1 or more"
    return None


def checked(cost: GanttCost, change: CostChange, known: Known) -> GanttCost:
    """The procurement to keep for this change, as sent (its log is the database's); raises RefusedError with the
    reason the window shows."""
    for problem in (_change_problem(change, cost, known), _shape_problem(cost), _money_problem(cost),
                    _refs_problem(cost, known)):
        if problem:
            raise _refuse(problem)
    kept: GanttCost = {**cost, "title": cost["title"].strip(), "vendor": cost["vendor"].strip(), "log": []}
    if kept.get("payments") is None:
        kept.pop("payments", None)
    return kept


def next_id(held: list[str]) -> str:
    """The id of a new procurement: one above the highest CO-NNN held."""
    numbers = [int(m.group(1)) for m in map(ID.match, held) if m]
    return f"CO-{max(numbers, default=0) + 1:03d}"


def logged(change: CostChange, at: str) -> CostLogEntry:
    """The log entry for a kept change, at «2026-12-04T21:50» in the team's time zone."""
    return {"at": at, "by": change["by"], "action": change["action"], "summary": change["summary"].strip(),
            "comment": change["comment"].strip()}
