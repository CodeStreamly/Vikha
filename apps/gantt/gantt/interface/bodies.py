"""What the page sends in a request body, validated strictly at the boundary (pydantic)."""

from __future__ import annotations

import re
import uuid
from typing import TypedDict

from pydantic import TypeAdapter, ValidationError

from gantt.application.scrub import scrub
from gantt.domain.types import CostChange, GanttCost, GanttReceipt, PaymentChange

MAX_BODY = 64 * 1024
MAX_REPORT = 16 * 1024
REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class _Received(TypedDict):
    received: list[GanttReceipt]


class _PaymentSave(TypedDict):
    payment: _Received
    change: PaymentChange


class _CostSave(TypedDict):
    cost: GanttCost
    change: CostChange


class _PageErrorBody(TypedDict):
    name: str
    message: str
    stack: str | None


class _PageReport(TypedDict):
    error: _PageErrorBody
    context: dict[str, str]


SAVE = TypeAdapter(_PaymentSave)
COST_SAVE = TypeAdapter(_CostSave)
PAGE_REPORT = TypeAdapter(_PageReport)


class PageError(Exception):
    """An error the page caught and sent to be reported: its name and message as the page gave them."""

    def __init__(self, body: _PageErrorBody) -> None:
        super().__init__(f"{body['name']}: {body['message']}")


def page_report(body: bytes, request_id: str) -> tuple[PageError, dict[str, str]]:
    """The page's report as an error and its context (`source: page`, the stack, the request id); raises
    pydantic's ValidationError when the body is not one."""
    sent = PAGE_REPORT.validate_json(body, strict=True)
    context = {**sent["context"], "source": "page", "request_id": request_id}
    if sent["error"]["stack"]:
        context["page_stack"] = sent["error"]["stack"]
    return PageError(sent["error"]), context


def request_id(sent: str | None) -> str:
    """The request id the caller sent, when it is a safe one; else a new one."""
    return sent if sent is not None and REQUEST_ID.match(sent) else uuid.uuid4().hex


def payment_save(body: bytes) -> tuple[list[GanttReceipt], PaymentChange]:
    """The receipts and the change of a payment save (the design system's onPaymentSave)."""
    sent = SAVE.validate_json(body, strict=True)
    return sent["payment"]["received"], sent["change"]


def cost_save(body: bytes) -> tuple[GanttCost, CostChange]:
    """The procurement and the change of a cost save (the design system's onCostSave)."""
    sent = COST_SAVE.validate_json(body, strict=True)
    return sent["cost"], sent["change"]


def first_line(error: BaseException) -> str:
    """The error's message as one readable, scrubbed line (its type's name when it has none)."""
    return scrub((str(error).splitlines() or [type(error).__name__])[0])


def invalid(what: str, error: ValidationError) -> str:
    """What pydantic found wrong in a body, in two lines at most."""
    return f"not a {what} the chart sends: " + " ".join(str(error).splitlines()[1:3])
