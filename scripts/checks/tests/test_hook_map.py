# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The hooks table is drawn from the hooks: a stale table, a missing script, no docstring or no level fail."""

from __future__ import annotations

import json
from pathlib import Path

import hook_map
import pytest
from parsing import Json
from repo import ROOT

GUARD = '"""Refuses the bad call.\n\nMore.\n"""\n\nLEVEL = "deny"\n'
SESSION = '"""Tells the session.\n"""\n\nLEVELS = {"stop": "deny a false claim", 1: 2}\n'
QUALITY = "# Quality\n\n## Hooks\n\n[//]: # 'hooks:start'\n\n[//]: # 'hooks:end'\n\nAfter.\n"


def entry(script: str, argument: str = "hook", condition: str | None = None) -> dict[str, Json]:
    found: dict[str, Json] = {"type": "command", "command": f'exec "$p" "$X/scripts/checks/{script}" {argument}'}
    if condition is not None:
        found["if"] = condition
    return found


def make_root(tmp_path: Path, **scripts: str) -> Path:
    (tmp_path / ".claude").mkdir(parents=True)
    (tmp_path / "scripts/checks").mkdir(parents=True)
    (tmp_path / "Docs").mkdir()
    for name, text in {"guard.py": GUARD, "session.py": SESSION, **scripts}.items():
        (tmp_path / "scripts/checks" / name).write_text(text)
    pre: list[Json] = [
        {"matcher": "Write|Edit", "hooks": [entry("guard.py"), {"type": "http", "url": "x"}]},
        {"matcher": "Bash", "hooks": [entry("guard.py", condition="Bash(git commit *)")]},
        "junk",
    ]
    stop: list[Json] = [{"hooks": [entry("session.py", "stop"), {"type": "prompt", "prompt": "Judge it. More."}]}]
    start: list[Json] = [{"hooks": [entry("session.py", "start")]}]
    settings: Json = {"hooks": {"PreToolUse": pre, "Stop": stop, "SessionStart": start}}
    (tmp_path / ".claude/settings.json").write_text(json.dumps(settings))
    (tmp_path / "Docs/Quality.md").write_text(QUALITY)
    return tmp_path


def test_write_then_check_passes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = make_root(tmp_path)
    assert hook_map.main(["hook_map.py"], root) == 1
    assert "the table is stale" in capsys.readouterr().out
    assert hook_map.main(["hook_map.py", "write"], root) == 0
    text = (root / "Docs/Quality.md").read_text()
    assert (
        "| PreToolUse   | `Write`, `Edit`       | `guard.py`         | deny               | Refuses the bad call. |"
        in text
    )
    assert "| PreToolUse   | `Bash` (git commit *) | `guard.py`         | deny " in text
    assert (
        "| Stop         | `*`                   | `session.py stop`  | deny a false claim | Tells the session.    |"
        in text
    )
    assert (
        "| Stop         | `*`                   | type `prompt`      | nudge              | Judge it.             |"
        in text
    )
    assert (
        "| SessionStart | `*`                   | `session.py start` | nudge              | Tells the session.    |"
        in text
    )
    assert hook_map.main(["hook_map.py"], root) == 0


@pytest.mark.parametrize(
    "case",
    [
        ({"guard.py": 'LEVEL = "deny"\n'}, "scripts/checks/guard.py has no docstring"),
        ({"guard.py": '"""Refuses."""\n'}, "scripts/checks/guard.py declares no LEVEL for PreToolUse"),
        ({"session.py": '"""Tells."""\n\nLEVELS = {"start": "nudge"}\n'}, "declares no LEVEL for Stop"),
    ],
)
def test_a_script_without_a_docstring_or_a_level_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], case: tuple[dict[str, str], str]
) -> None:
    scripts, problem = case
    root = make_root(tmp_path, **scripts)
    assert hook_map.main(["hook_map.py", "write"], root) == 1
    assert problem in capsys.readouterr().err
    assert (root / "Docs/Quality.md").read_text() == QUALITY


def test_a_missing_script_or_missing_markers_fail(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = make_root(tmp_path)
    (root / "scripts/checks/guard.py").unlink()
    assert hook_map.main(["hook_map.py"], root) == 1
    assert "scripts/checks/guard.py does not exist" in capsys.readouterr().err
    other = make_root(tmp_path / "other")
    (other / "Docs/Quality.md").write_text("# Quality\n")
    assert hook_map.main(["hook_map.py"], other) == 1
    assert "has no `[//]: # 'hooks:start'`" in capsys.readouterr().err


def test_the_repository_table_is_current() -> None:
    expected, problems = hook_map.drawn(ROOT)
    assert problems == []
    assert expected == (ROOT / "Docs/Quality.md").read_text(encoding="utf-8")
