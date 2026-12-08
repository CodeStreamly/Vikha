"""Jira pulled into the cache, the Confluence priorities table. The network is a fake: no real call is made."""

from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
import requests

from gantt.infrastructure.atlassian import (
    Atlassian,
    ConfluencePriorities,
    JiraApi,
    JiraCache,
    JiraMirror,
    Params,
    parse_priorities,
)
from vekhacommon.jira import RawUser
from vekhatest.http import response


class FakeJira:
    """Jira with two items; CR-2 changes between pulls, CR-1 is deleted on the second."""

    def __init__(self) -> None:
        self.round = 1
        self.fetched: list[str] = []

    def post(self, url: str, *, json: dict[str, object] | None = None, timeout: float = 0) -> requests.Response:
        issues = [{"key": "CR-1", "fields": {"updated": "a"}}] if self.round == 1 else []
        issues.append({"key": "CR-2", "fields": {"updated": f"u{self.round}"}})
        return response({"issues": issues, "isLast": True})

    def get(self, url: str, *, params: Params | None = None, timeout: float = 0) -> requests.Response:
        key = url.rsplit("/", 1)[1]
        self.fetched.append(key)
        return response({"key": key, "fields": {"summary": key}, "changelog": {"histories": [], "total": 0}})


class LoggedJira(FakeJira):
    """CR-2 has time spent and three worklogs, answered two to a page."""

    def get(self, url: str, *, params: Params | None = None, timeout: float = 0) -> requests.Response:
        if url.endswith("/worklog"):
            start = int((params or {}).get("startAt", 0))
            logs = [
                {
                    "author": {"accountId": "dev-1"},
                    "started": f"2026-12-0{n}T10:00:00.000+0200",
                    "timeSpentSeconds": 3600,
                }
                for n in (1, 2, 3)
            ]
            self.fetched.append(f"worklog@{start}")
            return response({"worklogs": logs[start : start + 2], "startAt": start, "total": 3})
        key = url.rsplit("/", 1)[1]
        self.fetched.append(key)
        fields: dict[str, object] = {"summary": key, "timespent": 10800 if key == "CR-2" else None}
        return response({"key": key, "fields": fields, "changelog": {"histories": [], "total": 0}})


def test_worklogs_come_with_an_item_that_has_time_spent() -> None:
    fake = LoggedJira()
    api = JiraApi("https://x", fake, "CR")
    assert len(api.item("CR-2").get("worklogs", [])) == 3
    assert api.item("CR-1").get("worklogs") == []
    assert fake.fetched == ["CR-2", "worklog@0", "worklog@2", "CR-1"]


# 1: before worklogs were kept; 2: kept worklogs, dropped the users' accountType
@pytest.mark.parametrize("old_schema", [1, 2])
def test_a_cache_of_an_older_schema_is_fetched_again_once(tmp_path: Path, old_schema: int) -> None:
    fake = FakeJira()
    cache = JiraCache(tmp_path)
    mirror = JiraMirror(JiraApi("https://x", fake, "CR"), cache, ZoneInfo("Europe/Kyiv"))
    mirror.pull()
    cache.write_state({**cache.state(), "schema": old_schema})  # as an older chart left it
    fake.fetched = []
    mirror.pull()
    assert sorted(fake.fetched) == ["CR-1", "CR-2"]
    fake.fetched = []
    mirror.pull()
    assert fake.fetched == []


def test_the_cache_keeps_a_users_account_type(tmp_path: Path) -> None:
    cache = JiraCache(tmp_path)
    bot: RawUser = {"accountId": "bot-1", "displayName": "Automation for Jira", "accountType": "app"}
    cache.save(
        {
            "key": "CR-9",
            "fields": {"summary": "x"},
            "changelog": {"histories": [{"created": "2026-12-01T10:00:00.000+0200", "author": bot, "items": []}]},
        }
    )
    assert cache.items()[0]["changelog"]["histories"][0]["author"] == bot


