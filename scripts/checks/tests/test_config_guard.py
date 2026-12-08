"""The config guard: a change that weakens a quality configuration is refused once per file per session, named.

The cases of the hook it ports (block-config-weakening, write-family.sh) come first, then this repository's own
configurations: pyproject.toml, .coveragerc, the test scripts' floors, quality.sh, the size baseline, the hooks.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import NamedTuple

import calls
import config_guard as guard
import pytest
from hookcalls import call, edit, reason_of, write


class Case(NamedTuple):
    file: str
    before: str
    after: str
    named: str | None


ESL = "eslint.config.mjs"
TSC = "apps/gantt/web/tsconfig.json"
VIT = "vitest.config.ts"
STRY = "apps/gantt/web/stryker.config.json"
JSCPD = ".jscpd.code.json"
PY = "pyproject.toml"
RUFF_IGNORE = '[tool.ruff.lint]\nignore = [\n    "D",  # docstrings\n]\n'
OVERRIDE = '[[tool.mypy.overrides]]\nmodule = ["a"]\ndisallow_any_expr = false\n'
CONTRACT = '[[tool.importlinter.contracts]]\nname = "layers"\n'
STAGES = 'STAGES=(\n  "ruff|.|uv run ruff check"\n  "mypy|.|uv run mypy"\n)\n'
BASELINE = '{"note": "x", "entries": {"a.py": 300, "b.py": 260}}'
SETTINGS = '{"hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "python guard.py hook"}]}]}}'

FROM_BB = [
    Case(ESL, "'no-console': 'error',", "'no-console': 'off',", "a rule severity lowered"),
    Case(ESL, "'max-lines': ['error', { max: 300 }],", "'max-lines': ['warn', { max: 300 }],", "severity lowered"),
    Case(ESL, "'max-lines': ['error', { max: 300 }],", "'max-lines': ['error', { max: 500 }],", "max raised"),
    Case(ESL, "'max-lines': ['error', { max: 300 }],", "'max-lines': ['error', { max: 200 }],", None),
    Case(ESL, "'no-console': 'error',", "'no-console': 'error',\n'no-debugger': 'error',", None),
    Case(ESL, "'a': 'error',", "'a': 'error',\n'b': 'off',", "a rule set to warn/off/info/ignore (0 -> 1"),
    Case(ESL, "ignores: ['dist/**'],", "ignores: ['dist/**', 'src/legacy/**'],", "adds `src/legacy/**`"),
    Case(TSC, '"strict": true,', '"strict": false,', "strict moved to its weak side"),
    Case(TSC, '"strict": true,\n"noEmit": true,', '"noEmit": true,', "strict moved to its weak side or removed"),
    Case(TSC, '"skipLibCheck": false,', '"skipLibCheck": true,', "skipLibCheck moved"),
    Case(TSC, '"paths": { "@a/*": ["a/*"] }', '"paths": { "@a/*": ["a/*"], "@b/*": ["b/*"] }', None),
    Case(VIT, "thresholds: { lines: 80, branches: 80 },", "thresholds: { lines: 60, branches: 80 },", "lines lowered"),
    Case(VIT, "thresholds: { lines: 80 },", "thresholds: { lines: 90 },", None),
    Case(VIT, "test: {", "test: { passWithNoTests: true,", "passWithNoTests"),
    Case(STRY, '"thresholds": { "high": 90, "low": 70 }', '"thresholds": { "high": 90, "low": 50 }', "low lowered"),
    Case(JSCPD, '"threshold": 2,', '"threshold": 5,', "threshold raised (2 -> 5)"),
    Case(JSCPD, '"threshold": 5,', '"threshold": 2,', None),
    Case("apps/gantt/web/src/main.ts", "'no-console': 'error',", "'no-console': 'off',", None),
    Case("node_modules/x/tsconfig.json", '"strict": true,', '"strict": false,', None),
]
OURS = [
    Case(PY, RUFF_IGNORE, RUFF_IGNORE.replace('"D",', '"D",\n    "PLR0913",'), "adds `PLR0913` to"),
    Case(
        PY,
        '[tool.ruff.lint.per-file-ignores]\n"t/**" = ["S101"]\n',
        '[tool.ruff.lint.per-file-ignores]\n"t/**" = ["S101", "ANN"]\n',
        "adds `ANN`",
    ),
    Case(
        PY,
        "[tool.ruff.lint.mccabe]\nmax-complexity = 8\n",
        "[tool.ruff.lint.mccabe]\nmax-complexity = 12\n",
        "raised (8 -> 12)",
    ),
    Case(PY, "line-length = 120\n", "line-length = 140\n", "line-length raised"),
    Case(PY, "[tool.mypy]\nstrict = true\n", f"[tool.mypy]\nstrict = true\n{OVERRIDE}", "disallow_any_expr moved"),
    Case(PY, OVERRIDE, OVERRIDE.replace('["a"]', '["a", "b"]'), "adds `b` to [[tool.mypy.overrides]] module"),
    Case(PY, "fail_under = 98.2\n", "fail_under = 97\n", "fail_under lowered (98.2 -> 97)"),
    Case(PY, "[tool.vikha-mutation]\nfloor = 77.2\n", "[tool.vikha-mutation]\nfloor = 70\n", "floor lowered"),
    Case(PY, CONTRACT * 2, CONTRACT, "removes an import-linter contract (2 -> 1)"),
    Case(PY, "fail_under = 98.2\n", "fail_under = 99\n", None),
    Case(".coveragerc", "[report]\nfail_under = 100\n", "[report]\nfail_under = 90\n", "fail_under lowered"),
    Case(".coveragerc", "exclude_also =\n    if x:\n", "exclude_also =\n    if x:\n    def y\n", "adds `def y`"),
    Case(
        "apps/gantt/web/package.json", '"t": "--test-coverage-lines=98.8"', '"t": "--test-coverage-lines=97"', "lowered"
    ),
    Case(
        "apps/gantt/web/package.json",
        '"c": "type-coverage --at-least 100"',
        '"c": "type-coverage --at-least 99"',
        "at-least lowered",
    ),
    Case("scripts/quality.sh", STAGES, STAGES.replace('  "mypy|.|uv run mypy"\n', ""), "removes the stage `mypy`"),
    Case(
        "scripts/quality.sh", STAGES, STAGES.replace("uv run mypy", "true"), "changes the command of the stage `mypy`"
    ),
    Case("scripts/quality.sh", STAGES, STAGES.replace(")", '  "size|.|uv run size"\n)'), None),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("300", "290").replace(', "b.py": 260', ""), None),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("300", "310"), "raises `a.py` (300 -> 310)"),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("}}", ', "c.py": 251}}'), "adds `c.py` to the size baseline"),
    Case(
        ".claude/settings.json",
        SETTINGS,
        '{"hooks": {}}',
        "removes the hook PreToolUse Bash: python guard.py",
    ),
    Case(".claude/settings.json", SETTINGS, SETTINGS.replace("{", '{"disableAllHooks": true, ', 1), "every hook off"),
    Case(".claude/settings.json", SETTINGS, "{ broken", "no longer a JSON object"),
    Case(".claude/settings.json", "{ broken", SETTINGS, None),
    Case(guard.BASELINE, "{ broken", BASELINE, "adds `a.py` to the size baseline"),
    Case(".fallowrc.json", '"minTokens": 40,', '"minTokens": 80,', "minTokens raised"),
    Case(
        ".fallowrc.json",
        '"ignorePatterns": [\n  "a/**"\n],',
        '"ignorePatterns": [\n  "a/**",\n  "b/**"\n],',
        "adds `b/**`",
    ),
    Case("apps/gantt/web/.dependency-cruiser.cjs", "pathNot: ['^a'] },", "pathNot: ['^a', '^b'] },", "adds `^b`"),
    Case(
        "apps/gantt/web/lint/config.ts", "complexity: ['error', 8],", "complexity: ['error', 10],", "complexity raised"
    ),
    Case("apps/gantt/web/lint/config.ts", "'max-depth': ['error', 3],", "'max-depth': ['error', 2],", None),
    Case(".prettierignore", "dist/\n", "dist/\nsrc/\n", "ignores `src/`"),
]


@pytest.fixture(autouse=True)
def fresh_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(calls, "ONCE", tmp_path / "once")


def changed(root: Path, case: Case) -> str | None:
    """The guard's answer to an Edit that turns the file's `before` into `after`."""
    path = root / case.file
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(case.before, encoding="utf-8")
    return guard.decide(edit(case.file, case.before, case.after), root)


@pytest.mark.parametrize("case", FROM_BB + OURS, ids=[f"{c.file}: {c.named}" for c in FROM_BB + OURS])
def test_a_weakening_is_named_and_anything_else_passes(tmp_path: Path, case: Case) -> None:
    answer = changed(tmp_path / "repo", case)
    if case.named is None:
        assert answer is None
    else:
        assert case.named in reason_of(answer)


def test_the_deny_comes_once_per_file_per_session(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    first = FROM_BB[0]
    assert "repeat the same call" in reason_of(changed(root, first))
    assert changed(root, first) is None
    assert reason_of(changed(root, Case(TSC, '"strict": true,', '"strict": false,', None)))


def test_a_new_file_and_other_calls_pass(tmp_path: Path) -> None:
    assert guard.decide(write(ESL, "'no-console': 'off',"), tmp_path) is None
    assert guard.decide(call("Bash", command="echo"), tmp_path) is None
    assert guard.detectors("README.md") is None


def test_the_hook_prints_the_deny(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "pyproject.toml").write_text("fail_under = 98\n", encoding="utf-8")
    monkeypatch.setattr(guard, "ROOT", tmp_path)
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(edit("pyproject.toml", "98", "90"))))
    monkeypatch.setattr(guard.decide, "__defaults__", (tmp_path,))
    assert guard.main(["config_guard.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
