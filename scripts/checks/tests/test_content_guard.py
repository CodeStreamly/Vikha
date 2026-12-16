# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The content guard: `any` and swallowed errors are refused as they are written into our TypeScript and Python."""

from __future__ import annotations

import io
import json
from pathlib import Path

import content_guard as guard
import pytest
from hookcalls import call, edit, reason_of, write
from parsing import Json

TS = "apps/gantt/web/src/application/probe.ts"
PY = "apps/gantt/gantt/application/probe.py"


@pytest.mark.parametrize(
    ("path", "code", "what"),
    [
        (TS, "export const x: any = 1;", "the type `any`"),
        (TS, "const y = value as any;", "the type `any`"),
        (TS, "let list: any[] = [];", "the type `any`"),
        (TS, "const m = new Map<string, any>();", "the type `any`"),
        (TS, "// @ts-ignore\nconst z = 1;", "`@ts-ignore`"),
        (TS, "/* @ts-nocheck */", "`@ts-nocheck`"),
        (TS, "try {\n  run();\n} catch {}", "an empty `catch` block"),
        (TS, "try { run(); } catch (error) {\n  /* nothing */\n}", "an empty `catch` block"),
        (TS, "void load().catch(() => {});", "a `.catch()` handler that drops the error"),
        (TS, "void load().catch((e) => undefined);", "a `.catch()` handler that drops the error"),
        ("plugins/vikha-time/hooks/x.tsx", "const a: any = 1;", "the type `any`"),
        (PY, "from typing import Any\n", "`Any`"),
        (PY, "value = cast(Any, raw)\n", "`Any`"),
        (PY, "x: typing.Any = 1\n", "`Any`"),
        (PY, "y = load()  # type: ignore[arg-type]\n", "`# type: ignore`"),
        (PY, "try:\n    run()\nexcept ValueError:\n    pass\n", "an `except` that only passes"),
        (PY, "try:\n    run()\nexcept Exception:  # why\n    ...\n", "an `except` that only passes"),
        (PY, "try:\n    run()\nexcept: pass\n", "an `except` that only passes"),
        ("packages/common/src/x.py", "def f() -> Any: ...\n", "`Any`"),
    ],
)
def test_new_text_with_a_banned_construct_is_refused(path: str, code: str, what: str) -> None:
    reason = reason_of(guard.decide(write(path, code)))
    assert reason.startswith(f"{path}: this writes {what}")


@pytest.mark.parametrize(
    "case",
    [
        (TS, "/** Any person may see it: there is no type here. */\nconst many = 1;"),
        (TS, "const text = 'as any, catch {}';\nconst company = anyway(1);"),
        (TS, "const any = 1;\nconst o = { any: 2 };"),
        (TS, "try {\n  run();\n} catch (error) {\n  throw error;\n}"),
        (TS, "void load().catch((error: unknown) => { reporter.report(error, {}); });"),
        (PY, '"""Any failure is answered."""\nnote = "except: pass"\n'),
        (PY, "try:\n    run()\nexcept ValueError:\n    pass_on()\n"),
        (PY, "try:\n    run()\nexcept ValueError:\n    pass\n    log()\n"),
        (PY, "try:\n    run()\nexcept ValueError as error:\n    raise Refused from error\n"),
        ("apps/gantt/web/vendor/echarts.d.ts", "export const x: any = 1;"),
        ("apps/gantt/design-system/x.ts", "const x: any = 1;"),
        ("apps/gantt/README.md", "any"),
        ("/elsewhere/apps/x.ts", "const x: any = 1;"),
    ],
)
def test_clean_text_and_files_out_of_scope_pass(case: tuple[str, str]) -> None:
    path, code = case
    assert guard.decide(write(path, code)) is None


def test_an_edit_may_keep_or_remove_what_was_there() -> None:
    old = "const a: any = 1;"
    assert guard.decide(edit(TS, old, "const a: any = 2;")) is None
    assert guard.decide(edit(TS, old, "const a: unknown = 2;")) is None
    assert reason_of(guard.decide(edit(TS, old, "const a: any = 2;\nconst b: any = 3;")))


def test_a_multi_edit_counts_every_edit() -> None:
    edits: Json = [{"old_string": "a", "new_string": "b"}, {"old_string": "c", "new_string": "x: any"}]
    assert reason_of(guard.decide(call("MultiEdit", file_path=TS, edits=edits)))


def test_other_tools_and_broken_calls_pass(tmp_path: Path) -> None:
    assert guard.decide(call("Bash", command="echo any")) is None
    assert guard.decide({"tool_name": "Write", "tool_input": "x"}) is None
    assert guard.decide(write(str(tmp_path / "x.ts"), "const a: any = 1;"), tmp_path) is None


def test_the_hook_prints_the_deny(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(write(TS, "let a: any;"))))
    assert guard.main(["content_guard.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
    monkeypatch.setattr("sys.stdin", io.StringIO("not json"))
    assert guard.main(["content_guard.py", "hook"]) == 0
    assert "could not read this call" in capsys.readouterr().out


def test_the_stage_finds_every_construct_already_in_a_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.chdir(tmp_path)
    old = tmp_path / "scripts" / "old.py"
    old.parent.mkdir()
    old.write_text(
        '"""# type: ignore in a string is prose."""\nx = f()  # type: ignore[misc]\nfrom typing import Any\n'
    )
    assert guard.file_findings(old, "scripts/old.py") == [
        "scripts/old.py:2: `# type: ignore` is not allowed (.claude/rules/types.md, .claude/rules/errors.md)",
        "scripts/old.py:3: `Any` is not allowed (.claude/rules/types.md, .claude/rules/errors.md)",
    ]
    assert guard.main(["content_guard.py", "scripts/old.py"]) == 1
    assert guard.file_findings(old, "docs/old.py") == []
    assert guard.main(["content_guard.py"]) == 0
    assert "0 any / ignore / swallowed" in capsys.readouterr().out
