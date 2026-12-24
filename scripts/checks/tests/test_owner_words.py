# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The owner's messages are read from a transcript whatever shape the harness wrote them in."""

from __future__ import annotations

import json
from pathlib import Path

import owner_words
from parsing import Json
from transcripts import answered, queued, said, said_in_parts, write_transcript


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


def test_an_answer_chosen_in_a_question_window_is_read_with_its_question_among_the_typed_words(tmp_path: Path) -> None:
    release: Json = {"header": "Release", "question": "One version or two?", "multiSelect": False, "options": []}
    day: Json = {"header": "Day", "question": "Which day?", "multiSelect": False, "options": []}
    window: Json = {
        "questions": [release, day],
        "answers": {"Which day?": "Friday", "One version or two?": "One, after the second batch"},
        "annotations": {"Which day?": {"notes": "not before noon"}},
    }
    lines = [said("ship #7 first"), answered(window), said("and tell Dana")]
    transcript = write_transcript(tmp_path / "t.jsonl", lines)
    release_chosen = "Asked (Release): One version or two?\nChosen: One, after the second batch"
    day_chosen = "Asked (Day): Which day?\nChosen: Friday\nHis note: not before noon"
    assert owner_words.owner_said(transcript) == ["ship #7 first", f"{release_chosen}\n{day_chosen}", "and tell Dana"]


def test_a_tool_result_that_holds_no_answer_of_the_person_is_not_his_word(tmp_path: Path) -> None:
    day: Json = {"header": "Day", "question": "Which day?"}
    by_agent: Json = {"type": "assistant", "toolUseResult": {"questions": [day], "answers": {"Which day?": "Friday"}}}
    lines = [
        answered({"questions": [day], "answers": {}}),
        answered({"questions": [day], "answers": {"Which day?": ["Friday"]}}),
        answered({"questions": "Which day?", "answers": {"Which day?": "Friday"}}),
        answered({"questions": [day, "Which day?"], "answers": ["Friday"]}),
        answered("questions and answers"),
        json.dumps(by_agent, separators=(",", ":")),
    ]
    transcript = write_transcript(tmp_path / "t.jsonl", lines)
    assert owner_words.owner_said(transcript) == []


def test_a_missing_transcript_has_no_words(tmp_path: Path) -> None:
    assert owner_words.owner_said(tmp_path / "gone.jsonl") == []
    assert owner_words.owner_said(tmp_path) == []
