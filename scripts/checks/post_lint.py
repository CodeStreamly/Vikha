"""Right after a file of code is written, the agent reads what the gates will say about it.

A Claude Code PostToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`). It lints only the file just
written and, when anything is wrong, hands the findings back as `additionalContext`, so the agent fixes them in the
next step instead of at the end of `bash scripts/quality.sh`:

- `.ts`, `.tsx`, `.mts` in the page (`apps/gantt/web`), the server (`apps/gantt/server`), the shared domain
  (`packages/domain`) or the plugin (`plugins/vikha-time`): ESLint with the project's own type-checked
  configuration (a few seconds);
- `.py` under `scripts/` (the repository checks): Ruff with the repository's configuration, the size limits
  (`size.py`) and the swallowed-error check (`swallowed.py`). mypy is left to the gate: it needs the whole program.

It never blocks: the write has happened. A linter that cannot run says so in the context instead of staying silent.

    python scripts/checks/post_lint.py hook
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import size
import swallowed
from calls import WRITES, main_of
from english import target
from parsing import Json, context, parse_json
from repo import ROOT

ESLINT = ROOT / "apps/gantt/web/node_modules/.bin/eslint"
RUFF = ROOT / ".venv/bin/ruff"
PROJECTS = ("apps/gantt/web/", "apps/gantt/server/", "packages/domain/", "plugins/vikha-time/")
TYPESCRIPT = (".ts", ".tsx", ".mts")
PYTHON_SCOPES = ("scripts/",)
TIMEOUT = 25


def run(command: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    """Run a linter; a linter that does not finish in time is reported as its own finding by the caller."""
    return subprocess.run(command, cwd=cwd, capture_output=True, text=True, check=False, timeout=TIMEOUT)  # noqa: S603


def eslint_findings(relative: str, root: Path = ROOT) -> list[str]:
    """ESLint's messages for one file of the page or the plugin, as `line:column rule message`."""
    project = next(p for p in PROJECTS if relative.startswith(p))
    done = run([str(ESLINT), "--format", "json", relative.removeprefix(project)], root / project)
    report = parse_json(done.stdout)
    if not isinstance(report, list):
        return [f"ESLint did not run: {(done.stderr or done.stdout).strip()[:300]}"]
    found: list[str] = []
    for result in report:
        messages = result.get("messages") if isinstance(result, dict) else None
        found += [
            f"{m.get('line')}:{m.get('column')} {m.get('ruleId') or 'parse'} {m.get('message')}"
            for m in (messages if isinstance(messages, list) else [])
            if isinstance(m, dict)
        ]
    return found


def python_findings(relative: str, root: Path = ROOT) -> list[str]:
    """Ruff's findings, the size limits and swallowed errors for one Python file."""
    path = root / relative
    settings = str(ROOT / "pyproject.toml")
    done = run([str(RUFF), "check", "--config", settings, "--output-format", "concise", relative], root)
    found = [line for line in done.stdout.splitlines() if ":" in line and not line.startswith("Found")]
    baseline = size.read_baseline()
    found += [line for m in size.measures_of(path, relative) if (line := size.judge(m, baseline)) is not None]
    text = path.read_text(encoding="utf-8")
    return found + swallowed.source_findings(relative, text)


def findings(relative: str, root: Path = ROOT) -> list[str] | None:
    """What the gates will say about the file, or None when this hook does not lint it."""
    try:
        if relative.endswith(TYPESCRIPT) and relative.startswith(PROJECTS) and "/vendor/" not in relative:
            return eslint_findings(relative, root)
        if relative.endswith(".py") and relative.startswith(PYTHON_SCOPES):
            return python_findings(relative, root)
    except subprocess.TimeoutExpired as late:
        return [f"the linter did not finish in {late.timeout:g} s; run the gate (bash scripts/quality.sh)"]
    return None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The context answer with the findings for the file just written, else None."""
    tool_input = event.get("tool_input")
    relative = target(tool_input, root) if event.get("tool_name") in WRITES and isinstance(tool_input, dict) else None
    if relative is None or not (root / relative).is_file():
        return None
    found = findings(relative, root)
    if not found:
        return None
    listed = "\n".join(f"  {line}" for line in found[:40])
    return context("PostToolUse", f"{relative}: the gates will refuse this file as it is now:\n{listed}")


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
