"""JSON lines from many threads stay whole: each one parses, none runs into another (vikhacommon.jsonlines)."""

import io
import threading
from functools import partial

from pydantic import TypeAdapter

from vikhacommon.jsonlines import write_line

LINE = TypeAdapter(dict[str, str])
IDS = [f"req-{n:02}" for n in range(8)]


class OverlapStream(io.StringIO):
    """A stream that holds each write open until another write comes in (or 50 ms pass) and counts the overlaps.

    Without a lock around it, a second thread's write lands inside the first one; with the lock it never can.
    """

    def __init__(self) -> None:
        super().__init__()
        self.active = 0
        self.overlaps = 0
        self.second = threading.Event()

    def write(self, text: str) -> int:
        self.active += 1
        if self.active > 1:
            self.overlaps += 1
            self.second.set()
        else:
            self.second.wait(0.05)
        written = super().write(text)
        self.active -= 1
        return written


def test_a_line_is_one_json_object_with_its_newline_and_its_text_kept() -> None:
    stream = io.StringIO()
    write_line({"level": "error", "message": "café — x"}, stream)
    assert stream.getvalue() == '{"level": "error", "message": "café — x"}\n'


def test_lines_from_many_threads_never_run_into_each_other() -> None:
    stream = OverlapStream()
    documents: list[dict[str, str]] = [{"request_id": rid} for rid in IDS]
    threads = [threading.Thread(target=partial(write_line, document, stream)) for document in documents]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert stream.overlaps == 0
    assert sorted(LINE.validate_json(line)["request_id"] for line in stream.getvalue().splitlines()) == IDS
