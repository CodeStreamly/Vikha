"""Error reports leave scrubbed: as one JSON line on stderr, and as an OpenTelemetry span when an endpoint is set."""

import io
from typing import TypedDict

from pydantic import TypeAdapter
from serving import FakeReporter
from support import raised

from gantt.infrastructure.telemetry import Reporters, reporter_from
from gantt.infrastructure.telemetry.otel import provider_from
from gantt.infrastructure.telemetry.stderr import StderrReporter


class Line(TypedDict):
    level: str
    request_id: str
    error: str
    message: str
    frames: list[str]
    context: dict[str, str]


LINE = TypeAdapter(Line)


def test_the_stderr_line_is_json_and_scrubbed() -> None:
    stream = io.StringIO()
    StderrReporter(stream).report(raised(), {"request_id": "req-00000001", "token": "t0k"})
    line = LINE.validate_json(stream.getvalue())
    assert (line["level"], line["request_id"], line["error"]) == ("error", "req-00000001", "ValueError")
    assert line["message"] == "refused [money] for [email]"
    assert line["context"] == {"request_id": "req-00000001", "token": "[secret]"}
    assert [f.rsplit(" in ", 1)[1] for f in line["frames"]] == ["raised", "refuse"]


def test_an_error_never_raised_has_no_frames() -> None:
    stream = io.StringIO()
    StderrReporter(stream).report(RuntimeError("x"), {})
    assert LINE.validate_json(stream.getvalue())["frames"] == []


def test_the_endpoint_decides_whether_spans_are_sent() -> None:
    assert isinstance(reporter_from({}), StderrReporter)
    assert isinstance(reporter_from({"VIKHA_TELEMETRY_ENDPOINT": "http://127.0.0.1:4318/v1/traces"}), Reporters)
    assert isinstance(reporter_from({"OTEL_EXPORTER_OTLP_ENDPOINT": "http://127.0.0.1:4318"}), Reporters)
    provider = provider_from({"OTEL_SERVICE_NAME": "vikha-test"})
    assert provider.resource.attributes["service.name"] == "vikha-test"
    provider.shutdown()


def test_reporters_hand_each_report_to_every_one() -> None:
    first, second = FakeReporter(), FakeReporter()
    error = RuntimeError("x")
    Reporters(first, second).report(error, {"source": "main"})
    assert first.reports == second.reports == [(error, {"source": "main"})]
