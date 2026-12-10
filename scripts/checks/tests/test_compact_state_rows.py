"""Which transcript rows hold the owner's own words, for what survives a compaction."""

from __future__ import annotations

import json
from pathlib import Path

import compact_state
from parsing import Json


def test_only_the_owner_typed_rows_count(tmp_path: Path) -> None:
    rows: list[Json] = [
        {"type": "user", "origin": {"kind": "human"}, "message": "not a dict"},
        {"type": "attachment", "attachment": {"type": "queued_command", "prompt": "x", "origin": {"kind": "agent"}}},
        {
            "type": "attachment",
            "attachment": {"type": "queued_command", "prompt": "go on", "origin": {"kind": "human"}},
        },
        {"type": "attachment", "attachment": "not a dict", "origin": {"kind": "human"}},
        [1, "human"],
    ]
    log = tmp_path / "t.jsonl"
    log.write_text("".join(json.dumps(row) + "\n" for row in rows) + '"human"\n')
    assert [text for _, text in compact_state.owner_words(log)] == ["go on"]
