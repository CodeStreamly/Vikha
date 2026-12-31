# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The site is asked once for its cards: where, with which key, what counts as an answer, and what a failure tells."""

from __future__ import annotations

import subprocess
from http.client import IncompleteRead
from pathlib import Path

import card_site
import pytest
from gitrepo import run_git, write_file
from parsing import Unparsed, parse_json
from site_fakes import HOST, KEY, FakeSite, make_copy, make_item, message, plan_text, stream, told, written

PLAN = told(plan_text(make_item("VH-1")))
NO_PROJECT = "No project «VH» among those that may be seen"  # the server's own words, `notKnown()` of `planAsk.ts`


def reason(found: object) -> str:
    """Why there is no answer; the found thing itself when there is one."""
    return found.reason if isinstance(found, Unparsed) else f"answered: {found}"


def test_the_plan_is_asked_for_as_mcp_asks_with_the_key_in_a_header() -> None:
    fake = FakeSite((200, PLAN))
    assert isinstance(card_site.items(fake.site()), list)
    head, _, body = fake.asked[0].sent.decode().partition("\r\n\r\n")
    first, *headers = head.split("\r\n")
    assert (fake.asked[0].host, first) == (HOST, "POST /mcp HTTP/1.1")
    assert {
        "Content-Type: application/json",
        "Accept: application/json, text/event-stream",
        "MCP-Protocol-Version: 2025-06-18",
        f"Authorization: Bearer {KEY}",
    } <= set(headers)
    assert parse_json(body) == {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": "read_plan",
            "arguments": {
                "projects": ["VH"],
                "statuses": ["To Do", "In Progress", "In Review", "Blocked", "Done", "Canceled"],
            },
        },
    }


def test_the_real_connection_goes_to_the_host_over_https_and_does_not_wait_for_ever() -> None:
    connection = card_site.connect("vikha.example")
    assert (connection.host, connection.port, connection.timeout) == ("vikha.example", 443, 90)


@pytest.mark.parametrize("ends", ["\n", "\r\n"])
def test_an_event_stream_is_read_at_its_last_message(ends: str) -> None:
    sent = stream('{"jsonrpc":"2.0","method":"notifications/message"}') + PLAN
    found = card_site.items(FakeSite((200, sent.replace("\n", ends))).site())
    assert isinstance(found, list), reason(found)
    assert found[0]["title"] == "Task VH-1"


def test_an_answer_in_plain_json_is_read_too() -> None:
    found = card_site.items(FakeSite((200, message(plan_text(make_item("VH-1"))))).site())
    assert isinstance(found, list), reason(found)
    assert found[0]["title"] == "Task VH-1"


def test_an_answer_cut_on_its_way_is_never_taken_for_a_whole_one() -> None:
    cut = written(200, PLAN)[:-40]
    assert isinstance(card_site.items(FakeSite(cut, (200, PLAN)).site()), list)
    assert reason(card_site.items(FakeSite(cut, cut, cut).site())).startswith("the site did not answer: IncompleteRead")


@pytest.mark.parametrize(
    "failure", [(429, ""), (500, ""), (503, "x"), TimeoutError("slow"), OSError("reset"), IncompleteRead(b"{")]
)
def test_a_busy_or_silent_site_is_asked_again_three_times_in_all(failure: tuple[int, str] | Exception) -> None:
    eased = FakeSite(failure, failure, (200, PLAN))
    assert isinstance(card_site.items(eased.site()), list)
    assert eased.pauses == [2, 4]
    silent = FakeSite(failure, failure, failure, (200, PLAN))
    assert isinstance(card_site.items(silent.site()), Unparsed)
    assert (len(silent.asked), len(silent.pauses)) == (3, 2)


@pytest.mark.parametrize("code", [302, 307, 401, 403, 404])
def test_a_redirect_and_a_refusal_end_it_at_once_and_the_key_goes_nowhere_else(code: int) -> None:
    fake = FakeSite((code, ""), (200, PLAN))
    assert reason(card_site.items(fake.site())) == f"the site answered {code}"
    assert [wire.host for wire in fake.asked] == [HOST]