def test_pull_fetches_only_what_changed(tmp_path: Path) -> None:
    fake = FakeJira()
    mirror = JiraMirror(JiraApi("https://x", fake, "CR"), JiraCache(tmp_path), ZoneInfo("Europe/Kyiv"))
    mirror.pull()
    assert sorted(fake.fetched) == ["CR-1", "CR-2"]
    fake.round, fake.fetched = 2, []
    mirror.pull()
    assert fake.fetched == ["CR-2"]
    assert [i["key"] for i in mirror.items()] == ["CR-2"]
    assert len(mirror.pulled_at()) == 16


def test_an_answer_of_the_wrong_shape_fails_at_the_boundary(tmp_path: Path) -> None:
    class Broken(FakeJira):
        def get(self, url: str, *, params: Params | None = None, timeout: float = 0) -> requests.Response:
            return response({"key": "CR-9", "fields": {"summary": 42}})

    with pytest.raises(ValueError, match="summary"):
        JiraApi("https://x", Broken(), "CR").item("CR-9")


def test_priorities_table() -> None:
    html = (
        "<table><tbody><tr><th><p>Project</p></th><th><p>Priority</p></th></tr>"
        "<tr><td><p>Acme &mdash; Website</p></td><td><p>9</p></td></tr>"
        "<tr><td><p>Zeta</p></td><td><p>1 ❓ (confirm)</p></td></tr>"
        "<tr><td><p>Unset</p></td><td><p>❓ not set yet</p></td></tr></tbody></table>"
    )
    assert parse_priorities(html) == {"Acme — Website": 9, "Zeta": 1}


class PagedJira(FakeJira):
    """Jira whose search answers in two pages and whose CR-7 has more history than one answer holds."""

    def post(self, url: str, *, json: dict[str, object] | None = None, timeout: float = 0) -> requests.Response:
        if json is not None and json.get("nextPageToken") == "p2":
            return response({"issues": [{"key": "CR-2", "fields": {"updated": "b"}}], "isLast": True})
        return response({"issues": [{"key": "CR-1", "fields": {"updated": "a"}}], "nextPageToken": "p2"})

    def get(self, url: str, *, params: Params | None = None, timeout: float = 0) -> requests.Response:
        self.fetched.append(url)
        history = {"created": "2026-11-01T10:00:00.000+0200", "items": []}
        if url.endswith("/changelog"):
            start = int((params or {}).get("startAt", 0))
            return response({"values": [history], "total": 2, "isLast": start >= 1})
        return response({"key": "CR-7", "fields": {"summary": "S"}, "changelog": {"histories": [history], "total": 2}})


def test_the_index_follows_every_page() -> None:
    assert JiraApi("https://x", PagedJira(), "CR").index() == {"CR-1": "a", "CR-2": "b"}


def test_a_long_history_is_read_page_by_page() -> None:
    fake = PagedJira()
    item = JiraApi("https://x", fake, "CR").item("CR-7")
    assert len(item["changelog"]["histories"]) == 2
    assert [u.rsplit("/", 1)[1] for u in fake.fetched] == ["CR-7", "changelog", "changelog"]


class ConfluencePage(FakeJira):
    def get(self, url: str, *, params: Params | None = None, timeout: float = 0) -> requests.Response:
        self.fetched.append(url)
        table = "<table><tr><td>Acme</td><td>7</td></tr></table>"
        return response({"body": {"storage": {"value": table}}})


def test_priorities_are_read_from_the_page() -> None:
    fake = ConfluencePage()
    assert ConfluencePriorities("https://x", fake, page="42").read() == {"Acme": 7}
    assert fake.fetched == ["https://x/wiki/api/v2/pages/42"]


def test_the_session_signs_in_and_asks_for_json() -> None:
    s = Atlassian("https://x", "me@x", "token").session()
    assert s.auth == ("me@x", "token") and s.headers["Accept"] == "application/json"
