"""Error reports as OpenTelemetry spans, exported over OTLP/HTTP to the configured endpoint.

Each report is a span `vikha.error` with status ERROR, the scrubbed context as its attributes and one `exception`
event whose message and stack trace are scrubbed (application.scrub) before the span is ended and queued.
"""

from __future__ import annotations

import traceback
from collections.abc import Mapping

from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.trace import Status, StatusCode

from gantt.application.scrub import scrub, scrubbed_context


def provider_from(env: Mapping[str, str]) -> TracerProvider:
    """A tracer provider exporting in batches to `VIKHA_TELEMETRY_ENDPOINT`, else to the standard OTEL_* endpoint."""
    provider = TracerProvider(resource=Resource.create({"service.name": env.get("OTEL_SERVICE_NAME") or "vikha"}))
    exporter = OTLPSpanExporter(endpoint=env.get("VIKHA_TELEMETRY_ENDPOINT") or None)
    provider.add_span_processor(BatchSpanProcessor(exporter))
    return provider


class OtelReporter:
    """Reports errors as spans of this provider's tracer."""

    def __init__(self, provider: TracerProvider) -> None:
        self._tracer = provider.get_tracer("vikha")

    def report(self, error: BaseException, context: Mapping[str, str]) -> None:
        stack = "".join(traceback.format_exception(error))
        attributes = {f"vikha.{key}": value for key, value in scrubbed_context(context).items()}
        with self._tracer.start_as_current_span("vikha.error", attributes=attributes, record_exception=False) as span:
            span.record_exception(error, {"exception.message": scrub(str(error)), "exception.stacktrace": scrub(stack)})
            span.set_status(Status(StatusCode.ERROR, type(error).__name__))
