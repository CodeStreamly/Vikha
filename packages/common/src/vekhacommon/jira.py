"""The small shapes Jira Cloud's REST API v3 uses inside every issue, shared by the apps that read Jira.

The typed shapes and the reading every app does alike, no I/O. Each app validates whole answers against its
own issue shape built from these (pydantic at its boundary).
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import NotRequired, TypedDict


class RawName(TypedDict):
    """An issue type, a link type or anything else Jira names: `{"name": "Story"}`."""

    name: str


class RawStatusCategory(TypedDict):
    """«To Do», «In Progress» or «Done» by key: `new`, `indeterminate`, `done`."""

    key: str


class RawStatus(TypedDict, total=False):
    name: str
    statusCategory: RawStatusCategory


class RawKey(TypedDict):
    """A reference to another issue: `{"key": "CR-68"}`."""

    key: str


class RawOption(TypedDict, total=False):
    """The value of a select field, such as «Project»."""

    value: str


class RawUser(TypedDict, total=False):
    accountId: str
    displayName: str
    accountType: str  # «atlassian» for a person, «app» for a bot such as Automation for Jira


class RawStatusOnly(TypedDict):
    statusCategory: RawStatusCategory


class RawLinkedFields(TypedDict, total=False):
    status: RawStatusOnly


class RawLinkedIssue(TypedDict):
    """The issue at the other end of a link, with its status."""

    key: str
    fields: NotRequired[RawLinkedFields]


class RawLinkType(TypedDict, total=False):
    name: str
    inward: str   # as the linked-to issue reads it: «is blocked by»
    outward: str  # as the linking issue reads it: «blocks»


class RawLink(TypedDict, total=False):
    """An issue link; exactly one of `inwardIssue` and `outwardIssue` is present."""

    type: RawLinkType
    inwardIssue: RawLinkedIssue
    outwardIssue: RawLinkedIssue


class AdfAttrs(TypedDict, total=False):
    """Attributes of an ADF node; a mention keeps the mentioned person's account id in `id`."""

    id: str


class AdfNode(TypedDict, total=False):
    """A node of an Atlassian Document Format body (a comment)."""

    type: str
    text: str
    attrs: AdfAttrs
    content: list[AdfNode]


class RawComment(TypedDict, total=False):
    created: str
    author: RawUser
    body: AdfNode | str


class RawComments(TypedDict, total=False):
    comments: list[RawComment]


class RawFields(TypedDict, total=False):
    """The fields of an issue both apps read; each app extends it with the ones only it reads."""

    summary: str
    issuetype: RawName
    status: RawStatus
    assignee: RawUser | None
    updated: str
    duedate: str | None
    parent: RawKey | None
    issuelinks: list[RawLink]
    comment: RawComments


DAY = 10  # «YYYY-MM-DD» at the start of a Jira date or timestamp


def mentions(body: AdfNode | str | None) -> list[str]:
    """Account ids of the people @-mentioned in an ADF body, in order, each once; none in a plain-text body."""
    out: list[str] = []
    stack = [body] if isinstance(body, dict) else []
    while stack:
        node = stack.pop()
        who = node.get("attrs", {}).get("id")
        if node.get("type") == "mention" and who and who not in out:
            out.append(who)
        stack.extend(reversed(node.get("content", [])))
    return out


def day(stamp: str | None) -> str | None:
    """«YYYY-MM-DD» of a Jira date or timestamp; None when there is none."""
    return stamp[:DAY] if stamp is not None and len(stamp) >= DAY else None


@dataclass(frozen=True)
class Basics:
    """What every app reads from an issue the same way; "" where Jira sent nothing."""

    summary: str
    type_name: str
    status_name: str
    category: str               # new | indeterminate | done
    assignee: str | None        # account id
    parent: str | None          # key
    due: str | None             # «YYYY-MM-DD»
    updated: str | None         # «YYYY-MM-DD»


def basics(fields: RawFields) -> Basics:
    status = fields.get("status", {})
    assignee, parent = fields.get("assignee"), fields.get("parent")
    return Basics(
        summary=fields.get("summary", ""),
        type_name=fields.get("issuetype", {"name": ""})["name"],
        status_name=status.get("name", ""),
        category=status.get("statusCategory", {"key": ""})["key"],
        assignee=assignee.get("accountId") if assignee else None,
        parent=parent["key"] if parent else None,
        due=day(fields.get("duedate")),
        updated=day(fields.get("updated")),
    )


def all_pages[T](page: Callable[[int], tuple[list[T], int]]) -> list[T]:
    """Every entry of a list Jira answers in pages by `startAt` (worklogs, for one): `page(start)` gives the entries
    from `start` on and the total. Stops at the total, or at an empty page whatever the total says."""
    out: list[T] = []
    while True:
        entries, total = page(len(out))
        out += entries
        if not entries or len(out) >= total:
            return out


class RawWorklog(TypedDict, total=False):
    """A worklog (GET /rest/api/3/issue/<key>/worklog): who, when (the logger's own time), how long."""

    author: RawUser
    started: str  # «2026-12-01T10:00:00.000+0200»
    timeSpentSeconds: int


class RawWorklogPage(TypedDict, total=False):
    worklogs: list[RawWorklog]
    total: int


type WorklogReader = Callable[[str, dict[str, str | int]], RawWorklogPage]


def all_worklogs(issue: str, read: WorklogReader, size: int) -> list[RawWorklog]:
    """Every worklog of an issue, oldest first. `read(path, params)` is the app's GET, validated into the page."""
    def page(start: int) -> tuple[list[RawWorklog], int]:
        params: dict[str, str | int] = {"startAt": start, "maxResults": size}
        answer = read(f"/rest/api/3/issue/{issue}/worklog", params)
        return answer.get("worklogs", []), answer.get("total", 0)

    return all_pages(page)
