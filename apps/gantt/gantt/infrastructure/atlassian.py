"""Jira and Confluence, read only: nothing here writes to either.

- Jira (the workspace's project, JIRA_PROJECT): every item whose «updated» stamp changed since the last pull,
  with its whole change history, kept in the cache folder one JSON file per item, so a pull after the first takes
  a few seconds.
- Confluence, the workspace's priorities page (PRIORITIES_PAGE_ID): its table, project name -> priority (the
  leading number; «❓» = not set).

Every answer is validated (gantt.infrastructure.parse) before it is used or cached. Credentials: one Atlassian
account (email + API token) for both, given by the composition root (gantt.main), never read from the repository.
"""

from __future__ import annotations

import re
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from html import unescape
from pathlib import Path
from typing import Protocol, TypedDict
from zoneinfo import ZoneInfo

import requests
from pydantic import TypeAdapter

from gantt.domain.plan import JIRA_FIELDS
from gantt.domain.types import RawHistory, RawItem
from gantt.infrastructure import parse
from vekhacommon.http import HTTP_TIMEOUT, with_retries
from vekhacommon.jira import RawWorklog, all_worklogs

WORKERS = 6
CACHE_SCHEMA = 3  # 2: items carry their worklogs; 3: users carry accountType (app accounts are not people)
Params = dict[str, str | int]


class CacheState(TypedDict, total=False):
    asOf: str
    updated: dict[str, str]
    fetched: int
    removed: int
    schema: int


STATE = TypeAdapter(CacheState)


class HttpSession(Protocol):
    """The part of requests.Session used here (tests give a fake)."""

    def get(self, url: str, *, params: Params | None = ..., timeout: float = ...) -> requests.Response: ...

    def post(self, url: str, *, json: dict[str, object] | None = ..., timeout: float = ...) -> requests.Response: ...


@dataclass(frozen=True)
class Atlassian:
    site: str
    email: str
    token: str

    def session(self) -> requests.Session:
        s = requests.Session()
        s.auth = (self.email, self.token)
        s.headers["Accept"] = "application/json"
        return s


def _body(r: requests.Response) -> bytes:
    r.raise_for_status()
    return r.content


class JiraCache:
    """Jira project CR on disk: <cache>/items/<KEY>.json (validated) and <cache>/state.json."""

    def __init__(self, folder: Path) -> None:
        self.items_dir = folder / "items"
        self.state_file = folder / "state.json"
        self.items_dir.mkdir(parents=True, exist_ok=True)

    def state(self) -> CacheState:
        return STATE.validate_json(self.state_file.read_bytes(), strict=True) if self.state_file.exists() else {}

    def items(self) -> list[RawItem]:
        return [parse.item(p.read_bytes()) for p in sorted(self.items_dir.glob("*.json"))]

    def save(self, raw: RawItem) -> None:
        tmp = self.items_dir / f".{raw['key']}.tmp"
        tmp.write_bytes(parse.item_json(raw))
        tmp.replace(self.items_dir / f"{raw['key']}.json")

    def drop(self, key: str) -> None:
        (self.items_dir / f"{key}.json").unlink(missing_ok=True)

    def write_state(self, state: CacheState) -> None:
        tmp = self.state_file.with_suffix(".tmp")
        tmp.write_bytes(STATE.dump_json(state, indent=1))
        tmp.replace(self.state_file)


class JiraApi:
    """Jira Cloud REST v3, read only."""

    def __init__(self, site: str, session: HttpSession, project: str) -> None:
        self.site, self.s, self.project = site, session, project

    def _get(self, path: str, params: Params | None = None) -> bytes:
        return _body(
            with_retries(lambda: self.s.get(self.site + path, params=params, timeout=HTTP_TIMEOUT), f"Jira {path}")
        )

    def _post(self, path: str, body: dict[str, object]) -> bytes:
        return _body(
            with_retries(lambda: self.s.post(self.site + path, json=body, timeout=HTTP_TIMEOUT), f"Jira {path}")
        )

    def index(self) -> dict[str, str]:
        """key -> «updated» for every item of the project."""
        out: dict[str, str] = {}
        token: str | None = None
        while True:
            body: dict[str, object] = {
                "jql": f"project = {self.project} ORDER BY key ASC",
                "maxResults": 500,
                "fields": ["updated"],
            }
            if token:
                body["nextPageToken"] = token
            page = parse.SEARCH_PAGE.validate_json(self._post("/rest/api/3/search/jql", body), strict=True)
            out.update({it["key"]: it["fields"].get("updated", "") for it in page.get("issues", [])})
            token = page.get("nextPageToken")
            if not token or page.get("isLast"):
                return out

    def _changelog(self, key: str) -> list[RawHistory]:
        histories: list[RawHistory] = []
        start = 0
        while True:
            page = parse.CHANGELOG_PAGE.validate_json(
                self._get(f"/rest/api/3/issue/{key}/changelog", {"startAt": start, "maxResults": 100}), strict=True
            )
            values = page.get("values", [])
            histories += values
            start += len(values)
            if not values or page.get("isLast", start >= page.get("total", 0)):
                return histories

    def _worklogs(self, key: str) -> list[RawWorklog]:
        """Every worklog of the item (Jira returns them oldest first, in pages)."""
        return all_worklogs(
            key, lambda path, params: parse.WORKLOG_PAGE.validate_json(self._get(path, params), strict=True), 1000
        )

    def item(self, key: str) -> RawItem:
        """The item with the fields the chart reads, its whole change history and its worklogs."""
        raw = parse.item(
            self._get(f"/rest/api/3/issue/{key}", {"fields": ",".join(JIRA_FIELDS), "expand": "changelog"})
        )
        changelog = raw.get("changelog", {})
        histories = changelog.get("histories", [])
        if changelog.get("total", 0) > len(histories):
            histories = self._changelog(key)
        worklogs = self._worklogs(key) if raw.get("fields", {}).get("timespent") else []
        return {
            "key": raw["key"],
            "fields": raw.get("fields", {}),
            "changelog": {"histories": histories},
            "worklogs": worklogs,
        }


