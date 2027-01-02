# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Trap tests of the gates that read Python: run on code that breaks a rule, the real ones must fail on it.

Each test feeds a violation, a file in a folder of its own, to the gate exactly as `scripts/quality.sh` runs it (mypy and
Ruff with the repository's configuration, the size and swallowed-error checks) and asserts the gate refuses it, by the
rule's own id. A configuration weakened so that the violation passes turns these red.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from repo import ROOT

VENV = ROOT / ".venv/bin"


def gate(command: list[str], code: str, tmp_path: Path) -> subprocess.CompletedProcess[str]:
    """Run a repository gate on a Python file holding `code`."""
    probe = tmp_path / "probe.py"
    probe.write_text(code, encoding="utf-8")
    return subprocess.run([*command, str(probe)], cwd=ROOT, capture_output=True, text=True, check=False)


def test_mypy_refuses_any(tmp_path: Path) -> None:
    done = gate(
        [str(VENV / "mypy"), "--config-file", "pyproject.toml"], "from typing import Any\nx: Any = 1\n", tmp_path
    )
    assert done.returncode == 1
    assert 'Explicit "Any" is not allowed' in done.stdout


def test_ruff_refuses_except_pass_and_long_parameter_lists(tmp_path: Path) -> None:
    code = '"""Probe."""\n\n\ndef f(a: int, b: int, c: int, d: int) -> None:\n    try:\n        print(a, b, c, d)\n'
    done = gate(
        [str(VENV / "ruff"), "check", "--config", "pyproject.toml"], code + "    except:\n        pass\n", tmp_path
    )
    assert done.returncode == 1
    assert {"E722", "S110", "PLR0913"} <= {word for word in done.stdout.split() if word[:1].isupper()}


def test_the_size_and_swallowed_checks_refuse_their_violations(tmp_path: Path) -> None:
    oversized = "x = 1\n" * 251 + "try:\n    x = 2\nexcept ValueError:\n    pass\n"
    size = gate([sys.executable, "scripts/checks/size.py"], oversized, tmp_path)
    swallowed = gate([sys.executable, "scripts/checks/swallowed.py"], oversized, tmp_path)
    assert (size.returncode, swallowed.returncode) == (1, 1)
    assert "255 lines (code file), the limit is 250" in size.stderr
    assert "swallows the error" in swallowed.stderr
