"""OpenTelemetry: a report is one span, its exception event scrubbed (the only test that imports the library)."""

from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import StatusCode
from support import raised

from gantt.infrastructure.telemetry.otel import OtelReporter


def test_a_report_is_a_span_with_a_scrubbed_exception_event() -> None:
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    OtelReporter(provider).report(raised(), {"request_id": "req-00000001", "path": "/api/x"})
    (span,) = exporter.get_finished_spans()
    event = span.events[0]
    assert (span.name, span.status.status_code) == ("vikha.error", StatusCode.ERROR)
    assert dict(span.attributes or {}) == {"vikha.request_id": "req-00000001", "vikha.path": "/api/x"}
    assert (event.attributes or {})["exception.message"] == "refused [money] for [email]"
    assert "dana@acme.example" not in str((event.attributes or {})["exception.stacktrace"])
