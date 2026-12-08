"""The plan GanttApp draws (`GanttDataShape` in the design system's index.d.ts), built from raw Jira items. Pure.

Jira conventions the chart depends on (the design system's TSDoc of src/data/ganttData.js):

- Milestone: an Epic. The «<Project> — LOE» epic is a lane with no dates, never a milestone.
- Project of an item: the field «Project» (customfield_10044); a sub-task takes its parent's.
- Start and due: customfield_10015 and duedate.
- Hours: sub-tasks only, the original estimate and the time spent.
- Order: the «Blocks» link, finish-to-start (an outward «blocks» link of this item).
- Blocked: the status Blocked, since the day the status became Blocked; the newest comment says why.
- Invoice task: type Task with the label `invoice`: a payment, not work.
- Date changes: the change history of duedate and the start date.
- Hours logged: every worklog of the last 26 weeks, by its author, on the day it started (the author's own day).

Nothing here reads the network, the disk or the clock: the caller passes the items, the other sources and
«today», so the same input always gives the same plan (tests/test_plan.py).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from gantt.domain.team import Team
from gantt.domain.types import (
    DateChange,
    GanttItem,
    GanttPerson,
    GanttPlan,
    GanttProject,
    ItemType,
    JiraStatus,
    RawFields,
    RawHistory,
    RawItem,
    StatusCat,
    TimeOffEntry,
    Worklog,
)
from vekhacommon.jira import AdfNode, Basics, basics, day
from vekhacommon.timeoff import TimeOff, is_for

F_PROJECT = "customfield_10044"
F_START = "customfield_10015"
JIRA_FIELDS = [
    "summary",
    "issuetype",
    "status",
    "parent",
    F_PROJECT,
    F_START,
    "duedate",
    "assignee",
    "labels",
    "issuelinks",
    "created",
    "resolutiondate",
    "timeoriginalestimate",
    "timespent",
    "comment",
    "updated",
]

TYPES: dict[str, ItemType] = {
    "Epic": "epic",
    "Story": "story",
    "Task": "task",
    "Bug": "bug",
    "Sub-task": "subtask",
    "Subtask": "subtask",
}
# Jira status -> the chart's JiraStatus. Our review steps (Ready For QA, In Testing) are the chart's «In Review».
STATUSES: dict[str, JiraStatus] = {
    "To Do": "To Do",
    "In Progress": "In Progress",
    "Ready For QA": "In Review",
    "In Testing": "In Review",
    "In Review": "In Review",
    "Blocked": "Blocked",
    "Done": "Done",
    "Canceled": "Canceled",
    "Cancelled": "Canceled",
}
CATEGORY_STATUS: dict[str, JiraStatus] = {"indeterminate": "In Progress", "done": "Done"}
CATEGORIES: dict[str, StatusCat] = {"new": "todo", "indeterminate": "progress", "done": "done"}
DATE_FIELDS: dict[str, Literal["start", "due"]] = {"duedate": "due", F_START: "start", "Start date": "start"}
LOE_MARK = re.compile(r"\s[—-]\s*LOE\s*$")
BLOCK_LISTS = ("doc", "bulletList", "orderedList")
DEFAULT_NORM = 40
HUMAN = "atlassian"  # Jira's accountType of a person; «app» is a bot, «customer» a service-desk customer


@dataclass(frozen=True)
class Sources:
    """Everything a plan is built from, read by the caller."""

    items: list[RawItem]  # raw Jira items: {key, fields, changelog}
    team: Team
    time_off: list[TimeOff]  # the shared calendar's events
    priorities: dict[str, int]  # project name -> 1..10, from Confluence «Which project goes first?»
    today: date
    as_of: str  # when Jira was pulled, «2026-12-03T19:40» Kyiv
    jira_base: str = ""  # «<site>/browse/», from ATLASSIAN_SITE


def slug(name: str) -> str:
    """The project's id in the page's address: «Acme — Website» -> «acmewebsite». Letters and digits only: the
    design system reads the address with `#/<view>/<[a-z0-9]+>` (parseGanttRoute), so a «-» would lose the project."""
    return re.sub(r"[^a-z0-9]+", "", name.lower()) or "none"


def _hours(seconds: int | None) -> float | None:
    return round(seconds / 3600, 2) if seconds is not None else None


def _text(node: AdfNode | str | None) -> str:
    """Plain text of an Atlassian Document Format body (a comment)."""
    if node is None:
        return ""
    if isinstance(node, str):
        return node
    if node.get("type") == "text":
        return node.get("text", "")
    parts = [_text(c) for c in node.get("content", [])]
    sep = "\n" if node.get("type") in BLOCK_LISTS else ""
    return sep.join(p for p in parts if p).strip()


def _created(h: RawHistory) -> str:
    return h.get("created", "")


def _histories(raw: RawItem) -> list[RawHistory]:
    return sorted(raw.get("changelog", {}).get("histories", []), key=_created)


def _history(raw: RawItem) -> list[DateChange]:
    """Every change of the start or due date, oldest first."""
    out: list[DateChange] = []
    for h in _histories(raw):
        for change in h.get("items", []):
            field = DATE_FIELDS.get(change.get("fieldId", "")) or DATE_FIELDS.get(change.get("field", ""))
            if field is not None:
                out.append(
                    {
                        "field": field,
                        "from": day(change.get("from")),
                        "to": day(change.get("to")),
                        "by": h.get("author", {}).get("accountId"),
                        "at": day(h.get("created")),
                    }
                )
    return out


def _blocked_since(raw: RawItem) -> str | None:
    since = None
    for h in _histories(raw):
        for change in h.get("items", []):
            if change.get("field") == "status":
                since = day(h.get("created")) if change.get("toString") == "Blocked" else None
    return since


def _blocks(fields: RawFields) -> list[str]:
    return sorted(
        link["outwardIssue"]["key"]
        for link in fields.get("issuelinks", [])
        if link.get("type", {}).get("name") == "Blocks" and "outwardIssue" in link
    )


def _status(b: Basics) -> tuple[JiraStatus, StatusCat]:
    cat_key = b.category or "new"
    name = STATUSES.get(b.status_name, CATEGORY_STATUS.get(cat_key, "To Do"))
    return name, CATEGORIES.get(cat_key, "todo")


def _item(raw: RawItem) -> GanttItem:
    f = raw.get("fields", {})
    b = basics(f)
    status, cat = _status(b)
    kind = TYPES.get(b.type_name, "task")
    labels = sorted(f.get("labels", []))
    title = b.summary
    item: GanttItem = {
        "key": raw["key"],
        "type": kind,
        "title": title,
        "project": None,
        "parent": b.parent,
        "epic": None,
        "start": day(f.get("customfield_10015")),
        "due": b.due,
        "status": status,
        "cat": cat,
        "assignee": b.assignee,
        "estimate": _hours(f.get("timeoriginalestimate")) if kind == "subtask" else None,
        "spent": _hours(f.get("timespent")) if kind == "subtask" else None,
        "blocks": _blocks(f),
        "created": day(f.get("created")),
        "closed": day(f.get("resolutiondate")) if cat == "done" else None,
        "history": _history(raw),
        "labels": labels,
    }
    if kind == "epic" and LOE_MARK.search(title):
        item["loe"] = True
    if "invoice" in labels:
        item["invoice"] = True
    if status == "Blocked":
        since = _blocked_since(raw)
        if since:
            item["blockedSince"] = since
        comments = f.get("comment", {}).get("comments", [])
        if comments:
            item["blockedNote"] = _text(comments[-1].get("body"))
    return item


def _project_name(raw: RawItem) -> str | None:
    option = raw.get("fields", {}).get("customfield_10044")
    return option.get("value") if option else None


def _short(name: str) -> str:
    words = name.replace(".", " ").split()
    return "".join(w[0] for w in words[:2]).upper() or "?"


def _place(raws: dict[str, RawItem], items: dict[str, GanttItem]) -> dict[str, str]:
    """Give each item its project and epic, from itself or its parent chain; returns project id -> name."""

    def walk(key: str, seen: frozenset[str]) -> tuple[str | None, str | None]:
        it = items.get(key)
        if it is None or key in seen:
            return None, None
        own = _project_name(raws[key])
        if it["type"] == "epic":
            return own, key
        parent = it["parent"]
        up_project, up_epic = walk(parent, seen | {key}) if parent else (None, None)
        return own or up_project, up_epic

    names: dict[str, str] = {}
    for key, it in items.items():
        project, epic = walk(key, frozenset())
        it["project"] = slug(project) if project else None
        it["epic"] = epic if epic != key else None
        if project:
            names[slug(project)] = project
    return names


def build_plan(src: Sources) -> GanttPlan:
    """The plan without payments (payments.attach adds them) and without byKey (the page indexes)."""
    raws = {r["key"]: r for r in src.items}
    items = {k: _item(r) for k, r in raws.items()}
    names = _place(raws, items)
    for it in items.values():  # links to items outside Jira CR cannot be drawn
        it["blocks"] = [k for k in it["blocks"] if k in items]

    people = _people(src, raws)

    def by_priority(kv: tuple[str, str]) -> tuple[int, str]:
        return -src.priorities.get(kv[1], 0), kv[1]

    projects: list[GanttProject] = [
        {
            "id": pid,
            "name": name,
            "priority": src.priorities.get(name, 0),
            "team": sorted({a for it in items.values() if it["project"] == pid and (a := it["assignee"])}),
        }
        for pid, name in sorted(names.items(), key=by_priority)
    ]
    days = [d for it in items.values() for h in it["history"] if (d := h["at"])]
    days += [d for it in items.values() if (d := it["created"])]
    return {
        "today": src.today.isoformat(),
        "asOf": src.as_of,
        "historyStart": min(days) if days else src.today.isoformat(),
        "jiraBase": src.jira_base,
        "people": people,
        "timeOff": _time_off(src, people),
        "projects": projects,
        "items": sorted((it for it in items.values() if it["project"]), key=_key_order),
        "worklogs": _worklogs(src, {k for k, it in items.items() if it["project"]}),
    }


WORKLOG_WEEKS = 26


def _worklogs(src: Sources, keys: set[str]) -> list[Worklog]:
    """One entry per worklog on the plan's items since 26 weeks ago, oldest first."""
    since = (src.today - timedelta(weeks=WORKLOG_WEEKS)).isoformat()
    out: list[Worklog] = [
        {"person": who, "date": d, "hours": round(w.get("timeSpentSeconds", 0) / 3600, 2), "key": raw["key"]}
        for raw in src.items
        if raw["key"] in keys
        for w in raw.get("worklogs", [])
        if (who := w.get("author", {}).get("accountId"))
        and (d := day(w.get("started")))
        and d >= since
        and w.get("timeSpentSeconds", 0) > 0
    ]
    return sorted(out, key=_worklog_order)


