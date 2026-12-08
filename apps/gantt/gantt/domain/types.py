"""Every shape the chart reads and writes, typed. No `Any` anywhere: what comes from outside is validated against
these shapes at the boundary (infrastructure), so the domain only ever sees data of the declared types.

Two groups:
- Raw*: what Jira and the PM's payments file send, as far as the chart reads it (other keys are
  dropped on validation).
- The plan: `GanttDataShape` of the design system's index.d.ts (design-system/index.d.ts), the contract GanttApp
  draws from; keys keep the design system's camelCase.
"""

from __future__ import annotations

from typing import Literal, NotRequired, Required, TypedDict

from vikhacommon.jira import RawFields as CommonFields
from vikhacommon.jira import RawOption, RawUser, RawWorklog

# ------------------------------------------------------------------ Jira, as the REST API v3 returns it


class RawFields(CommonFields, total=False):
    """The issue fields the chart reads besides the common ones (vikhacommon.jira.RawFields)."""

    customfield_10044: RawOption | None  # the field «Project»
    customfield_10015: str | None  # start date
    labels: list[str]
    created: str
    resolutiondate: str | None
    timeoriginalestimate: int | None  # seconds
    timespent: int | None  # seconds


RawChange = TypedDict(
    "RawChange",
    {
        "field": str,
        "fieldId": str,
        "from": str | None,
        "to": str | None,
        "fromString": str | None,
        "toString": str | None,
    },
    total=False,
)


class RawHistory(TypedDict, total=False):
    created: str
    author: RawUser
    items: list[RawChange]


class RawChangelog(TypedDict, total=False):
    histories: list[RawHistory]
    total: int


class RawItem(TypedDict, total=False):
    key: Required[str]
    fields: RawFields
    changelog: RawChangelog
    worklogs: list[RawWorklog]


class RawUpdated(TypedDict, total=False):
    updated: str


class RawIndexIssue(TypedDict):
    key: str
    fields: RawUpdated


class RawSearchPage(TypedDict, total=False):
    issues: list[RawIndexIssue]
    nextPageToken: str | None
    isLast: bool


class RawChangelogPage(TypedDict, total=False):
    values: list[RawHistory]
    isLast: bool
    total: int


# ------------------------------------------------------------------ the PM's payments file (me/finance/payments.json)


class RawInvoice(TypedDict, total=False):
    no: str | None
    date: str | None
    period: str | None
    amount: float | None
    currency: str | None
    amount_usd: float | None
    status: str | None
    received_usd: float | None
    paid_on: str | None


class RawPayment(TypedDict, total=False):
    id: Required[str]
    client: str | None
    project: str | None
    what: str | None
    trigger: str | None
    milestone_epic: str | None
    jira_invoice: str | None
    terms_days: int | None
    amount: float | None
    currency: str | None
    due_by_contract: str | None
    plan_status: str | None
    invoices: list[RawInvoice]


class RawPaymentSettings(TypedDict, total=False):
    rates_to_usd: dict[str, float]
    paid_when_received_share: float


class RawPaymentsDoc(TypedDict, total=False):
    settings: RawPaymentSettings
    payments: list[RawPayment]


# ------------------------------------------------------------------ the plan: GanttDataShape (design-system/index.d.ts)

ItemType = Literal["epic", "story", "task", "bug", "subtask"]
JiraStatus = Literal["To Do", "In Progress", "In Review", "Blocked", "Done", "Canceled"]
StatusCat = Literal["todo", "progress", "done"]

DateChange = TypedDict(
    "DateChange",
    {
        "field": Literal["start", "due"],
        "from": str | None,
        "to": str | None,
        "by": str | None,
        "at": str | None,
    },
)


class GanttItem(TypedDict):
    key: str
    type: ItemType
    title: str
    project: str | None
    parent: str | None
    epic: str | None
    start: str | None
    due: str | None
    status: JiraStatus
    cat: StatusCat
    assignee: str | None
    estimate: float | None
    spent: float | None
    blocks: list[str]
    created: str | None
    closed: str | None
    history: list[DateChange]
    labels: list[str]
    loe: NotRequired[bool]
    invoice: NotRequired[bool]
    blockedSince: NotRequired[str]
    blockedNote: NotRequired[str]


class GanttPerson(TypedDict):
    id: str
    name: str
    short: str
    norm: int


# `hours`: an absence inside one day (a doctor's appointment, half a day off) and how many of the person's hours it
# takes; None for whole days.
TimeOffEntry = TypedDict("TimeOffEntry", {"person": str, "from": str, "to": str, "note": str, "hours": float | None})


class GanttProject(TypedDict):
    id: str
    name: str
    priority: int
    team: list[str]


class GanttInvoice(TypedDict):
    number: str
    date: str
    amount: float


