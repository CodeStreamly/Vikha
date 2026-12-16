# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""English only: Cyrillic found in files and refused in tool calls, the design system's drop left out."""

from __future__ import annotations

import io
import json
import subprocess
import sys
from pathlib import Path

import english
import pytest
import repo
from parsing import Json
from repo import ROOT

# Built from code points, so this test file holds no Cyrillic itself.
WORD = "".join(chr(c) for c in (0x0437, 0x0430, 0x0434, 0x0430, 0x0447, 0x0430))  # "task", Russian
UKRAINIAN_YI = chr(0x0457)
EXTENDED = chr(0x1C80)


@pytest.mark.parametrize(("ch", "expected"), [(WORD[0], True), (UKRAINIAN_YI, True), (EXTENDED, True), ("a", False)])
def test_cyrillic_letters_by_block(ch: str, expected: bool) -> None:
    assert english.is_cyrillic(ch) is expected


def test_a_file_with_cyrillic_is_reported_by_line(tmp_path: Path) -> None:
    (tmp_path / "a.py").write_text(f"x = 1\n# {WORD}\n", encoding="utf-8")
    assert english.findings(tmp_path / "a.py", tmp_path) == [f"a.py:2: # {WORD}"]


def test_the_design_system_binary_and_missing_files_are_skipped(tmp_path: Path) -> None:
    drop = tmp_path / "apps/gantt/design-system"
    drop.mkdir(parents=True)
    (drop / "i18n.js").write_text(WORD, encoding="utf-8")
    (tmp_path / "b.bin").write_bytes(b"\xff\xfe\x00")
    assert english.findings(drop / "i18n.js", tmp_path) == []
    assert english.findings(tmp_path / "b.bin", tmp_path) == []
    assert english.findings(tmp_path / "gone.py", tmp_path) == []


def test_the_check_scans_the_whole_tree(capsys: pytest.CaptureFixture[str]) -> None:
    assert english.check() == 0
    assert "lines with Cyrillic" in capsys.readouterr().out


def test_a_tree_too_small_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    def one_file() -> list[Path]:
        return [ROOT / "README.md"]

    monkeypatch.setattr(repo, "repository_files", one_file)
    assert english.check() == 1


def test_a_finding_fails_the_scan(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def bad(path: Path) -> list[str]:
        return [f"{path.name}:1: bad"]

    assert repo.scan(bad, "found") == 1
    assert ":1: bad" in capsys.readouterr().err


def test_main_runs_the_check(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(english, "check", lambda: 7)
    assert english.main(["english.py"]) == 7


def event(tool: str, **tool_input: Json) -> dict[str, Json]:
    return {"tool_name": tool, "tool_input": tool_input}


@pytest.mark.parametrize(
    "call",
    [
        event("Write", file_path="README.md", content=WORD),
        event("Edit", file_path=str(ROOT / "a.py"), new_string=WORD),
        event("MultiEdit", file_path="a.py", edits=[{"new_string": "ok"}, {"new_string": WORD}, "junk"]),
        event("NotebookEdit", notebook_path="n.ipynb", new_source=WORD),
    ],
)
def test_a_call_writing_cyrillic_into_the_repository_is_refused(call: dict[str, Json]) -> None:
    reason = english.decide(call)
    assert reason is not None
    assert "English only" in reason


@pytest.mark.parametrize(
    "call",
    [
        event("Bash", command=WORD),
        {"tool_name": "Write", "tool_input": "not a dict"},
        event("Write", content=WORD),
        event("Write", file_path="", content=WORD),
        event("Write", file_path="/elsewhere/notes.md", content=WORD),
        event("Write", file_path="apps/gantt/design-system/i18n.js", content=WORD),
        event("Edit", file_path="a.py", new_string="plain English", edits="not a list"),
    ],
)
def test_other_calls_pass(call: dict[str, Json]) -> None:
    assert english.decide(call) is None


def run_hook(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], stdin: str) -> str:
    monkeypatch.setattr("sys.stdin", io.StringIO(stdin))
    assert english.main(["english.py", "hook"]) == 0
    return capsys.readouterr().out


def test_the_hook_denies_with_a_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    out = run_hook(monkeypatch, capsys, json.dumps(event("Write", file_path="a.md", content=WORD)))
    assert '"permissionDecision": "deny"' in out


@pytest.mark.parametrize("stdin", ["not json", "[1]", json.dumps(event("Write", file_path="a.md", content="ok"))])
def test_the_hook_stays_silent_otherwise(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], stdin: str
) -> None:
    assert run_hook(monkeypatch, capsys, stdin) == ""


def test_the_hook_runs_as_a_script() -> None:
    done = subprocess.run(
        [sys.executable, str(ROOT / "scripts/checks/english.py"), "hook"],
        input=json.dumps(event("Write", file_path="a.md", content=WORD)),
        capture_output=True,
        text=True,
        check=True,
        cwd=ROOT,
    )
    assert "deny" in done.stdout
