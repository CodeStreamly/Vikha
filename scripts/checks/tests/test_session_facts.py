"""The session hooks: the facts a session starts from, the long-session notice, the end-of-answer check, Context7."""

from __future__ import annotations

import io
import json
import tempfile
from pathlib import Path

import commit_gate as gate
import docs_read as docs
import pytest
import session_facts as facts
from gitrepo import new_repo, run_git
from parsing import Json, Unparsed, parse_json


def ru(escaped: str) -> str:
    """Russian text spelled as escapes: the repository's sources are English only (scripts/checks/english.py)."""
    return escaped.encode("ascii").decode("unicode_escape")


GREEN_RU = ru(
    r"\u0412\u0441\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0438 \u0437\u0435\u043b\u0451\u043d\u044b\u0435, 37 \u0438\u0437 37."
)
NOT_YET_RU = ru(r"\u041f\u043e\u043a\u0430 \u043d\u0435 \u0437\u0430\u043a\u043e\u043c\u043c\u0438\u0442\u0438\u043b.")
DONE_RU = ru(r"\u0417\u0430\u043a\u043e\u043c\u043c\u0438\u0442\u0438\u043b: \u043a\u043e\u043c\u043c\u0438\u0442 ")


@pytest.fixture(autouse=True)
def own_temp(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / "tmp"
    folder.mkdir()
    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(folder))


def field(text: str | None, *path: str) -> str:
    """A string inside a hook's JSON answer, or "" when it is not there."""
    parsed = parse_json(text) if text else None
    value: Json = parsed if not isinstance(parsed, Unparsed) else None
    for key in path:
        value = value.get(key) if isinstance(value, dict) else None
    return value if isinstance(value, str) else ""


def transcript(path: Path, *rows: dict[str, Json]) -> Path:
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\nnot json\n")
    return path


def answer(tokens: int, *, sidechain: bool = False) -> dict[str, Json]:
    usage: dict[str, Json] = {
        "input_tokens": 10,
        "cache_read_input_tokens": tokens - 10,
        "cache_creation_input_tokens": 0,
    }
    message: dict[str, Json] = {"usage": usage}
    return {"type": "assistant", "isSidechain": sidechain, "message": message}


def test_start_gives_head_branch_changes_and_version(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "version.txt").write_text("0.3.0\n")
    text = field(facts.start({"source": "compact"}, repo), "hookSpecificOutput", "additionalContext")
    assert "(compact)" in text
    assert run_git(repo, "rev-parse", "--short", "HEAD") in text
    assert "on main, 1 files differ" in text
    assert "version 0.3.0" in text
    assert "has been checked in this session" in text
    assert "Context7" in text


def test_start_outside_a_repository_still_answers(tmp_path: Path) -> None:
    text = field(facts.start({}, tmp_path), "hookSpecificOutput", "additionalContext")
    assert "(start)" in text
    assert "HEAD none on detached, 0 files" in text
    assert "version unknown" in text


def test_context_size_is_the_last_main_answer(tmp_path: Path) -> None:
    other: dict[str, Json] = {"type": "user", "usage": 1}
    path = transcript(tmp_path / "t.jsonl", answer(120_000), other, answer(900_000, sidechain=True))
    assert facts.context_tokens(path) == 120_000
    assert facts.context_tokens(tmp_path / "missing.jsonl") == 0
    zero: dict[str, Json] = {"input_tokens": 0}
    empty: dict[str, Json] = {"type": "assistant", "message": {"usage": zero}}
    bare: dict[str, Json] = {"type": "assistant", "usage": 1}
    assert facts.context_tokens(transcript(tmp_path / "e.jsonl", empty, bare)) == 0


