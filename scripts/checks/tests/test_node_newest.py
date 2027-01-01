# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The Node named by hand is compared with nodejs.org's list before every release: a newer one of its line is told, a
newer one that mends security holds the release, and a list that cannot be read holds nothing."""

from __future__ import annotations

import subprocess

import node_release
import pytest
import release_merge
from parsing import Json, Unparsed
from program_run import Runner
from site_fakes import Wire, written

LIST: list[Json] = [
    {"version": "v26.9.0", "date": "2026-09-16", "security": False},
    {"version": "v26.13.1", "date": "2026-11-10", "security": True},
    {"version": "v27.0.0-alpha.0.6.0", "date": "2026-12-29", "security": False},
    {"version": "v27.1.0", "date": "2026-12-29", "security": True},
    {"version": "v26.15.1", "date": "2026-12-17", "security": False},
    {"version": "v26.16.0", "date": "2026-12-28", "security": False},
    {"version": "v26.15.0", "date": "2026-12-09", "security": True},
    {"version": "v26.14.0", "date": "2026-11-30", "security": False},
    {"version": "v24.20.0", "date": "2026-12-29", "security": True},
]
ASKED = ["api", "-H", "Accept: application/vnd.github.raw+json"]
WHERE = "repos/{owner}/{repo}/contents/.node-version?ref=release-please--branches--main"
GOES_ON = "; the release goes on"


def gh_with(named: str, failure: str = "") -> Runner:
    """`gh` that reads the release's own `.node-version`, or fails to in these words."""

    def gh(args: list[str]) -> subprocess.CompletedProcess[str]:
        assert args == [*ASKED, WHERE]
        return subprocess.CompletedProcess(args, 1 if failure else 0, named, failure)

    return gh


def test_the_newest_of_its_line_is_told_of_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    assert node_release.holds_release(gh_with("26.16.0\n"), lambda: LIST) is False
    assert capsys.readouterr() == ("", "")


def test_a_newer_release_of_the_line_is_told_and_the_release_goes_on(capsys: pytest.CaptureFixture[str]) -> None:
    assert node_release.holds_release(gh_with("26.15.1\n"), lambda: LIST) is False
    assert capsys.readouterr() == ("Node 26.15.1 (.node-version) is not the newest of its line: 26.16.0 is out.\n", "")


@pytest.mark.parametrize(("named", "mending"), [("26.14.0", "26.15.0"), ("26.9.0", "26.15.0, 26.13.1")])
def test_a_newer_one_that_mends_security_holds_the_release(
    named: str, mending: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert node_release.holds_release(gh_with(f"{named}\n"), lambda: LIST) is True
    why = f"Node {named} (.node-version) is not the newest of its line: 26.16.0 is out, and security is mended in {mending}"
    raised = (
        "raise .node-version and the image's FROM lines, push, and run this again once release-please has taken them"
    )
    assert capsys.readouterr() == ("", f"release: not released: {why}; {raised}.\n")


@pytest.mark.parametrize(
    ("listed", "why"),
    [
        (Unparsed("TimeoutError: timed out"), "TimeoutError: timed out"),
        ([], "it does not list 26.15.1"),
        ({"message": "moved"}, "it does not list 26.15.1"),
        (None, "it does not list 26.15.1"),
        ([{"version": "v26.15.1"}, {"version": "v26.16.0", "security": True}], "it does not list 26.15.1"),
        (["v26.15.1", {"version": 26, "security": True}], "it does not list 26.15.1"),
    ],
    ids=["not read", "empty", "no list", "null", "no word of security", "other rows"],
)
def test_a_list_that_cannot_be_read_is_told_and_holds_nothing(
    listed: Json | Unparsed, why: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert node_release.holds_release(gh_with("26.15.1\n"), lambda: listed) is False
    told = f"release: not known whether its Node is the newest of its line: nodejs.org's list: {why}{GOES_ON}.\n"
    assert capsys.readouterr() == ("", told)


def test_with_no_release_open_nothing_is_compared(capsys: pytest.CaptureFixture[str]) -> None:
    def unread() -> Json:
        raise AssertionError("the list was read for no release")

    assert node_release.holds_release(gh_with("", "gh: Not Found (HTTP 404)"), unread) is False
    assert capsys.readouterr() == ("", "")


@pytest.mark.parametrize(("read", "why"), [(("", "HTTP 502"), "HTTP 502"), (("26\n", ""), "it names «26»")])
def test_a_release_whose_node_cannot_be_read_is_told_of(
    read: tuple[str, str], why: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert node_release.holds_release(gh_with(*read), lambda: LIST) is False
    told = f"release: not known whether its Node is the newest of its line: .node-version on GitHub: {why}{GOES_ON}.\n"
    assert capsys.readouterr() == ("", told)


@pytest.mark.parametrize(
    ("answer", "read"),
    [
        (written(200, '[{"version": "v26.15.1", "security": false}]'), [{"version": "v26.15.1", "security": False}]),
        (written(503, "busy"), Unparsed("it answered 503")),
        (written(302, ""), Unparsed("it answered 302")),
        (written(200, "<html>"), Unparsed("not JSON: Expecting value at 0")),
        (written(200, b"\xff"), Unparsed("not UTF-8: invalid start byte")),
        (TimeoutError("timed out"), Unparsed("TimeoutError: timed out")),
        (b"no answer\r\n\r\n", Unparsed("BadStatusLine: no answer")),
    ],
    ids=["the list", "busy", "elsewhere", "a page", "no text", "silent", "no protocol"],
)
def test_nodejs_org_s_list_is_read_once_or_said_why_not(
    answer: bytes | Exception, read: Json | Unparsed, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[Wire] = []

    def connect(host: str, timeout: int) -> Wire:
        assert (host, timeout) == ("nodejs.org", 30)
        asked.append(Wire(host, answer))
        return asked[-1]

    monkeypatch.setattr(node_release, "HTTPSConnection", connect)
    assert node_release.index() == read
    is_sent = asked[0].sent.startswith(b"GET /dist/index.json HTTP/1.1\r\nHost: nodejs.org\r\n")
    assert (len(asked), is_sent) == (1, isinstance(answer, bytes))


def test_the_release_command_stops_before_it_reads_the_release(monkeypatch: pytest.MonkeyPatch) -> None:
    def command(call: list[str]) -> subprocess.CompletedProcess[str]:
        return gh_with("26.9.0\n")(call[1:])

    monkeypatch.setattr(node_release, "index", lambda: LIST)
    monkeypatch.setattr(release_merge, "command", command)
    assert release_merge.main() == 1
