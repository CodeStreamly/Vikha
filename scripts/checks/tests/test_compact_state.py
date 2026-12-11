"""The compaction hooks: the owner's words are saved verbatim before a compaction and put back after it."""

from __future__ import annotations

import io
import json
from pathlib import Path

import compact_state as compact
import pytest
from gitrepo import new_repo
from parsing import Json, Unparsed, parse_json


@pytest.fixture(autouse=True)
def own_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compact, "FOLDER", tmp_path / "saved")


def said(text: Json, time: str = "2026-12-10T09:00:00Z", kind: str = "human") -> dict[str, Json]:
    return {"type": "user", "origin": {"kind": kind}, "timestamp": time, "message": {"content": text}}


def queued(text: str, kind: str = "human") -> dict[str, Json]:
    command: dict[str, Json] = {"type": "queued_command", "origin": {"kind": kind}, "prompt": text}
    return {"type": "attachment", "timestamp": "2026-12-10T11:00:00Z", "attachment": command}


def transcript(path: Path, *rows: dict[str, Json]) -> str:
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\nnot json\n")
    return str(path)


def context(answer: str | None) -> str:
    parsed = parse_json(answer) if answer else None
    value: Json = parsed if not isinstance(parsed, Unparsed) else None
    for key in ("hookSpecificOutput", "additionalContext"):
        value = value.get(key) if isinstance(value, dict) else None
    return value if isinstance(value, str) else ""


def test_the_owner_words_across_compactions_are_kept(tmp_path: Path) -> None:
    blocks: list[Json] = [{"type": "text", "text": "use Kysely"}, {"type": "image"}]
    path = transcript(
        tmp_path / "t.jsonl",
        said("before the compaction"),
        {"subtype": "compact_boundary"},
        said("ship it", "2026-12-10T10:00:00Z"),
        said("a tool result", kind="tool"),
        said(blocks),
        said("   "),
        {"type": "user", "origin": {"kind": "human"}, "message": "odd"},
        queued("sent while a turn ran"),
        queued("a task notification", kind="task-notification"),
        {"type": "attachment", "attachment": "odd"},
        {"type": "attachment", "attachment": {"type": "queued_command", "origin": "odd", "prompt": "x"}},
    )
    assert compact.owner_words(Path(path)) == [
        ("2026-12-10T09:00:00Z", "before the compaction"),  # auto-compactions can follow each other with no
        ("2026-12-10T10:00:00Z", "ship it"),  # owner message between them: a boundary must not empty the list
        ("2026-12-10T09:00:00Z", "use Kysely"),
        ("2026-12-10T11:00:00Z", "sent while a turn ran"),
    ]
    assert compact.owner_words(tmp_path / "missing.jsonl") == []


def test_a_word_far_from_the_end_is_kept(tmp_path: Path) -> None:
    padding = [said("x" * 1000, kind="tool") for _ in range(2000)]  # 2 MB of tool output after his word
    path = transcript(tmp_path / "t.jsonl", said("keep the old plan"), *padding)
    assert compact.owner_words(Path(path)) == [("2026-12-10T09:00:00Z", "keep the old plan")]


def test_only_the_newest_words_within_the_limit_are_kept(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compact, "KEPT", 11)  # "newer" + "newest"
    path = transcript(tmp_path / "t.jsonl", said("an old message"), said("newer"), said("newest"))
    assert compact.owner_words(Path(path)) == [("2026-12-10T09:00:00Z", "newer"), ("2026-12-10T09:00:00Z", "newest")]


def test_a_long_paste_is_cut_and_the_older_words_stay(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compact, "KEPT", 55)  # the paste uncut would push "use Kysely" out
    monkeypatch.setattr(compact, "LONGEST", 12)
    path = transcript(
        tmp_path / "t.jsonl", said("use Kysely"), said("a pasted log of the gate run, line after line"), said("go on")
    )
    assert compact.owner_words(Path(path)) == [
        ("2026-12-10T09:00:00Z", "use Kysely"),
        ("2026-12-10T09:00:00Z", "a pasted log\n[33 more characters cut]"),
        ("2026-12-10T09:00:00Z", "go on"),
    ]