def test_the_long_session_notice_comes_once_per_step(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    path = tmp_path / "t.jsonl"
    event: dict[str, Json] = {"session_id": "s/1", "transcript_path": str(path)}
    transcript(path, answer(100_000))
    assert facts.prompt(event, repo) is None
    transcript(path, answer(160_000))
    said = facts.prompt(event, repo)
    assert "about 160k tokens" in field(said, "systemMessage")
    assert field(said, "hookSpecificOutput", "additionalContext") == field(said, "systemMessage")
    assert facts.prompt(event, repo) is None
    transcript(path, answer(260_000))
    assert "260k" in field(facts.prompt(event, repo), "systemMessage")
    assert facts.prompt({}, repo) is None


def stop(message: str, repo: Path, *, active: bool = False) -> str | None:
    return facts.stop({"session_id": "s", "last_assistant_message": message, "stop_hook_active": active}, repo)


def test_green_is_believed_only_for_the_tree_a_green_run_recorded(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    refused = stop("All 37 stages are green.", repo)
    assert field(refused, "decision") == "block"
    assert "quality.sh" in field(refused, "reason")
    assert gate.record(repo) == 0
    assert stop(GREEN_RU, repo) is None
    (repo / "a.txt").write_text("changed\n")
    assert stop("quality.sh passed", repo) is not None
    assert stop("It is not all green yet: 2 stages fail.", repo) is None
    assert stop("All green.", repo, active=True) is None


def test_committed_is_believed_only_when_head_moved_this_turn(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "s"}, repo)
    assert "HEAD has not moved" in field(stop("Committed it as fix(VK-1).", repo), "reason")
    assert stop("Nothing committed; the change waits for review.", repo) is None
    assert stop(NOT_YET_RU, repo) is None
    (repo / "b.txt").write_text("b\n")
    run_git(repo, "add", "b.txt")
    run_git(repo, "commit", "-q", "-m", "second")
    assert stop(DONE_RU + run_git(repo, "rev-parse", "--short", "HEAD"), repo) is None
    assert facts.stop({"session_id": "other", "last_assistant_message": "committed"}, repo) is None
    assert facts.stop({"last_assistant_message": 3}, repo) is None


def write(path: str, session: str = "s") -> dict[str, Json]:
    tool_input: dict[str, Json] = {"file_path": path, "content": "select 1;"}
    return {"session_id": session, "tool_name": "Write", "tool_input": tool_input}


def test_a_migration_or_rollback_waits_for_context7(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    refused = docs.migration(write(str(repo / "apps/server/migrations/0007_x.sql")), repo)
    assert "Context7" in field(refused, "hookSpecificOutput", "permissionDecisionReason")
    assert docs.migration(write(str(repo / "db/Rollbacks/0007_x.sql")), repo) is not None
    assert docs.migration(write(str(repo / "apps/server/src/a.ts")), repo) is None
    assert docs.migration(write("/elsewhere/migrations/1.sql"), repo) is None
    assert docs.migration({"session_id": "s", "tool_input": "x"}, repo) is None
    docs.context7({"session_id": "s"}, repo)
    assert docs.migration(write(str(repo / "apps/server/migrations/0007_x.sql")), repo) is None
    assert docs.migration(write(str(repo / "migrations/0008.sql"), "fresh"), repo) is not None
    docs.context7({}, repo)
    assert docs.migration(write(str(repo / "migrations/0008.sql"), ""), repo) is None


def test_a_compaction_forgets_the_docs_read_before_it(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    schema = write(str(repo / "apps/server/migrations/0009_x.sql"))
    docs.context7({"session_id": "s"}, repo)
    facts.start({"source": "resume", "session_id": "s"}, repo)
    assert docs.migration(schema, repo) is None
    facts.start({"source": "compact", "session_id": "s"}, repo)
    assert docs.migration(schema, repo) is not None
    facts.start({"source": "compact", "session_id": "s"}, repo)  # nothing left to forget
    assert docs.migration(schema, repo) is not None


def bash(command: str, repo: Path, session: str = "b") -> dict[str, Json]:
    return {"session_id": session, "tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(repo)}


def test_a_bash_write_into_a_migration_waits_for_context7(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    heredoc = "cat > apps/server/migrations/0012_x.sql <<'EOF'\nselect 1;\nEOF"
    refused = docs.migration(bash(heredoc, repo), repo)
    assert "0012_x.sql is a migration" in field(refused, "hookSpecificOutput", "permissionDecisionReason")
    assert docs.migration({"tool_name": "Bash", "tool_input": {"command": "tee migrations/1.sql"}}, repo) is not None
    assert docs.migration(bash("cat apps/server/migrations/0012_x.sql", repo), repo) is None
    assert docs.migration(bash("echo x > /tmp/elsewhere/migrations/1.sql", repo), repo) is None
    assert docs.migration(bash("cp /tmp/x .claude/agents/w.md", repo, "c"), repo) is not None
    assert docs.migration({"session_id": "b", "tool_name": "Bash", "tool_input": {"command": 1}}, repo) is None
    docs.context7({"session_id": "b"}, repo)
    assert docs.migration(bash(heredoc, repo), repo) is None


def test_main_reads_the_event_and_answers(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    started: dict[str, Json] = {"source": "startup"}
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(started)))
    assert facts.main(["x", "start"], repo) == 0
    assert "(startup)" in capsys.readouterr().out
    monkeypatch.setattr("sys.stdin", io.StringIO("[]"))
    assert facts.main(["x", "stop"], repo) == 0
    marked: dict[str, Json] = {"session_id": "m"}
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(marked)))
    assert facts.main(["x", "context7"], repo) == 0
    assert capsys.readouterr().out == ""
    assert facts.main(["x"], repo) == 2
    assert "start|prompt|stop|context7|migration" in capsys.readouterr().err


def test_a_loose_end_is_sent_back_unless_work_is_still_running(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    answer = "Not verified: the migration on a copy."
    assert "unchecked without saying why" in field(stop(answer, repo), "hookSpecificOutput", "additionalContext")
    running: list[Json] = [{"id": "t", "status": "running"}]
    assert facts.stop({"last_assistant_message": answer, "background_tasks": running}, repo) is None


def test_a_notification_is_no_new_turn(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "n"}, repo)
    (repo / "c.txt").write_text("c\n")
    run_git(repo, "add", "c.txt")
    run_git(repo, "commit", "-q", "-m", "third")
    facts.prompt({"session_id": "n", "prompt": "<task-notification>done</task-notification>"}, repo)
    assert facts.stop({"session_id": "n", "last_assistant_message": "Committed it."}, repo) is None
    facts.prompt({"session_id": "n", "prompt": "next, please"}, repo)
    assert facts.stop({"session_id": "n", "last_assistant_message": "Committed it."}, repo) is not None


def test_an_offer_to_fix_is_sent_back_once(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    answer = "The parser drops a field. Shall I fix it?"
    assert "offers a fix" in field(stop(answer, repo), "hookSpecificOutput", "additionalContext")
    assert stop(answer, repo, active=True) is None
    assert stop("Fixed: the parser keeps the field (test_parser.py, red before, green after).", repo) is None


def test_a_false_claim_blocks_with_the_soft_findings_too(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "s"}, repo)
    reason = field(stop("Committed it. Shall I fix the parser?", repo), "reason")
    assert "HEAD has not moved" in reason
    assert "offers a fix" in reason


def test_a_quoted_claim_describes_the_check(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "s"}, repo)
    quoted = ru(r"\u00ab\u0437\u0430\u043a\u043e\u043c\u043c\u0438\u0442\u0438\u043b\u00bb")
    assert stop(f"The check catches a false {quoted}.", repo) is None
    assert stop("Committed it.", repo) is not None


def test_a_prompt_mid_answer_keeps_the_turn_head(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "m"}, repo)
    (repo / "c.txt").write_text("c\n")
    run_git(repo, "add", "c.txt")
    run_git(repo, "commit", "-q", "-m", "third")
    facts.prompt({"session_id": "m", "prompt": "also this"}, repo)
    assert facts.stop({"session_id": "m", "last_assistant_message": "Committed it."}, repo) is None
    facts.prompt({"session_id": "m", "prompt": "next"}, repo)
    assert facts.stop({"session_id": "m", "last_assistant_message": "Committed it."}, repo) is not None


