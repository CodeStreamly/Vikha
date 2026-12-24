# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The content check: `any`, an ignore comment and a swallowed error are found in our TypeScript and Python."""

from __future__ import annotations

from pathlib import Path

import content_guard as guard
import pytest

TS = "apps/gantt/web/src/application/probe.ts"
PY = "apps/gantt/gantt/application/probe.py"
RULES = "(.claude/rules/types/, .claude/rules/errors.md)"


def constructs(tmp_path: Path, relative: str, code: str) -> list[str]:
    """Each construct the stage reports for `code` held in a file the repository names `relative`."""
    file = tmp_path / "probe"
    file.write_text(code, encoding="utf-8")
    found = guard.file_findings(file, relative)
    return [line.split(": ", 1)[1].removesuffix(f" is not allowed {RULES}") for line in found]


@pytest.mark.parametrize(
    "case",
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
def test_a_banned_construct_is_found(tmp_path: Path, case: tuple[str, str, str]) -> None:
    path, code, what = case
    assert constructs(tmp_path, path, code) == [what]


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
def test_clean_text_and_files_out_of_scope_pass(tmp_path: Path, case: tuple[str, str]) -> None:
    path, code = case
    assert constructs(tmp_path, path, code) == []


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
        "scripts/old.py:2: `# type: ignore` is not allowed (.claude/rules/types/, .claude/rules/errors.md)",
        "scripts/old.py:3: `Any` is not allowed (.claude/rules/types/, .claude/rules/errors.md)",
    ]
    assert guard.main(["content_guard.py", "scripts/old.py"]) == 1
    assert guard.file_findings(old, "docs/old.py") == []
    assert guard.main(["content_guard.py"]) == 0
    assert "0 any / ignore / swallowed" in capsys.readouterr().out
