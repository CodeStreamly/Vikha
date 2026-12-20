# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Before a compaction the owner's last messages and the repository's state are saved word for word (#345)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import compact_keep
from gitrepo import new_repo, run_git
from parsing import Json, Unparsed, parse_json
from transcripts import queued, said, write_transcript

NOW = datetime(2026, 12, 20, 9, 30, 5, tzinfo=UTC)
LATER = datetime(2026, 12, 20, 11, 2, 0, tzinfo=UTC)


def event_of(project: str, transcript: Path, extra: dict[str, Json]) -> str:
    """A PreCompact event of session `s-1` (fields of `extra` added or replacing)."""
    event: dict[str, Json] = {
        "session_id": "s-1",
        "transcript_path": str(transcript),
        "cwd": project,
        "hook_event_name": "PreCompact",
        "trigger": "auto",
        "custom_instructions": None,
    }
    return json.dumps(event | extra)


def compacted(project: str, transcript: Path, extra: dict[str, Json]) -> str:
    """What the hook prints for that event at NOW."""
    return compact_keep.main(event_of(project, transcript, extra), project, NOW)


def kept_file(path: Path) -> Json | Unparsed:
    """A saved file's content."""
    return parse_json(path.read_text(encoding="utf-8"))


def test_ac1_a_compaction_keeps_the_owners_last_30_messages_word_for_word_with_head_and_status(
    tmp_path: Path,
) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("two\n")
    (repo / "b.txt").write_text("new\n")
    head = run_git(repo, "log", "-1", "--format=%h")
    boundary: Json = {"type": "system", "subtype": "compact_boundary"}
    long_word = "keep every word " * 200 + "uncut"
    lines = [said(f"m{n:02}") for n in range(20)] + [json.dumps(boundary), queued(long_word)]
    lines += [said(f"m{n:02}") for n in range(20, 34)]
    transcript = write_transcript(tmp_path / "s-1.jsonl", lines)
    printed = compacted(str(repo), transcript, {})
    saved = repo / ".claude/state/compact/s-1/20261220T093005Z.json"
    assert printed == f"The owner's decisions are kept in his own words in {saved}.\n"
    words = [f"m{n:02}" for n in range(5, 20)] + [long_word] + [f"m{n:02}" for n in range(20, 34)]
    assert kept_file(saved) == {
        "saved_at": "2026-12-20T09:30:05+00:00",
        "session_id": "s-1",
        "trigger": "auto",
        "custom_instructions": "",
        "head": f"{head} first",
        "status": " M a.txt\n?? b.txt",
        "owner_words": words,
    }


def test_ac1_a_manual_compaction_keeps_its_trigger_and_the_owners_instructions(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    compacted(str(tmp_path), transcript, {"trigger": "manual", "custom_instructions": "keep the #345 plan"})
    saved = kept_file(tmp_path / ".claude/state/compact/s-1/20261220T093005Z.json")
    assert isinstance(saved, dict)
    assert (saved["trigger"], saved["custom_instructions"]) == ("manual", "keep the #345 plan")


def test_ac1_the_latest_pointer_names_the_newest_of_two_compactions(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    compacted(str(tmp_path), transcript, {})
    compact_keep.main(event_of(str(tmp_path), transcript, {}), str(tmp_path), LATER)
    folder = tmp_path / ".claude/state/compact/s-1"
    assert sorted(path.name for path in folder.iterdir()) == [
        "20261220T093005Z.json",
        "20261220T110200Z.json",
        "latest",
    ]
    assert compact_keep.latest_kept(tmp_path, "s-1") == folder / "20261220T110200Z.json"


def test_ac1_without_the_project_folder_the_events_own_folder_is_used(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    event: Json = {"session_id": "s-1", "transcript_path": str(transcript), "cwd": str(tmp_path)}
    printed = compact_keep.main(json.dumps(event), "", NOW)
    saved = tmp_path / ".claude/state/compact/s-1/20261220T093005Z.json"
    assert printed == f"The owner's decisions are kept in his own words in {saved}.\n"


def test_ac4_outside_a_git_repository_the_words_are_kept_without_head_or_status(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    compacted(str(tmp_path), transcript, {})
    saved = kept_file(tmp_path / ".claude/state/compact/s-1/20261220T093005Z.json")
    assert isinstance(saved, dict)
    assert (saved["head"], saved["status"], saved["owner_words"]) == ("", "", ["ship #7 first"])


def test_ac4_a_broken_event_or_transcript_keeps_nothing_and_prints_nothing(tmp_path: Path) -> None:
    transcript = write_transcript(tmp_path / "s-1.jsonl", [said("ship #7 first")])
    silent = write_transcript(tmp_path / "s-2.jsonl", [said("a tool result", "tool"), "not json"])
    printed = [
        compact_keep.main("not json", str(tmp_path), NOW),
        compacted(str(tmp_path), transcript, {"session_id": None}),
        compacted(str(tmp_path), transcript, {"session_id": "../escape"}),
        compacted(str(tmp_path), tmp_path / "gone.jsonl", {}),
        compacted(str(tmp_path), silent, {}),
        compacted("", transcript, {"cwd": None}),
    ]
    assert printed == ["", "", "", "", "", ""]
    assert not (tmp_path / ".claude").exists()


def test_ac4_a_missing_or_broken_kept_file_gives_no_words(tmp_path: Path) -> None:
    assert compact_keep.latest_kept(tmp_path, "s-1") is None
    assert compact_keep.latest_kept(tmp_path, "../escape") is None
    folder = tmp_path / ".claude/state/compact/s-1"
    folder.mkdir(parents=True)
    (folder / "latest").write_text("../../../../elsewhere.json", encoding="utf-8")
    assert compact_keep.latest_kept(tmp_path, "s-1") is None
    (folder / "broken.json").write_text("not json", encoding="utf-8")
    assert compact_keep.kept_words(folder / "broken.json") == []
    (folder / "odd.json").write_text('{"owner_words": ["ok", 3]}', encoding="utf-8")
    assert compact_keep.kept_words(folder / "odd.json") == ["ok"]