def test_save_then_restore(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    path = transcript(tmp_path / "t.jsonl", said("never edit a committed migration"))
    instructions = compact.save({"session_id": "a/b", "transcript_path": path}, repo)
    assert "in his own words" in instructions
    saved = next((tmp_path / "saved").glob("*-a_b.md"))
    assert instructions.startswith(f"Saved 1 of the owner's messages, the newest from 2026-12-10T09:00:00Z to {saved}.")
    shown = parse_json(compact.restore({"session_id": "a/b", "source": "compact"}) or "{}")
    assert isinstance(shown, dict)
    assert shown.get("systemMessage") == f"Put back 1 of your messages saved before the compaction ({saved})."
    assert "never edit a committed migration" in saved.read_text()
    assert "HEAD: " in saved.read_text()
    assert (saved.stat().st_mode & 0o777, saved.parent.stat().st_mode & 0o777) == (0o600, 0o700)
    restored = context(compact.restore({"session_id": "a/b", "source": "compact"}))
    assert "The summary is no source" in restored
    assert "never edit a committed migration" in restored
    assert compact.restore({"session_id": "a/b", "source": "startup"}) is None
    assert compact.restore({"session_id": "other", "source": "compact"}) is None
    (tmp_path / "saved/latest-gone").write_text("missing.md")
    assert compact.restore({"session_id": "gone", "source": "compact"}) is None


def test_only_whole_messages_are_put_back(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(compact, "RESTORED", 70)  # room for the two newest messages, not for the oldest one
    path = transcript(
        tmp_path / "t.jsonl",
        said("the oldest message, long enough to be cut in half"),
        said("use Kysely", "2026-12-10T10:00:00Z"),
        said("go on", "2026-12-10T11:00:00Z"),
    )
    compact.save({"session_id": "s", "transcript_path": path}, new_repo(tmp_path / "repo"))
    restored = context(compact.restore({"session_id": "s", "source": "compact"}))
    assert restored.split("their end follows.\n\n")[1] == (
        "## 2026-12-10T10:00:00Z\n\nuse Kysely\n\n## 2026-12-10T11:00:00Z\n\ngo on\n"
    )


def test_the_newest_message_is_put_back_even_when_longer_than_the_room(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(compact, "RESTORED", 5)
    path = transcript(tmp_path / "t.jsonl", said("an older one"), said("the newest message"))
    compact.save({"session_id": "s", "transcript_path": path}, new_repo(tmp_path / "repo"))
    restored = context(compact.restore({"session_id": "s", "source": "compact"}))
    assert restored.split("their end follows.\n\n")[1] == "## 2026-12-10T09:00:00Z\n\nthe newest message\n"


def test_save_without_a_transcript_still_writes(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert compact.save({}, repo).startswith("Saved 0 of the owner's messages to ")
    assert "(none in this session)" in next((tmp_path / "saved").glob("*-none.md")).read_text()


def test_a_subagents_compaction_keeps_nothing(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert compact.save({"session_id": "s", "agent_id": "a1"}, repo) == ""
    assert not (tmp_path / "saved").exists()


def run(command: str, stdin: str, root: Path) -> int:
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("sys.stdin", io.StringIO(stdin))
        return compact.main(["x", command], root)


def test_main_never_blocks(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    repo = new_repo(tmp_path / "repo")
    assert run("save", "{}", repo) == 0
    assert "in his own words" in capsys.readouterr().out
    assert run("restore", "[]", repo) == 0
    assert run("restore", "{}", repo) == 0
    (tmp_path / "saved").rename(tmp_path / "moved")
    (tmp_path / "saved").write_text("a file where the folder should be")
    assert run("save", "{}", repo) == 0
    assert "compact_state:" in capsys.readouterr().err
    assert compact.main(["x"], repo) == 2
