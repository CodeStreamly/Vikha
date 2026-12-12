"""While the task list has open items the agent works on, unless the owner said stop."""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
from pathlib import Path

import keep_going
import pytest
from parsing import Json, parse_json
from test_answer_checks import owner, transcript


def task(tasks: Path, number: str, status: str, **meta: str) -> None:
    """An item; `subject` among the keywords is its subject, the rest its metadata."""
    folder = tasks / "s1"
    folder.mkdir(parents=True, exist_ok=True)
    said = meta.pop("subject", f"item {number}")
    item: dict[str, Json] = {"id": number, "subject": said, "status": status, "metadata": dict(meta)}
    (folder / f"{number}.json").write_text(json.dumps(item))


def never(_: str) -> bool:
    return False


def always(_: str) -> bool:
    return True


def reason_of(answer: str | None) -> str:
    parsed = parse_json(answer or "{}")
    assert isinstance(parsed, dict)
    assert parsed.get("decision") == "block"
    reason = parsed.get("reason")
    return reason if isinstance(reason, str) else ""


def test_open_items_put_the_one_in_progress_first_and_skip_held_ones(tmp_path: Path) -> None:
    task(tmp_path, "1", "completed")
    task(tmp_path, "2", "pending")
    task(tmp_path, "3", "in_progress")
    task(tmp_path, "4", "pending", subject="Paused: item 4", paused="stop")
    task(tmp_path, "5", "pending", subject="Waiting on Dima: item 5", waiting="Dima")
    (tmp_path / "s1" / "6.json").write_text("not json")
    task(tmp_path, "7", "pending", paused="stop")  # held only in metadata: the owner sees a plain open item
    assert [item.get("id") for item in keep_going.open_items("s1", tmp_path)] == ["3", "2", "7"]
    assert keep_going.open_items("", tmp_path) == []
    assert keep_going.number(None) == 0


def test_an_item_held_in_its_own_words_is_not_open(tmp_path: Path) -> None:
    task(tmp_path, "1", "pending")
    folder = tmp_path / "s1"
    for number, subject, description in (
        ("2", f"Redo the page: {keep_going.HELD_RU[0]} by the owner", ""),
        ("3", "Docs", "Postponed by the owner"),
        ("4", f"Spaces {keep_going.HELD_RU[2]} without his word", ""),
    ):
        item = {"id": number, "subject": subject, "description": description, "status": "pending"}
        (folder / f"{number}.json").write_text(json.dumps(item))
    assert [item.get("id") for item in keep_going.open_items("s1", tmp_path)] == ["1"]


def test_a_hold_word_only_quoted_in_the_description_is_no_hold(tmp_path: Path) -> None:
    folder = tmp_path / "s1"
    folder.mkdir()
    label = keep_going.HELD_RU[1].upper()  # the shared core's pause label, without its sign
    for number, description in (
        ("1", f"Adopt the status labels «⏸ {label}» and the rest"),
        ("2", 'Show "paused" items last; mark `on hold` ones grey'),
        ("3", f"The owner said: {label}"),  # his own words, unquoted: still held
        ("4", "Paused by the owner until the review"),
    ):
        item = {"id": number, "subject": "Labels", "description": description, "status": "in_progress"}
        (folder / f"{number}.json").write_text(json.dumps(item))
    assert [item.get("id") for item in keep_going.open_items("s1", tmp_path)] == ["1", "2"]


def test_after_an_account_switch_the_list_changed_last_is_read(tmp_path: Path) -> None:
    yesterday, today = tmp_path / "home" / "tasks", tmp_path / "work" / "tasks"
    task(yesterday, "7", "pending")
    os.utime(yesterday / "s1" / "7.json", (1, 1))
    task(today, "1", "in_progress")
    assert [item.get("id") for item in keep_going.open_items("s1", (yesterday, today))] == ["1"]
    assert [item.get("id") for item in keep_going.open_items("s1", (tmp_path / "none", yesterday))] == ["7"]
    assert keep_going.open_items("s1", (tmp_path / "none",)) == []


