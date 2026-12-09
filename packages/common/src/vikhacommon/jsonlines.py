"""One JSON object per line on a stream, each line whole, from any number of threads.

The server answers each request on a thread of its own, and its log lines and error reports share stderr. `print`
writes the text and the newline as two writes, so two threads could glue two reports into one line that no longer
parses (seen live on 9 Dec 2026). Here a line is one write, made under one lock that every writer of this process
shares.
"""

from __future__ import annotations

import json
import threading
from collections.abc import Mapping
from typing import TextIO

_LOCK = threading.Lock()


def write_line(document: Mapping[str, object], stream: TextIO) -> None:
    """Write `document` as one JSON line (UTF-8 kept as is) and flush it, never interleaved with another line."""
    text = json.dumps(document, ensure_ascii=False) + "\n"
    with _LOCK:
        stream.write(text)
        stream.flush()