def test_a_claim_in_another_language_is_left_to_the_prompt_hook(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    facts.prompt({"session_id": "s"}, repo)
    assert stop("gotowe, zacommitowane", repo) is None
    assert stop("tapos na, naka-commit na", repo) is None


def test_a_file_the_owner_named_and_left_unread_blocks_once(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    named = tmp_path / "plan.md"
    named.write_text("one\ntwo\n")
    row: Json = {"type": "user", "origin": {"kind": "human"}, "message": {"content": f"see {named}"}}
    log = tmp_path / "t.jsonl"
    log.write_text(json.dumps(row) + "\n")
    event: dict[str, Json] = {"session_id": "s", "last_assistant_message": "Done.", "transcript_path": str(log)}
    answer = facts.stop(event, repo)
    assert answer is not None
    assert "not read whole" in answer
    assert facts.stop({**event, "stop_hook_active": True}, repo) is None


def test_claude_code_files_wait_for_their_own_docs_page(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    for name, query in (
        (".claude/settings.json", "PreToolUse hook input"),
        (".claude/agents/worker.md", "subagent frontmatter"),
        (".claude/skills/x/SKILL.md", "skill description"),
        (".claude/workflows/w.md", "workflow script"),
    ):
        event: dict[str, Json] = {"session_id": name, "tool_input": {"file_path": str(repo / name)}}
        assert docs.migration(event, repo) is not None, name
        docs.context7({"session_id": name, "tool_input": {"libraryId": "/other/lib", "query": query}}, repo)
        assert docs.migration(event, repo) is not None, name  # another library is not the Claude Code docs
        docs.context7({"session_id": name, "tool_input": {"libraryId": "/websites/code_claude", "query": "cost"}}, repo)
        assert docs.migration(event, repo) is not None, name  # a page about something else
        docs.context7({"session_id": name, "tool_input": {"libraryId": "/websites/code_claude", "query": query}}, repo)
        assert docs.migration(event, repo) is None, name
