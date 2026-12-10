"""The attribution guard: instructions state the current fact, with no date or name of who decided it and no story."""

from __future__ import annotations

import io
import json
from pathlib import Path

import attribution_guard as guard
import pytest
from hookcalls import context_of, edit, output_of, write
from parsing import Json
from repo import ROOT

RULES = ".claude/rules/workflow.md"
BARE = "# How work is done\n\n- One commit per task.\n"


def make_root(tmp_path: Path) -> Path:
    (tmp_path / ".claude/rules").mkdir(parents=True)
    (tmp_path / RULES).write_text(BARE)
    return tmp_path


@pytest.mark.parametrize(
    ("line", "sign"),
    [
        ("- Checks run in Chrome (the owner's decision, 10 Dec 2026).", "an attribution with a date"),
        ("Each line is a decision already made (by the owner, December 2026).", "an attribution with a date"),
        ("- 2026-12-10, PO: the board moves first.", "an attribution with a date"),
        ("- The stack is decided (8 Dec 2026).", "a dated decision"),
        ("- Hono was agreed on Dec 4, 2026.", "a dated decision"),
        ("- The owner said to keep the cache.", "an attribution to the owner"),
        ("- As the owner has decided, tasks come first.", "an attribution to the owner"),
        ("- These hooks were written after real failures.", "a story of the rule"),
        ("- Previously the page drew its own buttons.", "a story of the rule"),
    ],
)
def test_a_dated_attribution_or_a_story_is_refused(tmp_path: Path, line: str, sign: str) -> None:
    reason = guard.decide(
        edit(RULES, "- One commit per task.\n", f"- One commit per task.\n{line}\n"), make_root(tmp_path)
    )
    assert reason is not None
    assert reason.startswith(f"{RULES}: {sign} in ")
    assert "Instructions state the current fact once" in reason


@pytest.mark.parametrize("path", ["AGENTS.md", "CLAUDE.md", "apps/gantt/CLAUDE.md", ".claude/rules/new/deep.md"])
def test_every_instruction_file_is_guarded(tmp_path: Path, path: str) -> None:
    assert guard.decide(write(path, "The owner decided on 3 Dec 2026.\n"), make_root(tmp_path)) is not None


@pytest.mark.parametrize(
    "line",
    [
        "- A release happens only when the owner merges it; the owner decides when.",
        "- MCP is versioned by its protocol (`2026-07-28`) plus the server's version.",
        "- The decided stack and why (TypeScript, Hono, Supabase, MCP 2026-07-28).",
        '- No history ("previously", "the owner said") in a comment.',
        "- Dates are fixed in the test (`date(2026, 12, 7)`).",
        "- Only the owner can see it, he said not to, or it waits on a named agent.",
        "- The workspace owner sees everything; nobody may read another person's space.",
    ],
)
def test_a_bare_fact_passes(tmp_path: Path, line: str) -> None:
    assert guard.decide(write(RULES, f"{BARE}{line}\n"), make_root(tmp_path)) is None


def test_an_example_in_a_code_block_passes(tmp_path: Path) -> None:
    text = f"{BARE}\n```ts\n/** Settings now go to the server (the owner asked on 3 Dec). */\n```\n"
    assert guard.decide(write(RULES, text), make_root(tmp_path)) is None


def test_a_line_already_there_may_stay_or_go(tmp_path: Path) -> None:
    root = make_root(tmp_path)
    old = "- The stack is decided (8 Dec 2026).\n"
    (root / RULES).write_text(BARE + old)
    assert guard.decide(edit(RULES, "One commit", "A single commit"), root) is None
    assert guard.decide(edit(RULES, old, "- The stack: `Docs/Stack.md`.\n"), root) is None
    assert guard.decide(edit(RULES, old, old + old), root) is not None


@pytest.mark.parametrize(
    "event",
    [
        write("Docs/Quality.md", "The owner decided on 3 Dec 2026.\n"),
        write("README.md", "Previously a script.\n"),
        {"tool_name": "Bash", "tool_input": {"command": "echo"}},
    ],
)
def test_other_files_and_calls_pass(tmp_path: Path, event: dict[str, Json]) -> None:
    assert guard.decide(event, make_root(tmp_path)) is None


def test_the_repository_instructions_carry_no_sign() -> None:
    files = [ROOT / "AGENTS.md", ROOT / "CLAUDE.md", *sorted((ROOT / ".claude/rules").glob("**/*.md"))]
    found = [(path.name, sign) for path in files for sign in guard.findings(path.read_text(encoding="utf-8"))]
    assert found == []


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    event = edit("AGENTS.md", "Read, in this order", "Read (the owner said so on 3 Dec 2026), in this order")
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert guard.main(["attribution_guard.py", "hook"]) == 0
    out = capsys.readouterr().out
    assert "an attribution with a date" in context_of(out)
    assert "permissionDecision" not in output_of(out)
