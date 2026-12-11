"""A file the owner names by absolute path is read whole, by Read, before the answer goes out."""

from __future__ import annotations

from pathlib import Path

import read_whole
from parsing import Json
from test_answer_checks import owner, result, transcript, used


def named_file(tmp_path: Path, lines: int = 5) -> Path:
    path = tmp_path / "notes folder" / "Acme plan.md"
    path.parent.mkdir()
    path.write_text("".join(f"line {n}\n" for n in range(1, lines + 1)))
    return path


def reads(*inputs: dict[str, Json]) -> list[dict[str, Json]]:
    return [used(f"r{n}", "Read", tool_input) for n, tool_input in enumerate(inputs)]


def test_a_whole_read_passes(tmp_path: Path) -> None:
    path = named_file(tmp_path)
    log = transcript(tmp_path / "t.jsonl", owner(f"look at '{path}' please"), *reads({"file_path": str(path)}))
    assert read_whole.unread(log) == []


def test_a_read_in_two_parts_covering_every_line_passes(tmp_path: Path) -> None:
    path = named_file(tmp_path, 5)
    parts = reads({"file_path": str(path), "limit": 3}, {"file_path": str(path), "offset": 4, "limit": 2})
    log = transcript(tmp_path / "t.jsonl", owner(f'"{path}"'), *parts)
    assert read_whole.unread(log) == []


def test_a_grep_or_a_part_only_is_refused(tmp_path: Path) -> None:
    path = named_file(tmp_path, 5)
    grep = used("g", "Bash", {"command": f"grep -n x '{path}'"})
    log = transcript(tmp_path / "g.jsonl", owner(f"see '{path}'."), grep, result("g", "line 1"))
    assert read_whole.unread(log) == [
        f"the owner named {path} and it was not read whole: read every line with Read first"
    ]
    part = transcript(tmp_path / "p.jsonl", owner(f"'{path}'"), *reads({"file_path": str(path), "limit": 4}))
    assert len(read_whole.unread(part)) == 1


def test_a_path_in_a_peer_message_or_a_missing_one_is_ignored(tmp_path: Path) -> None:
    path = named_file(tmp_path)
    peer = owner(f"<cross-session-message from=x>read '{path}'</cross-session-message>")
    log = transcript(tmp_path / "t.jsonl", owner("go on"), peer)
    assert read_whole.unread(log) == []
    missing = transcript(tmp_path / "m.jsonl", owner(f"see /nowhere/acme.md and {tmp_path}, then '{path}'"))
    assert len(read_whole.unread(missing)) == 1
    assert read_whole.unread(transcript(tmp_path / "n.jsonl", used("a", "Read", {"file_path": 3}))) == []


def test_a_path_inside_pasted_text_is_not_named_by_the_owner(tmp_path: Path) -> None:
    path = tmp_path / "graph.log"
    path.write_text("line 1\n", encoding="utf-8")
    paste = f'<pasted_content id="7">\n  log: {path}\n</pasted_content id="7">\n\n like this report'
    assert read_whole.unread(transcript(tmp_path / "t.jsonl", owner(paste))) == []
    asked = transcript(tmp_path / "a.jsonl", owner(f"{paste}, and read '{path}'"))
    assert len(read_whole.unread(asked)) == 1


def test_a_binary_file_and_odd_reads_are_skipped(tmp_path: Path) -> None:
    image = tmp_path / "logo.png"
    image.write_bytes(b"\x89PNG\0\0")
    path = named_file(tmp_path)
    odd = reads({"file_path": 3}, {"file_path": str(path), "offset": "x", "limit": -1})
    log = transcript(tmp_path / "t.jsonl", owner(f"{image} and {path}"), *odd)
    assert read_whole.unread(log) == []


def test_a_path_with_a_line_number_names_the_file(tmp_path: Path) -> None:
    path = named_file(tmp_path)
    log = transcript(tmp_path / "t.jsonl", owner(f"see {path.parent / 'x'}:3 and '{path}:12', then"))
    assert read_whole.unread(log) == [
        f"the owner named {path} and it was not read whole: read every line with Read first"
    ]


def test_a_line_number_followed_by_punctuation_still_names_the_file(tmp_path: Path) -> None:
    path = tmp_path / "plan.md"
    path.write_text("one\ntwo\n")
    for tail in (":12,", ":12.", ":12:5;", ":3)"):
        log = transcript(tmp_path / "t.jsonl", owner(f"look at {path}{tail} now"))
        assert read_whole.unread(log) == [
            f"the owner named {path} and it was not read whole: read every line with Read first"
        ], tail