def _worklog_order(w: Worklog) -> tuple[str, str, str]:
    return w["date"], w["key"], w["person"]


def _key_order(item: GanttItem) -> tuple[str, int]:
    prefix, _, num = item["key"].partition("-")
    return prefix, int(num) if num.isdigit() else 0


def _display_name(jira_name: str | None, config_name: str) -> str:
    """A team member's full name from Jira («Anna Novak»), unless Jira holds only a login («a.novak»,
    «anna»): then the name config.toml gives («Anna»)."""
    return jira_name if jira_name and " " in jira_name.strip() else config_name


def _people(src: Sources, raws: dict[str, RawItem]) -> list[GanttPerson]:
    """The team of config.toml, plus anyone else assigned in Jira or who changed an item (the Changes view names
    who moved a date); they log no hours as far as the chart knows. Only people: an app account («Automation for
    Jira», accountType «app») is no one who can record money or take work."""
    jira_names: dict[str, str] = {}
    for r in raws.values():
        users = [h.get("author", {}) for h in r.get("changelog", {}).get("histories", [])]
        users.append(r.get("fields", {}).get("assignee") or {})
        for u in users:
            if "accountId" in u and u.get("accountType", HUMAN) == HUMAN:
                jira_names[u["accountId"]] = u.get("displayName") or u["accountId"]
    out: list[GanttPerson] = []
    for m in src.team.members:
        name = _display_name(jira_names.get(m.id), m.name)
        out.append({"id": m.id, "name": name, "short": _short(name), "norm": m.week_hours})
    known = src.team.by_id()
    out += [
        {"id": pid, "name": name, "short": _short(name), "norm": DEFAULT_NORM}
        for pid, name in sorted(jira_names.items(), key=_second)
        if pid not in known
    ]
    return out


