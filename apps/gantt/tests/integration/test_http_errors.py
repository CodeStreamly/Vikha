"""How the server answers what goes wrong: readable 4xx, reported 502 and 500 with the request id, JSON only."""

import io
from dataclasses import replace
from pathlib import Path
from typing import TypedDict

import pytest
from pydantic import TypeAdapter
from serving import Call, ErrorAnswer, FakeReporter, ask, get, running, server, services

from gantt.domain.types import Settings
from gantt.infrastructure.telemetry.stderr import StderrReporter
from gantt.interface.bodies import PageError


class Failure(TypedDict):
    error: str
    code: str


class Reported(TypedDict):
    reported: str


class LogLine(TypedDict, total=False):
    level: str
    message: str
    request_id: str
    status: str


class ReportLine(TypedDict):
    message: str
    context: dict[str, str]


REPORT_LINE = TypeAdapter(ReportLine)
FAILURE = TypeAdapter(Failure)
LOG_LINE = TypeAdapter(LogLine)
REPORT = (
    b'{"error": {"name": "TypeError", "message": "x is undefined", "stack": "at draw (gantt.js:1)"}, "context": {}}'
)


class BrokenSettings:
    """application.ports.SettingsStore whose database is gone."""

    def read(self) -> Settings | None:
        msg = "the settings table is gone"
        raise RuntimeError(msg)

    def keep(self, document: bytes) -> Settings:
        raise RuntimeError(document.decode())


def logged(err: str) -> list[LogLine]:
    """The JSON log lines the server wrote to stderr."""
    return [LOG_LINE.validate_json(line) for line in err.splitlines() if line.startswith("{")]


def test_a_safe_request_id_is_kept_and_any_other_replaced(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        kept = ask(url + "/health", Call(headers={"X-Request-Id": "page-1234.abc"})).headers["X-Request-Id"]
        unsafe = ask(url + "/health", Call(headers={"X-Request-Id": "no good"})).headers["X-Request-Id"]
        fresh = ask(url + "/health", Call()).headers["X-Request-Id"]
    assert kept == "page-1234.abc"
    assert len(unsafe) == 32 and int(unsafe, 16) >= 0 and unsafe != fresh


def test_the_unexpected_is_reported_and_answered_500_with_the_logged_code(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    reporter = FakeReporter()
    broken = replace(services(tmp_path, reporter), settings=BrokenSettings())
    with running(broken, tmp_path) as url:
        answer = ask(url + "/api/settings", Call())
    failure = FAILURE.validate_json(answer.body)
    errors = [line for line in logged(capsys.readouterr().err) if line.get("level") == "error"]
    assert answer.status == 500 and failure["error"] == "Something went wrong on the server"
    assert failure["code"] == answer.headers["X-Request-Id"] == errors[0].get("request_id")
    assert [(str(e), c["request_id"], c["path"]) for e, c in reporter.reports] == [
        ("the settings table is gone", failure["code"], "/api/settings")
    ]
    assert b"Traceback" not in answer.body and b"RuntimeError" not in answer.body


def test_a_failing_refresh_or_nbu_is_a_reported_502(tmp_path: Path) -> None:
    reporter = FakeReporter()
    with running(services(tmp_path, reporter), tmp_path) as url:
        refresh = ask(url + "/api/refresh", Call("POST"))
        nbu = ask(url + "/api/rates?date=2025-12-01&currency=EUR", Call())
    assert (refresh.status, nbu.status) == (502, 502)
    assert FAILURE.validate_json(refresh.body)["error"].startswith("The refresh failed: No Atlassian settings")
    assert FAILURE.validate_json(nbu.body)["error"] == "the NBU did not answer: ConnectionError"
    assert [type(error).__name__ for error, _ in reporter.reports] == ["RuntimeError", "ConnectionError"]


def test_what_the_caller_can_fix_is_a_readable_4xx_in_json(tmp_path: Path) -> None:
    with server(tmp_path) as url:
        missing = get(url + "/nothing.js")
        unknown = get(url + "/api/nothing", "POST", b"{}")
        method = ask(url + "/api/plan", Call("DELETE"))
        too_long = ask(url + "/api/settings", Call("PUT", b"{}", {"Content-Length": "x1"}))
        empty = get(url + "/api/costs", "POST")[0]
    error = TypeAdapter(ErrorAnswer)
    assert (missing[0], error.validate_json(missing[1])["error"]) == (404, "Not Found")
    assert (unknown[0], error.validate_json(unknown[1])["error"]) == (404, "Not Found")
    assert method.status == 501 and method.headers["Content-Type"].startswith("application/json")
    assert (too_long.status, empty) == (400, 400)


def test_the_page_reports_an_error_it_caught(tmp_path: Path) -> None:
    reporter = FakeReporter()
    with running(services(tmp_path, reporter), tmp_path) as url:
        answer = ask(url + "/api/errors", Call("POST", REPORT, {"X-Request-Id": "page-report-1"}))
    (error, context) = reporter.reports[0]
    assert (answer.status, TypeAdapter(Reported).validate_json(answer.body)) == (202, {"reported": "page-report-1"})
    assert isinstance(error, PageError) and str(error) == "TypeError: x is undefined"
    assert context == {"source": "page", "request_id": "page-report-1", "page_stack": "at draw (gantt.js:1)"}


def test_a_page_report_leaves_through_the_real_reporter_scrubbed(tmp_path: Path) -> None:
    stream = io.StringIO()
    served = replace(services(tmp_path, FakeReporter()), reporter=StderrReporter(stream))
    private = REPORT.replace(b"x is undefined", b"dana@acme.example paid $1,234.50").replace(
        b"gantt.js:1", b"gantt.js:1 token=sk-0123456789abcdef"
    )
    with running(served, tmp_path) as url:
        answer = ask(url + "/api/errors", Call("POST", private, {"X-Request-Id": "page-report-2"}))
    line = REPORT_LINE.validate_json(stream.getvalue())
    assert answer.status == 202
    assert line["message"] == "TypeError: [email] paid [money]"
    assert line["context"] == {
        "source": "page",
        "request_id": "page-report-2",
        "page_stack": "at draw (gantt.js:1 token=[secret]",
    }
    assert b"dana@acme.example" not in stream.getvalue().encode() and b"sk-0123" not in stream.getvalue().encode()


def test_a_page_report_without_a_stack_has_none_in_its_context(tmp_path: Path) -> None:
    reporter = FakeReporter()
    with running(services(tmp_path, reporter), tmp_path) as url:
        get(url + "/api/errors", "POST", REPORT.replace(b'"at draw (gantt.js:1)"', b"null"))
    assert [sorted(context) for _, context in reporter.reports] == [["request_id", "source"]]


def test_a_page_report_that_is_not_one_is_refused(tmp_path: Path) -> None:
    reporter = FakeReporter()
    with running(services(tmp_path, reporter), tmp_path) as url:
        malformed = get(url + "/api/errors", "POST", b'{"error": {"name": 1}, "context": {}}')
        huge = get(url + "/api/errors", "POST", REPORT.replace(b"x is", b"x" * 17000))
        foreign = ask(url + "/api/errors", Call("POST", REPORT, {"Origin": "https://attacker.example"})).status
    assert (malformed[0], huge[0], foreign) == (400, 400, 403)
    assert TypeAdapter(ErrorAnswer).validate_json(malformed[1])["error"].startswith("not a report the chart sends")
    assert reporter.reports == []
