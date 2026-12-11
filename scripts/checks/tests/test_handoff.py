"""A new session is told where the previous one stopped: the owner's last words, the open items, the commits."""

from __future__ import annotations

import io
import json
import os
from pathlib import Path

import handoff
import pytest
from gitrepo import new_repo
from parsing import Json


def said(text: str, time: str) -> str:
    message: dict[str, Json] = {"content": text}
    row: dict[str, Json] = {"type": "user", "origin": {"kind": "human"}, "timestamp": time, "message": message}
    return json.dumps(row)


def item(folder: Path, number: str, status: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    task: dict[str, Json] = {"id": number, "subject": f"item {number}", "status": status}
    (folder / f"{number}.json").write_text(json.dumps(task))


def sessions(tmp_path: Path) -> Path:
    """Two older transcripts and the new session's, which is the newest, in one account's project folder; returns the
    new one."""
    project = tmp_path / "home" / "projects" / "proj"
    project.mkdir(parents=True)
    (project / "old.jsonl").write_text(said("ancient", "2026-12-01T09:00:00Z") + "\n")
    os.utime(project / "old.jsonl", (1, 1))
    (project / "prev.jsonl").write_text(said("check the CLA", "2026-12-11T18:00:00Z") + "\n" + said("go on", "T2"))
    os.utime(project / "prev.jsonl", (2, 2))
    current = project / "new.jsonl"
    current.write_text("")
    return current


def locked(_: Path, __: tuple[Path, ...]) -> Path | None:
    raise OSError("locked")


def event(current: Path, **more: Json) -> dict[str, Json]:
    return {"source": "startup", "transcript_path": str(current), **more}


def test_a_new_session_gets_the_previous_owner_words_items_and_commits(tmp_path: Path) -> None:
    current = sessions(tmp_path)
    tasks = tmp_path / "home" / "tasks"
    item(tasks / "prev", "1", "completed")
    item(tasks / "prev", "2", "pending")
    item(tasks / "prev", "3", "in_progress")
    repo = new_repo(tmp_path / "repo")
    text = handoff.handoff(event(current), repo, ())
    assert text is not None
    lines = text.splitlines()
    assert lines[0].startswith("Where the previous session (prev) stopped.")
    assert lines[3:5] == ["[2026-12-11T18:00:00Z] check the CLA", "[T2] go on"]
    assert lines[7:9] == ["#3 [in_progress] item 3", "#2 [pending] item 2"]
    assert lines[10] == "Last commits:"
    assert lines[11].endswith(" first")


def test_only_the_newest_words_that_fit_are_shown(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(handoff, "SHOWN", 10)
    assert handoff.newest_words([("t1", "aaaaaa"), ("t2", "bbbbbb"), ("t3", "cccccc")]) == ["[t3] cccccc"]


def test_nothing_for_a_subagent_a_resume_or_a_first_session(tmp_path: Path) -> None:
    current = sessions(tmp_path)
    assert handoff.handoff(event(current, agent_type="worker"), tmp_path, ()) is None
    assert handoff.handoff(event(current, source="resume"), tmp_path, ()) is None
    assert handoff.handoff({"source": "startup"}, tmp_path, ()) is None
    alone = tmp_path / "home" / "projects" / "alone"
    alone.mkdir()
    (alone / "first.jsonl").write_text("")
    assert handoff.handoff(event(alone / "first.jsonl"), tmp_path, ()) is None


def test_the_previous_session_may_be_the_other_accounts(tmp_path: Path) -> None:
    current = sessions(tmp_path)
    work = tmp_path / "work"
    (work / "projects" / "proj").mkdir(parents=True)
    (work / "projects" / "proj" / "other.jsonl").write_text(said("from the work account", "T9"))
    item(work / "tasks" / "other", "4", "pending")
    os.utime(current, (1, 1))  # the new transcript is still empty; the other account's is the newest
    text = handoff.handoff(event(current), tmp_path, (tmp_path / "home", work))
    assert text is not None
    assert text.splitlines()[0].startswith("Where the previous session (other) stopped.")
    assert text.splitlines()[3] == "[T9] from the work account"
    assert text.splitlines()[6] == "#4 [pending] item 4"


def test_a_copy_of_this_session_under_the_other_account_is_not_the_previous_one(tmp_path: Path) -> None:
    current = sessions(tmp_path)
    work = tmp_path / "work" / "projects" / "proj"
    work.mkdir(parents=True)
    (work / "new.jsonl").write_text(said("a copy of this session", "T8"))  # a resume under the other account copies it
    text = handoff.handoff(event(current), tmp_path, (tmp_path / "home", tmp_path / "work"))
    assert text is not None
    assert text.splitlines()[0].startswith("Where the previous session (prev) stopped.")


def test_a_previous_session_without_words_or_items_says_so(tmp_path: Path) -> None:
    current = sessions(tmp_path)
    (current.parent / "prev.jsonl").write_text("not json\n")
    text = handoff.handoff(event(current), tmp_path, ())
    assert text is not None
    assert text.splitlines()[3] == "(none found)"
    assert text.splitlines()[6] == "(none)"


def test_the_command_prints_the_handoff_and_never_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    current = sessions(tmp_path)
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event(current))))
    assert handoff.main(["handoff.py", "start"], new_repo(tmp_path / "repo")) == 0
    assert capsys.readouterr().out.startswith("Where the previous session (prev) stopped.")
    monkeypatch.setattr("sys.stdin", io.StringIO("[]"))
    assert handoff.main(["handoff.py", "start"], tmp_path) == 0
    assert capsys.readouterr().out == ""
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event(current))))
    monkeypatch.setattr(handoff, "previous", locked)
    assert handoff.main(["handoff.py", "start"], tmp_path) == 0
    assert capsys.readouterr().err == "handoff: locked\n"
    assert handoff.main(["handoff.py"]) == 2