def _time_off(src: Sources, people: list[GanttPerson]) -> list[TimeOffEntry]:
    """Each calendar event belongs to the people its title names. An event whose title names nobody on the chart
    belongs to whoever created it (their config.toml `email`). An event inside one day keeps its hours, at most the
    person's working day (a fifth of their week)."""
    members = src.team.by_id()
    names = {p["id"]: members[p["id"]].names() if p["id"] in members else (p["name"],) for p in people}
    norms = {p["id"]: p["norm"] for p in people}
    creators = {m.email: m.id for m in src.team.members if m.email and m.id in norms}
    out: list[TimeOffEntry] = []
    for ev in src.time_off:
        whose = [pid for pid, ns in names.items() if is_for(ev, ns)]
        if not whose and ev.creator.lower() in creators:
            whose = [creators[ev.creator.lower()]]
        hours = [None if ev.hours is None else round(min(ev.hours, norms[pid] / 5), 2) for pid in whose]
        out += [
            {
                "person": pid,
                "from": ev.first.isoformat(),
                "to": ev.last.isoformat(),
                "note": ev.summary.strip(),
                "hours": h,
            }
            for pid, h in zip(whose, hours, strict=True)
        ]
    for p in people:
        member = members.get(p["id"])
        if member:
            out += [
                {"person": p["id"], "from": first.isoformat(), "to": last.isoformat(), "note": "Day off", "hours": None}
                for first, last in member.away
            ]
    return sorted(out, key=_off_order)


def _second(kv: tuple[str, str]) -> str:
    return kv[1]


def _off_order(t: TimeOffEntry) -> tuple[str, str]:
    return t["from"], t["person"]