def test_an_answer_too_long_to_be_a_plan_is_not_kept(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(card_site, "LIMIT", len(PLAN))
    assert isinstance(card_site.items(FakeSite((200, PLAN)).site()), list)
    monkeypatch.setattr(card_site, "LIMIT", 10)
    assert reason(card_site.items(FakeSite((200, PLAN)).site())) == "the site's answer is longer than 10 bytes"


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        (b"\xff", "the site's answer is not UTF-8"),
        ("<html>", "the site's answer is not the expected shape"),
        ('{"jsonrpc": "2.0", "id": 1}', "the site's answer holds no text"),
        (stream('{"jsonrpc":"2.0","id":1,"result":{"content":[]}}'), "the site's answer holds no text"),
        (
            stream('{"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"Tool read_plan not found"}}'),
            "the site refused: Tool read_plan not found",
        ),
        (told("You may not.\nAsk.", is_error=True), "the site refused: You may not. Ask."),
        (told("words"), "the site's answer is not the expected shape"),
        (told(plan_text()), "the site told of no card"),
        (told(plan_text(unknown=(NO_PROJECT,))), f"the site says: {NO_PROJECT}"),
        (told(plan_text(make_item("AC-1"))), "the site told of a card that is not VH-<n>: AC-1"),
        (told(plan_text({"key": "VH-1"})), "the site's answer is not the expected shape"),
    ],
)
def test_an_answer_that_is_no_plan_of_cards_is_refused_with_its_reason(body: str | bytes, expected: str) -> None:
    assert reason(card_site.items(FakeSite((200, body)).site())).startswith(expected)


def test_no_failure_tells_the_key_or_the_host() -> None:
    words = f"Bearer {KEY} at https://{HOST}/mcp"
    refused = reason(card_site.items(FakeSite((200, told(words, is_error=True))).site()))
    failed = reason(card_site.items(FakeSite(OSError(words), OSError(words), OSError(words)).site()))
    assert refused == "the site refused: Bearer [hidden] at https://[hidden]/mcp"
    assert failed == "the site did not answer: Bearer [hidden] at https://[hidden]/mcp"


@pytest.mark.parametrize(
    ("value", "host"),
    [("https://vikha.example", HOST), ("https://vikha.example/", HOST), ("https://a.example:8443", "a.example:8443")],
)
def test_the_host_is_the_one_of_this_copy_s_git_config(value: str, host: str, tmp_path: Path) -> None:
    root = make_copy(tmp_path / "repo")
    run_git(root, "config", "vikha.site", value)
    assert card_site.host_of(root) == host


@pytest.mark.parametrize(
    "value",
    ["http://vikha.example", "https://nadia@vikha.example", "https://vikha.example/x", "https://", "https://a b"],
)
def test_an_address_that_could_lead_the_key_astray_is_refused_untold(value: str, tmp_path: Path) -> None:
    root = make_copy(tmp_path / "repo")
    run_git(root, "config", "vikha.site", value)
    assert reason(card_site.host_of(root)) == "vikha.site in git's config is not `https://<host>`"


def test_no_address_says_the_command_that_sets_it_whatever_the_person_s_own_config_holds(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = make_copy(tmp_path / "repo")
    run_git(root, "config", "--unset", "vikha.site")
    own = write_file(tmp_path, "gitconfig", "[vikha]\n\tsite = https://elsewhere.example\n")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(own))
    assert reason(card_site.host_of(root)) == "no address of Vikha: git config --local vikha.site https://<host>"


@pytest.mark.parametrize(
    ("code", "printed", "expected"),
    [(0, f"{KEY}\n", KEY), (44, KEY, None), (0, "\n", None), (0, "two\nlines\n", None), (0, "sp ace\n", None)],
)
def test_the_key_is_one_printable_line_of_the_keychain(code: int, printed: str, expected: str | None) -> None:
    asked: list[list[str]] = []

    def keychain(call: list[str]) -> subprocess.CompletedProcess[str]:
        asked.append(call)
        return subprocess.CompletedProcess(call, code, printed, "")

    found = card_site.key(keychain)
    assert found == (expected or Unparsed(card_site.NO_KEY))
    assert asked == [["security", "find-generic-password", "-s", "vikha-site-agent-key", "-w"]]
    assert 'security add-generic-password -U -a "$USER" -s vikha-site-agent-key -w' in card_site.NO_KEY