RateSource = Literal["nbu", "manual"]
PaymentAction = Literal["receipt.add", "receipt.edit", "receipt.delete"]
PaymentTrigger = Literal["before", "after"]


class GanttReceipt(TypedDict):
    date: str
    amount: float
    invoice: NotRequired[str | None]
    rate: NotRequired[float | None]
    rateSource: NotRequired[RateSource]


class LogEntry[A: str](TypedDict):
    """One change to a payment or a procurement: when, who, what, in words, and why."""

    at: str
    by: str
    action: A
    summary: str
    comment: str


class Change[A: str](TypedDict):
    """What a form sends with a change to a payment or a procurement (index.d.ts PaymentChange, CostChange)."""

    action: A
    by: str
    comment: str
    summary: str


type PaymentLogEntry = LogEntry[PaymentAction]
type PaymentChange = Change[PaymentAction]


class GanttPayment(TypedDict):
    id: str
    project: str
    title: str
    epic: str | None
    task: str | None
    amount: float
    currency: str
    dueByContract: str
    termsDays: int
    invoices: list[GanttInvoice]
    received: list[GanttReceipt]
    trigger: NotRequired[PaymentTrigger]
    log: NotRequired[list[PaymentLogEntry]]


CostKind = Literal["tool", "contractor", "other", "fee"]
CostBilling = Literal["month", "year", "once"]
CostAction = Literal["cost.add", "cost.edit", "cost.delete"]


type CostLogEntry = LogEntry[CostAction]
type CostChange = Change[CostAction]


# A procurement or a referral fee (index.d.ts GanttCost); `from` is a keyword, hence the functional form.
# `id` None: a new one, its id given by the server. `payments`: a fee only, the client payments it was paid for.
GanttCost = TypedDict(
    "GanttCost",
    {
        "id": str | None,
        "kind": CostKind,
        "title": str,
        "vendor": str,
        "project": str | None,
        "payments": NotRequired[list[str]],
        "rate": NotRequired[float | None],
        "rateSource": NotRequired[RateSource],
        "amount": float,
        "currency": str,
        "billing": CostBilling,
        "from": str,
        "to": str | None,
        "seats": int | None,
        "owner": str | None,
        "note": str,
        "log": list[CostLogEntry],
    },
)


class GanttFinance(TypedDict):
    reporting: str
    rates: dict[str, float]
    paidShare: float


class Worklog(TypedDict):
    """Hours logged in Jira, one entry per worklog (index.d.ts GanttDataShape.worklogs): the People view's past
    weeks and earned value's actual hours."""

    person: str
    date: str
    hours: float
    key: str


class UnplacedPayment(TypedDict):
    """A receivable the chart cannot place (index.d.ts UnplacedPayment): no Jira project, or no date at all."""

    id: str
    label: str
    title: str
    amount: float
    currency: str
    dueByContract: str | None
    received: list[GanttReceipt]
    reason: Literal["noProject", "noDate"]


class GanttPlan(TypedDict):
    today: str
    asOf: str
    historyStart: str
    jiraBase: str
    people: list[GanttPerson]
    timeOff: list[TimeOffEntry]
    projects: list[GanttProject]
    items: list[GanttItem]
    worklogs: list[Worklog]
    paymentsAsOf: NotRequired[str]
    payments: NotRequired[list[GanttPayment]]
    unplaced: NotRequired[list[UnplacedPayment]]
    finance: NotRequired[GanttFinance]
    costs: NotRequired[list[GanttCost]]


type SettingValue = str | int | float | bool | None | list[SettingValue] | dict[str, SettingValue]
Settings = dict[str, SettingValue]
"""The shared settings as the design system keeps them (GanttSettings.shared of GanttSettingsShape): switches, lists
of ids, priorities and each person's hours and rate. Their meaning and bounds are the design system's
(GanttSettings.clamp); the server keeps the document as given, within a size limit. One set for everyone who opens
the chart; the language and the theme stay in each viewer's browser."""


# ------------------------------------------------------------------ payments as our database keeps them


class StoredPayment(TypedDict):
    """A payment in our database: the chart's GanttPayment, plus what could not yet be placed.

    `project` is the chart's project id, or None when no Jira project matched at import (`label` keeps the name it
    was filed under, so the PM can fix it). `epic` and `task` are kept as entered, whether or not Jira has them.
    """

    id: str
    project: str | None
    label: str
    title: str
    epic: str | None
    task: str | None
    amount: float
    currency: str
    dueByContract: str | None  # None: no date by contract and no invoice date (listed as not on the chart)
    termsDays: int
    trigger: PaymentTrigger
    invoices: list[GanttInvoice]
    received: list[GanttReceipt]
    log: list[PaymentLogEntry]


class StoredFinance(TypedDict):
    reporting: str
    rates: dict[str, float]
    paidShare: float
    since: str  # when the payments were imported, «2026-12-03T22:40»