def test_a_shared_list_is_read_once_it_exists(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    task(tmp_path, "1", "pending")  # the session's own list, s1
    monkeypatch.setenv("CLAUDE_CODE_TASK_LIST_ID", "acme")
    assert [item.get("id") for item in keep_going.open_items("s1", tmp_path)] == ["1"]  # no shared list yet
    (tmp_path / "s1").rename(tmp_path / "acme")
    assert [item.get("id") for item in keep_going.open_items("s1", tmp_path)] == ["1"]
    assert keep_going.session_folder("s1", tmp_path) == tmp_path / "acme"


def test_the_config_folder_named_by_the_environment_comes_first() -> None:
    home = Path.home() / ".claude"
    assert keep_going.config_dirs({"CLAUDE_CONFIG_DIR": "~/.claude-work"}) == (Path.home() / ".claude-work", home)
    assert keep_going.config_dirs({}) == (home,)
    assert keep_going.config_dirs({"CLAUDE_CONFIG_DIR": str(home)}) == (home,)


def test_open_items_block_and_name_the_next(tmp_path: Path) -> None:
    task(tmp_path, "2", "pending")
    task(tmp_path, "3", "in_progress")
    log = transcript(tmp_path / "t.jsonl", owner("add the export"))
    event: dict[str, Json] = {"session_id": "s1", "transcript_path": str(log), "background_tasks": []}
    reason = reason_of(keep_going.decide(event, tmp_path, never))
    assert "#3" in reason
    assert "then #2" in reason


def test_an_open_item_whose_task_is_done_is_named(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    done = tmp_path / "Done"
    done.mkdir()
    (done / "VK-7 The board.md").write_text("done")
    monkeypatch.setattr(keep_going, "DONE", done)
    task(tmp_path, "4", "pending", subject="VK-7 the board: check the page")
    task(tmp_path, "5", "pending", subject="VK-70 later work, after VK-7")
    log = transcript(tmp_path / "t.jsonl", owner("go on"))
    event: dict[str, Json] = {"session_id": "s1", "transcript_path": str(log), "background_tasks": []}
    reason = reason_of(keep_going.decide(event, tmp_path, never))
    assert reason.startswith("#4 names VK-7, which is in Docs/Tasks/Done: complete it, ")


def test_the_stop_goes_through_when_done_working_in_background_or_told_to_stop(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(keep_going, "CACHE", tmp_path / "verdicts.json")
    log = transcript(tmp_path / "t.jsonl", owner("wait, hold on"))
    event: dict[str, Json] = {"session_id": "s1", "transcript_path": str(log)}
    assert keep_going.decide(event, tmp_path, never) is None
    task(tmp_path, "1", "pending")
    assert keep_going.decide({**event, "background_tasks": ["b"]}, tmp_path, never) is None
    assert keep_going.decide(event, tmp_path, always) is None
    cache = tmp_path / "cache.json"
    assert keep_going.said_stop("wait, hold on", always, cache) is True
    assert keep_going.said_stop("wait, hold on", never, cache) is True
    assert keep_going.said_stop("", never, cache) is False
    assert keep_going.last_words(tmp_path / "missing.jsonl") == ""


def test_the_model_is_asked_without_tools(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[list[str]] = []
    handed: list[object] = []
    monkeypatch.setenv("CLAUDE_CODE_TASK_LIST_ID", "acme")

    def run(command: list[str], **options: object) -> subprocess.CompletedProcess[str]:
        seen.append(command)
        handed.append(options.get("env"))
        return subprocess.CompletedProcess(command, 0, "Yes.\n", "")

    def found(_: str) -> str | None:
        return "/bin/claude"

    def missing(_: str) -> str | None:
        return None

    monkeypatch.setattr(shutil, "which", found)
    monkeypatch.setattr(subprocess, "run", run)
    assert keep_going.ask_model("stop") is True
    assert seen[0][:4] == ["/bin/claude", "-p", "--tools", ""]
    env = handed[0]
    assert isinstance(env, dict)
    assert "CLAUDE_CODE_TASK_LIST_ID" not in env  # the child must not write into the session's shared list
    monkeypatch.setattr(shutil, "which", missing)
    assert keep_going.ask_model("stop") is False


def test_main_reads_the_event_and_prints_the_block(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def blocked(_: dict[str, Json]) -> str | None:
        return "B"

    monkeypatch.setattr(keep_going, "decide", blocked)
    monkeypatch.setattr("sys.stdin", io.StringIO('{"session_id": "s1"}'))
    assert keep_going.main(["k", "hook"]) == 0
    assert capsys.readouterr().out == "B\n"
    monkeypatch.setattr("sys.stdin", io.StringIO("[]"))
    assert keep_going.main(["k", "hook"]) == 0
    assert keep_going.main(["k"]) == 2
