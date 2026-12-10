"""The post-write lint: the findings for the file just written come back to the agent as context at once."""

from __future__ import annotations

import io
import json
import subprocess
from pathlib import Path

import post_lint
import pytest
from hookcalls import call, context_of, output_of, page_file, write
from parsing import Json
from repo import ROOT

BAD_PYTHON = (
    "import os\n\n\ndef f(a, b, c, d):\n    try:\n        return a\n    except ValueError:\n        return None\n"
)


def written(root: Path, relative: str, text: str) -> dict[str, Json]:
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return write(str(path), text)


def test_a_python_file_gets_ruff_size_and_swallowed_findings(tmp_path: Path) -> None:
    text = context_of(post_lint.decide(written(tmp_path, "scripts/probe.py", BAD_PYTHON), tmp_path))
    assert text.startswith("scripts/probe.py: the gates will refuse this file as it is now:")
    assert "F401" in text
    assert "PLR0913" in text
    assert "scripts/probe.py:7: `except ValueError` swallows the error" in text


def test_a_page_file_gets_eslint_findings() -> None:
    with page_file("/** A probe. */\nexport const probe: any = 1;\n") as path:
        text = context_of(post_lint.decide(write(str(path), "")))
    assert "@typescript-eslint/no-explicit-any" in text


def test_a_clean_file_and_files_it_does_not_lint_get_nothing(tmp_path: Path) -> None:
    clean = '"""A probe."""\n\nVALUE = 1\n'
    assert post_lint.decide(written(tmp_path, "scripts/checks/probe.py", clean), tmp_path) is None
    assert post_lint.decide(written(tmp_path, "README.md", "# x\n"), tmp_path) is None
    assert post_lint.decide(written(tmp_path, "apps/old.py", "import os\n"), tmp_path) is None
    assert post_lint.decide(written(tmp_path, "apps/gantt/web/vendor/x.ts", "x"), tmp_path) is None
    assert post_lint.decide(write(str(tmp_path / "gone.py"), "x"), tmp_path) is None
    assert post_lint.decide(call("Bash", command="ls"), tmp_path) is None


def test_a_linter_that_cannot_run_or_finish_says_so(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(post_lint, "ESLINT", Path("/bin/echo"))
    assert post_lint.eslint_findings("apps/gantt/web/src/main.ts", ROOT)[0].startswith("ESLint did not run: --format")

    def late(command: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        raise subprocess.TimeoutExpired(command, 25)

    monkeypatch.setattr(post_lint, "run", late)
    text = context_of(post_lint.decide(written(tmp_path, "scripts/x.py", "x = 1\n"), tmp_path))
    assert "the linter did not finish in 25 s" in text


def test_the_hook_prints_the_context(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    event = written(tmp_path, "scripts/probe.py", BAD_PYTHON)
    monkeypatch.setattr(post_lint.decide, "__defaults__", (tmp_path,))
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert post_lint.main(["post_lint.py", "hook"]) == 0
    assert output_of(capsys.readouterr().out)["hookEventName"] == "PostToolUse"
