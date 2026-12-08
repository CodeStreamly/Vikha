"""The default error reporter: one JSON line on stderr per report, scrubbed (application.scrub)."""

from __future__ import annotations

import json
import sys
import traceback
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import TextIO

from gantt.application.scrub import scrub, scrubbed_context


def frames(error: BaseException) -> list[str]:
    """The traceback of the error, one scrubbed line per frame, innermost last; none for an error never raised."""
    summary = traceback.extract_tb(error.__traceback__)
    return [scrub(f"{frame.filename}:{frame.lineno} in {frame.name}") for frame in summary]


class StderrReporter:
    """Writes each report as one JSON line (time, level, request id, error type, message, frames, context)."""

    def __init__(self, stream: TextIO | None = None) -> None:
        self._stream = stream

    def report(self, error: BaseException, context: Mapping[str, str]) -> None:
        line = {
            "time": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "level": "error",
            "request_id": context.get("request_id", ""),
            "error": type(error).__name__,
            "message": scrub(str(error)),
            "frames": frames(error),
            "context": scrubbed_context(context),
        }
        print(json.dumps(line, ensure_ascii=False), file=self._stream or sys.stderr, flush=True)
