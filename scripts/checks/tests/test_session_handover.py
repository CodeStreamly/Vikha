# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A session started fresh or by /clear reads what the last session left: the owner's words and the open items."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
import session_handover
from parsing import Json, parse_json


def said(text: str, kind: str = "human") -> str:
    """A transcript line with a message the person (or the harness) wrote."""
    line: Json = {"type": "user", "origin": {"kind": kind}, "message": {"role": "user", "content": text}}
    return json.dumps(line)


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
    event = json.dumps(start)
    answer = parse_json(session_handover.main(event, list_id) or "null")
    output = answer.get("hookSpecificOutput") if isinstance(answer, dict) else None
    text = output.get("additionalContext") if isinstance(output, dict) else None
    return text if isinstance(text, str) else ""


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
