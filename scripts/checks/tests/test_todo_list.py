"""An answer that changes files keeps the session's task list in step."""

from __future__ import annotations

from pathlib import Path

import todo_list
from test_answer_checks import owner, transcript, used


def test_an_edit_without_a_task_update_is_refused(tmp_path: Path) -> None:
    log = transcript(tmp_path / "t.jsonl", owner("fix it"), used("e", "Edit", {"file_path": "/x"}))
    assert todo_list.untracked(log) == [todo_list.FINDING]


def test_a_commit_without_a_task_update_is_refused(tmp_path: Path) -> None:
    commit = used("b", "Bash", {"command": "cd /repo && git -C /repo commit -q -F msg"})
    assert todo_list.untracked(transcript(tmp_path / "t.jsonl", owner("go"), commit)) == [todo_list.FINDING]


def test_work_with_a_task_update_passes(tmp_path: Path) -> None:
    rows = (owner("go"), used("w", "Write", {"file_path": "/x"}), used("u", "TaskUpdate", {"taskId": "1"}))
    assert todo_list.untracked(transcript(tmp_path / "t.jsonl", *rows)) == []


def test_reads_and_other_shell_lines_pass(tmp_path: Path) -> None:
    rows = (owner("look"), used("r", "Read", {"file_path": "/x"}), used("b", "Bash", {"command": "git log -1"}))
    assert todo_list.untracked(transcript(tmp_path / "t.jsonl", *rows)) == []
    assert todo_list.untracked(transcript(tmp_path / "n.jsonl", owner("x"), used("b", "Bash", {"cmd": 1}))) == []


def test_a_write_to_scratch_or_memory_is_not_work(tmp_path: Path) -> None:
    for path in ("/private/tmp/x/notes.md", "/tmp/a", str(Path.home() / ".claude" / "projects" / "m.md")):  # noqa: S108
        log = transcript(tmp_path / "t.jsonl", owner("note it"), used("w", "Write", {"file_path": path}))
        assert todo_list.untracked(log) == [], path
    odd = transcript(tmp_path / "o.jsonl", owner("x"), used("w", "Edit", {"file_path": 3}))
    assert todo_list.untracked(odd) == [todo_list.FINDING]
