# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The owner's messages are read from a transcript whatever shape the harness wrote them in."""

from __future__ import annotations

import json
from pathlib import Path

import owner_words
from parsing import Json
from transcripts import queued, said, said_in_parts, write_transcript


def test_every_message_the_owner_typed_or_queued_is_read_oldest_first(tmp_path: Path) -> None:
    tool_use: Json = {"type": "tool_use", "input": {"origin": {"kind": "human"}}}
    answer: Json = {"type": "assistant", "origin": {"kind": "human"}, "message": {"content": [tool_use]}}
    boundary: Json = {"type": "system", "subtype": "compact_boundary"}
    lines = [
        said("ship #7 first"),
        said("a tool result", "tool"),
        json.dumps(answer),
        'not json but "human"',
        json.dumps(boundary),
        said_in_parts("wait for Dana", "before #12"),
        queued("and no Friday release"),
        said("   "),
    ]
    transcript = write_transcript(tmp_path / "t.jsonl", lines)
    assert owner_words.owner_said(transcript) == [
        "ship #7 first",
        "wait for Dana\nbefore #12",
        "and no Friday release",
    ]


def test_a_missing_transcript_has_no_words(tmp_path: Path) -> None:
    assert owner_words.owner_said(tmp_path / "gone.jsonl") == []
    assert owner_words.owner_said(tmp_path) == []
