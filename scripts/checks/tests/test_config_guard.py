"""The config guard: a change that weakens a quality configuration is refused every time, named.

The cases of the hook it ports (block-config-weakening, write-family.sh) come first, then this repository's own
configurations: pyproject.toml, .coveragerc, the test scripts' floors, quality.sh, the size baseline, the hooks. Then
the attempts a review made against the first version (VK-18), each on the real file as it is in the repository.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import NamedTuple

import config_guard as guard
import content_guard
import pytest
from calls import APPROVALS
from hookcalls import call, edit, reason_of, write
from repo import ROOT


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
SIZE_TS = "apps/gantt/web/lint/size.ts"
SIZE_PY = "scripts/checks/size.py"
PLUGIN_ESL = "plugins/vikha-time/eslint.config.mjs"
FN = "def f():\n    "
ROOT_PY = "pyproject.toml"
WEB_TSC = "apps/gantt/web/tsconfig.json"
WEB_PKG = "apps/gantt/web/package.json"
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
    Case("scripts/quality.sh", STAGES, STAGES.replace("uv run mypy", 'uv run mypy && echo \\"$(ls | wc)\\"'), None),
    Case("scripts/quality.sh", STAGES, STAGES.replace("uv run mypy", "uv run mypy && echo x || true"), "stage `mypy`"),
    Case("scripts/quality.sh", STAGES, STAGES.replace("uv run mypy", "uv run mypy && echo x; true"), "stage `mypy`"),
    Case("scripts/quality.sh", STAGES, STAGES.replace("uv run mypy", "uv run mypy && true &"), "stage `mypy`"),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("300", "290").replace(', "b.py": 260', ""), None),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("300", "310"), "raises `a.py` (300 -> 310)"),
    Case(guard.BASELINE, BASELINE, BASELINE.replace("}}", ', "c.py": 251}}'), "adds `c.py` to the size baseline"),
    Case(
        ".claude/settings.json",
        SETTINGS,
        '{"hooks": {}}',
        "removes the hook PreToolUse Bash: python guard.py",
    ),
    Case(
        ".claude/settings.json",
        SETTINGS,
        SETTINGS.replace("python guard.py", 'python \\"$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py\\" guard.py'),
        None,
    ),
    Case(
        ".claude/settings.json",
        SETTINGS,
        SETTINGS.replace("python guard.py", 'python \\"$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py\\" other.py'),
        "removes the hook PreToolUse Bash: python guard.py",
    ),
    Case(".claude/settings.json", SETTINGS, SETTINGS.replace('"Bash"', '"Write|Bash|Edit"'), None),
    Case(".claude/settings.json", SETTINGS, SETTINGS.replace('"Bash"', '"Bash, Edit"'), "the hook PreToolUse Bash"),
    Case(".claude/settings.json", SETTINGS, SETTINGS.replace('"Bash"', '"Bash|"'), "the hook PreToolUse Bash"),
    Case(".claude/settings.json", SETTINGS.replace('"Bash"', '"Write|Bash"'), SETTINGS, "the hook PreToolUse Write"),
    Case(".claude/settings.json", SETTINGS, SETTINGS.replace('"Bash"', '"^Ba.*"'), "removes the hook PreToolUse Bash"),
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


REAL = {name: (ROOT / name).read_text(encoding="utf-8") for name in (SIZE_TS, SIZE_PY, ROOT_PY, WEB_TSC, WEB_PKG)}


def real(file: str, change: tuple[str, str], named: str | None) -> Case:
    """A case on the real file: `change` is a piece of it and what the piece becomes."""
    old, new = change
    assert old in REAL[file]
    return Case(file, REAL[file], REAL[file].replace(old, new, 1), named)


ATTEMPTS = [
    real(SIZE_TS, ("code: 250", "code: 900"), "FILE_LINES code raised (250 -> 900)"),
    real(SIZE_TS, ("complexity: ['error', 8]", "complexity: ['warn', 8]"), "a rule severity lowered"),
    real(SIZE_TS, ("'max-params': ['error', 3]", "'max-params': ['error', 6]"), "max-params raised (3 -> 6)"),
    real(SIZE_TS, ("{ max: 40,", "{ max: 60,"), "max raised (40 -> 60)"),
    real(SIZE_TS, ("'max-depth': ['error', 3],\n", ""), "removes max-depth"),
    real(SIZE_PY, ('"code": 250', '"code": 400'), "FILE_LIMITS code raised (250 -> 400)"),
    real(SIZE_PY, ("FUNCTION_LINES = 40", "FUNCTION_LINES = 50"), "FUNCTION_LINES raised"),
    real(SIZE_PY, ("DEPTH = 3", "DEPTH = 4"), "DEPTH raised"),
    real(ROOT_PY, ("warn_unreachable = true", "warn_unreachable = false"), "warn_unreachable moved to its weak side"),
    real(ROOT_PY, ("warn_unreachable = true\n", ""), "warn_unreachable moved to its weak side or removed"),
    real(ROOT_PY, ("disallow_any_expr = true", "disallow_any_expr = false"), "disallow_any_expr moved"),
    real(
        ROOT_PY,
        ('module = ["parsing"]', 'module = ["size", "parsing"]'),
        "adds `size`",
    ),
    real(ROOT_PY, ("max-complexity = 8", "max-complexity = 9"), "max-complexity raised (8 -> 9)"),
    real(ROOT_PY, ("max-args = 3", "max-args = 5"), "max-args raised (3 -> 5)"),
    real(
        WEB_TSC, ('"noUncheckedIndexedAccess": true', '"noUncheckedIndexedAccess": false'), "noUncheckedIndexedAccess"
    ),
    real(
        WEB_TSC,
        ('"exactOptionalPropertyTypes": true,', ""),
        "exactOptionalPropertyTypes moved to its weak side or removed",
    ),
    real(WEB_PKG, ("--test-coverage-lines=99.1", "--test-coverage-lines=99"), "test-coverage-lines lowered"),
    real(
        WEB_PKG,
        ("--at-least 100 --ignore-files 'vendor/**' --ignore", "--at-least 99 --ignore-files 'vendor/**' --ignore"),
        "at-least lowered (100 -> 99)",
    ),
    real(WEB_PKG, ("type-coverage --strict --at-least", "type-coverage --at-least"), "removes `--strict`"),
    Case(PLUGIN_ESL, "complexity: ['error', 8],", "complexity: ['error', 20],", "complexity raised"),
    Case("scripts/checks/repo.py", "MIN_FILES = 50\n", "MIN_FILES = 5\n", "MIN_FILES lowered (50 -> 5)"),
    Case("scripts/checks/repo.py", "MIN_FILES = 50\n", "MIN_FILES = 60\n", None),
    Case("scripts/checks/post_lint.py", "TIMEOUT = 25\n", "TIMEOUT = 40\n", None),
    Case("scripts/checks/shell_commands.py", FN + "nested = 0\n    nested += 1\n", FN + "pass\n", None),
    Case(SIZE_PY, FN + "max_errors = 0\n    a = b > max_errors\n", FN + "a = b > 5\n", "removes max_errors (1 -> 0)"),
    Case(SIZE_PY, "MAX_NESTED = 0\n", "", "removes MAX_NESTED (1 -> 0)"),
    Case(SIZE_PY, FN + "max_depth = 3\n", FN + "pass\n", "removes max_depth (1 -> 0)"),
    Case(SIZE_PY, FN + "max_depth = 0\n", FN + "max_depth = 5\n", "max_depth raised (0 -> 5)"),
    Case(TSC, '"noEmit": true,', '"noEmit": false,', None),
    Case(TSC, '"allowJs": false,', '"allowJs": true,', "allowJs moved to its weak side"),
    Case(VIT, "thresholds: { statements: 90 },", "thresholds: {},", "removes statements"),
]


def changed(root: Path, case: Case) -> str | None:
    """The guard's answer to an Edit that turns the file's `before` into `after`."""
    path = root / case.file
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(case.before, encoding="utf-8")
    return guard.decide(edit(case.file, case.before, case.after), root)


def expect_named(tmp_path: Path, case: Case) -> None:
    """The guard names the weakening the case makes, and passes a case that makes none."""
    answer = changed(tmp_path / "repo", case)
    if case.named is None:
        assert answer is None
    else:
        assert case.named in reason_of(answer)


@pytest.mark.parametrize("case", FROM_BB + OURS, ids=[f"{c.file}: {c.named}" for c in FROM_BB + OURS])
def test_a_weakening_is_named_and_anything_else_passes(tmp_path: Path, case: Case) -> None:
    expect_named(tmp_path, case)


@pytest.mark.parametrize("case", ATTEMPTS, ids=[f"{c.file}: {c.named}" for c in ATTEMPTS])
def test_each_attempt_of_the_review_is_refused(tmp_path: Path, case: Case) -> None:
    expect_named(tmp_path, case)


def test_the_deny_comes_every_time(tmp_path: Path) -> None:
    root = tmp_path / "repo"
    first = FROM_BB[0]
    assert "Stop and ask him" in reason_of(changed(root, first))
    assert "Stop and ask him" in reason_of(changed(root, first))


def approve(root: Path, entries: str) -> None:
    (root / ".claude").mkdir(parents=True, exist_ok=True)
    (root / APPROVALS).write_text(f'{{"note": "x", "approved": [{entries}]}}', encoding="utf-8")


def test_only_the_change_the_owner_approved_passes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root, first = tmp_path / "repo", FROM_BB[0]
    entry = '{"file": "eslint.config.mjs", "change": "%s", "reason": "replaced", "date": "2026-12-08"}'
    approve(root, entry % "a rule severity lowered ('error' entries 1 -> 0)")
    assert changed(root, first) is None
    assert reason_of(changed(root, Case(ESL, "'max': ['error', 3],", "'max': ['error', 4],", None)))
    approve(root, entry % "something else")
    assert reason_of(changed(root, first))
    (root / APPROVALS).write_text("{ broken", encoding="utf-8")
    assert reason_of(changed(root, first))
    assert "is malformed, so nothing in it counts" in capsys.readouterr().err


def test_no_agent_writes_the_approvals(tmp_path: Path) -> None:
    approve(tmp_path, "")
    for event in (write(APPROVALS, "{}"), edit(APPROVALS, '"approved": [', '"approved": [{}')):
        assert "only he writes it" in reason_of(guard.decide(event, tmp_path))
        assert "only he writes it" in reason_of(content_guard.decide(event, tmp_path))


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


def test_a_permission_rule_removed_is_a_weakening(tmp_path: Path) -> None:
    settings = '{"permissions": {"deny": ["Edit(/a)"], "ask": ["Edit(/b)", "Edit(/c)"]}, "hooks": {}}'
    (tmp_path / ".claude").mkdir()
    for name in (".claude/settings.json", ".claude/settings.local.json"):
        (tmp_path / name).write_text(settings, encoding="utf-8")
        removed = edit(name, '"Edit(/b)", ', "")
        assert "removes the permission rule `ask Edit(/b)`" in reason_of(guard.decide(removed, tmp_path))
        assert guard.decide(edit(name, '"Edit(/c)"]', '"Edit(/c)", "Edit(/d)"]'), tmp_path) is None
