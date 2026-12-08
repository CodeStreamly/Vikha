"""Procurements and referral fees (domain.costs): what the procurement window may record, its id and its log."""

from datetime import date

import pytest
from support import a_fee as fee

from gantt.domain.costs import Known, checked, next_id
from gantt.domain.payments import RefusedError, logged
from gantt.domain.types import CostChange, GanttCost

KNOWN = Known(
    people=frozenset({"dev-1"}),
    projects=frozenset({"alpha"}),
    payments=frozenset({"PL-1", "PL-2"}),
    today=date(2026, 12, 4),
)


def change(action: str = "cost.add", **over: str) -> CostChange:
    out: CostChange = {"action": "cost.add", "by": "dev-1", "comment": "from Payments 2026", "summary": "Added"}
    out["action"] = action  # type: ignore[typeddict-item]  # the actions are checked by the HTTP boundary
    out.update(over)  # type: ignore[typeddict-item]
    return out


def tool(**over: object) -> GanttCost:
    base: dict[str, object] = {
        "kind": "tool",
        "title": "Claude Team",
        "vendor": "Anthropic",
        "project": "alpha",
        "payments": None,
        "billing": "month",
        "amount": 30.0,
    }
    return fee(**{**base, **over})


def test_a_fee_tied_to_client_payments_is_kept_as_sent() -> None:
    kept = checked(fee(payments=["PL-1", "PL-2"]), change(), KNOWN)
    assert kept["payments"] == ["PL-1", "PL-2"] and kept["log"] == [] and kept["id"] is None


def test_a_tool_keeps_no_payments_key() -> None:
    kept = checked(tool(payments=None), change(), KNOWN)
    assert "payments" not in kept and kept["billing"] == "month"


@pytest.mark.parametrize(
    ("cost", "reason"),
    [
        (fee(title="  "), "what we buy"),
        (fee(amount=-1.0), "0 or more"),
        (fee(amount=1e12), "0 or more"),
        (fee(currency="usd"), "currency"),
        (fee(billing="month"), "a fee is paid once"),
        (fee(payments=["PL-9"]), "PL-9"),
        (fee(project="nowhere"), "nowhere"),
        (fee(owner="ghost"), "ghost"),
        (fee(**{"from": "2026-13-01"}), "day"),
        (tool(to="2026-01-01"), "not before"),
        (tool(seats=0), "1 or more"),
        (tool(payments=["PL-1"]), "only a fee"),
        (fee(currency="EUR", rate=0.0), "rate"),
        (fee(currency="EUR", rate=1.1), "source"),
        (fee(note="x" * 2001), "note"),
    ],
)
def test_what_cannot_be_kept_says_why(cost: GanttCost, reason: str) -> None:
    with pytest.raises(RefusedError, match=reason):
        checked(cost, change(), KNOWN)


def test_a_fee_in_another_currency_with_its_rate_is_kept() -> None:
    kept = checked(fee(currency="EUR", rate=1.08, rateSource="nbu"), change(), KNOWN)
    assert (kept.get("rate"), kept.get("rateSource")) == (1.08, "nbu")


@pytest.mark.parametrize(
    ("over", "reason"),
    [
        ({"by": "ghost"}, "person of the plan"),
        ({"comment": " "}, "comment is required"),
        ({"comment": "x" * 2001}, "comment is required"),
        ({"summary": ""}, "summary"),
    ],
)
def test_the_change_needs_its_author_comment_and_summary(over: dict[str, str], reason: str) -> None:
    with pytest.raises(RefusedError, match=reason):
        checked(fee(), change(**over), KNOWN)


def test_a_new_one_has_no_id_and_a_kept_one_has_its_own() -> None:
    with pytest.raises(RefusedError, match="a new procurement has no id"):
        checked(fee(id="CO-001"), change("cost.add"), KNOWN)
    for action in ("cost.edit", "cost.delete"):
        with pytest.raises(RefusedError, match="which procurement"):
            checked(fee(), change(action), KNOWN)
    assert checked(fee(id="CO-001"), change("cost.edit"), KNOWN)["id"] == "CO-001"


def test_ids_follow_the_highest_held() -> None:
    assert next_id([]) == "CO-001"
    assert next_id(["CO-009", "CO-002", "X-77"]) == "CO-010"


def test_the_log_entry_is_trimmed_and_stamped() -> None:
    assert logged(change(comment=" why ", summary=" what "), "2026-12-04T21:50") == {
        "at": "2026-12-04T21:50",
        "by": "dev-1",
        "action": "cost.add",
        "summary": "what",
        "comment": "why",
    }
