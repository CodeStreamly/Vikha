# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A session started fresh or by /clear reads what the last session left: the owner's words and the open items;
one that was compacted reads the owner's words kept before the compaction (#345)."""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime
from pathlib import Path

import compact_keep
import pytest
import session_handover
from parsing import Json
from transcripts import added_context, said, write_transcript

NOW = datetime(2026, 12, 20, 9, 30, 5, tzinfo=UTC)


def make_root(tmp_path: Path) -> tuple[Path, Path]:
    """A config folder with an earlier transcript and the current one; returns the current transcript and tasks."""
    project = tmp_path / "projects" / "-repo"
    project.mkdir(parents=True)
    earlier = project / "aaaa1111-0000.jsonl"
    answer: Json = {"type": "assistant"}
    lines = [said("wait for Dana before #12"), said("a tool result", "tool"), json.dumps(answer)]
    earlier.write_text("\n".join([*lines, "not json", said("ship #7 first")]), encoding="utf-8")
    os.utime(earlier, (1_000, 1_000))
    current = project / "bbbb2222-0000.jsonl"
    current.write_text(said("CURRENT words"), encoding="utf-8")
    os.utime(current, (2_000, 2_000))
    return current, tmp_path / "tasks"


def make_task(folder: Path, number: int, status_and_subject: tuple[str, str]) -> None:
    """One item of a task list as the harness stores it."""
    folder.mkdir(parents=True, exist_ok=True)
    status, subject = status_and_subject
    task: Json = {"id": str(number), "subject": subject, "status": status}
    (folder / f"{number}.json").write_text(json.dumps(task), encoding="utf-8")


def handed(current: Path, source: str, list_id: str = "") -> str:
    """The context the hook adds for a SessionStart event, "" when it adds none."""
    start: Json = {"hook_event_name": "SessionStart", "source": source, "transcript_path": str(current)}
    return added_context(session_handover.main(json.dumps(start), list_id))


def handed_after_compaction(transcript: Path, project: Path) -> str:
    """The context the hook adds when session `s-1` of this project goes on after a compaction."""
    start: Json = {"source": "compact", "session_id": "s-1", "transcript_path": str(transcript), "cwd": ""}
    return added_context(session_handover.main(json.dumps(start), "shared", str(project)))


@pytest.mark.parametrize("source", ["startup", "clear"])
def test_a_new_session_gets_the_owners_last_words_and_the_open_items(tmp_path: Path, source: str) -> None:
    current, tasks = make_root(tmp_path)
    make_task(tasks / "shared", 10, ("completed", "DONE item"))
    make_task(tasks / "shared", 9, ("pending", "#274 next"))
    make_task(tasks / "shared", 11, ("in_progress", "#321 now"))
    assert handed(current, source, "shared") == (
        "The owner's last words in the last session, oldest first:\n"
        "- wait for Dana before #12\n- ship #7 first\n\n"
        "Open items of the task list (TaskList shows them):\n#9 [pending] #274 next\n#11 [in_progress] #321 now"
    )


@pytest.mark.parametrize("source", ["compact", "resume", "fork"])
def test_a_session_that_keeps_its_context_gets_nothing(tmp_path: Path, source: str) -> None:
    current, tasks = make_root(tmp_path)
    make_task(tasks / "shared", 1, ("pending", "open"))
    assert handed(current, source, "shared") == ""


def test_without_a_shared_list_the_last_sessions_own_list_is_read(tmp_path: Path) -> None:
    current, tasks = make_root(tmp_path)
    make_task(tasks / "session-aaaa1111", 3, ("pending", "its own item"))
    assert handed(current, "clear").endswith(
        "Open items of the task list (TaskList shows them):\n#3 [pending] its own item"
    )


def test_only_the_last_words_are_kept_each_cut_short(tmp_path: Path) -> None:
    current, _ = make_root(tmp_path)
    earlier = current.parent / "aaaa1111-0000.jsonl"
    earlier.write_text("\n".join(said(f"w{n:02}|" + "x" * 600) for n in range(12)), encoding="utf-8")
    words = session_handover.owner_words(earlier)
    assert [word[:4] for word in words] == ["w04|", "w05|", "w06|", "w07|", "w08|", "w09|", "w10|", "w11|"]
    assert {len(word) for word in words} == {500}


def test_a_first_session_ever_gets_nothing(tmp_path: Path) -> None:
    project = tmp_path / "projects" / "-repo"
    project.mkdir(parents=True)
    alone = project / "cccc3333-0000.jsonl"
    alone.write_text(said("hello"), encoding="utf-8")
    assert handed(alone, "startup") == ""


def test_an_event_that_is_not_json_or_has_no_transcript_gets_nothing() -> None:
    assert session_handover.main("not json", "shared") == ""
    nowhere: Json = {"source": "clear"}
    assert session_handover.main(json.dumps(nowhere), "shared") == ""


def keep_before_compaction(project: Path, words: list[str]) -> Path:
    """Run the PreCompact hook of session `s-1` over a transcript with these words; returns the transcript."""
    transcript = write_transcript(project / "s-1.jsonl", [said(word) for word in words])
    event: Json = {"session_id": "s-1", "transcript_path": str(transcript), "trigger": "auto"}
    compact_keep.main(json.dumps(event), str(project), NOW)
    return transcript


def test_ac2_after_a_compaction_the_owners_kept_words_come_back_newest_first_with_their_file(tmp_path: Path) -> None:
    transcript = keep_before_compaction(tmp_path, ["ship #7 first", "wait for Dana\nbefore #12"])
    saved = tmp_path / ".claude/state/compact/s-1/20261220T093005Z.json"
    assert handed_after_compaction(transcript, tmp_path) == (
        f"This session was compacted. Before it, the owner's messages were saved word for word in {saved}, "
        "with git's HEAD and status of that moment. The summary is not a source of the owner's decisions: "
        "his own words are.\n"
        "The owner's last words, newest first:\n"
        "- wait for Dana\nbefore #12\n"
        "- ship #7 first"
    )


def test_ac2_the_kept_words_fit_8000_characters_each_cut_to_1500(tmp_path: Path) -> None:
    words = [f"w{n:02}|" + "x" * 2000 for n in range(30)]
    transcript = keep_before_compaction(tmp_path, words)
    text = handed_after_compaction(transcript, tmp_path)
    lines = text.splitlines()[2:]
    assert [line[:6] for line in lines] == ["- w29|", "- w28|", "- w27|", "- w26|", "- w25|"]
    assert {len(line) for line in lines} == {1502}
    assert len(text) < 9000


def test_ac4_a_compaction_with_nothing_kept_hands_nothing(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    assert handed_after_compaction(transcript, tmp_path) == ""