class CachedItems:
    """What the chart reads from the cache on disk, whether or not it can pull from Jira."""

    def __init__(self, cache: JiraCache) -> None:
        self.cache = cache

    def items(self) -> list[RawItem]:
        return self.cache.items()

    def pulled_at(self) -> str:
        return self.cache.state().get("asOf", "")


class JiraMirror(CachedItems):
    """The chart's copy of Jira CR (application.ports.JiraItems): the API plus the cache on disk."""

    def __init__(self, api: JiraApi, cache: JiraCache, tz: ZoneInfo) -> None:
        super().__init__(cache)
        self.api, self.tz = api, tz

    def pull(self) -> None:
        index = self.api.index()
        state = self.cache.state()
        # a cache of an older schema (no worklogs, no accountType, no «schema» at all) is fetched again in full, once
        known = state.get("updated", {}) if state.get("schema") == CACHE_SCHEMA else {}
        changed = [k for k, u in index.items() if known.get(k) != u]
        with ThreadPoolExecutor(WORKERS) as pool:
            for raw in pool.map(self.api.item, changed):
                self.cache.save(raw)
        removed = [k for k in known if k not in index]
        for k in removed:
            self.cache.drop(k)
        self.cache.write_state(
            {
                "asOf": datetime.now(self.tz).strftime("%Y-%m-%dT%H:%M"),
                "updated": index,
                "fetched": len(changed),
                "removed": len(removed),
                "schema": CACHE_SCHEMA,
            }
        )
        print(f"Jira pulled: {len(index)} items, {len(changed)} fetched, {len(removed)} removed", file=sys.stderr)


class ConfluenceStorage(TypedDict, total=False):
    value: str  # the page body in storage format (XHTML)


class ConfluenceBody(TypedDict, total=False):
    storage: ConfluenceStorage


class ConfluencePage(TypedDict, total=False):
    """A page of Confluence's REST API v2, as far as the priorities table is read."""

    body: ConfluenceBody


CONFLUENCE_PAGE = TypeAdapter(ConfluencePage)


def parse_priorities(storage_html: str) -> dict[str, int]:
    """Rows of the page's table: the first cell is the project, the second starts with its priority."""
    out: dict[str, int] = {}
    for row in re.finditer(r"<tr[^>]*>(.*?)</tr>", storage_html, re.DOTALL):
        cells = [
            unescape(re.sub(r"<[^>]+>", "", c.group(1))).strip()
            for c in re.finditer(r"<t[dh][^>]*>(.*?)</t[dh]>", row.group(1), re.DOTALL)
        ]
        if len(cells) >= 2:
            m = re.match(r"\s*(\d+)", cells[1])
            if m:
                out[cells[0]] = int(m.group(1))
    return out


@dataclass(frozen=True)
class ConfluencePriorities:
    """The Confluence page that ranks the projects (application.ports.Priorities)."""

    site: str
    s: HttpSession
    page: str

    def read(self) -> dict[str, int]:
        body = _body(
            with_retries(
                lambda: self.s.get(
                    f"{self.site}/wiki/api/v2/pages/{self.page}",
                    params={"body-format": "storage"},
                    timeout=HTTP_TIMEOUT,
                ),
                "Confluence priorities",
            )
        )
        page = CONFLUENCE_PAGE.validate_json(body, strict=True)
        return parse_priorities(page.get("body", {}).get("storage", {}).get("value", ""))
