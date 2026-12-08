"""The server's log: one JSON line per event on stderr, with the request id when there is one."""

from __future__ import annotations

import json
import sys
from collections.abc import Mapping
from datetime import UTC, datetime


def log_line(level: str, message: str, fields: Mapping[str, str | int] | None = None) -> None:
    """Write one JSON line: time, level, message, then the fields (`request_id`, `method`, `path`, `status`)."""
    line: dict[str, str | int] = {"time": datetime.now(UTC).isoformat(timespec="milliseconds"), "level": level}
    line |= {"message": message, **(fields or {})}
    print(json.dumps(line, ensure_ascii=False), file=sys.stderr, flush=True)
