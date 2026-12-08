"""Error reports leave the server only through here: JSON lines on stderr, and OpenTelemetry when configured.

`reporter_from(env)` picks the adapters: the stderr line always; OpenTelemetry (OTLP over HTTP) too when
`VIKHA_TELEMETRY_ENDPOINT` (the traces endpoint, a full URL) or the standard `OTEL_EXPORTER_OTLP_ENDPOINT` /
`OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set. Which service receives the spans is that endpoint and nothing else: no
vendor is named in the code.
"""

from __future__ import annotations

from collections.abc import Mapping

from gantt.application.ports import ErrorReporter
from gantt.infrastructure.telemetry.otel import OtelReporter, provider_from
from gantt.infrastructure.telemetry.stderr import StderrReporter

ENDPOINTS = ("VIKHA_TELEMETRY_ENDPOINT", "OTEL_EXPORTER_OTLP_ENDPOINT", "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT")


class Reporters:
    """Several reporters as one: each gets every report, in order."""

    def __init__(self, *reporters: ErrorReporter) -> None:
        self._reporters = reporters

    def report(self, error: BaseException, context: Mapping[str, str]) -> None:
        for reporter in self._reporters:
            reporter.report(error, context)


def reporter_from(env: Mapping[str, str]) -> ErrorReporter:
    """The stderr reporter, and OpenTelemetry beside it when an endpoint is configured."""
    if not any(env.get(name) for name in ENDPOINTS):
        return StderrReporter()
    return Reporters(StderrReporter(), OtelReporter(provider_from(env)))
