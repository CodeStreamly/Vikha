# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The page's per-file coverage check, run as its test script runs it, against a report written here.

The rules are tested in the page's own `test/lint/coverage.test.ts`; this file proves the script the page's test
script ends with reads the report from the disk and fails the run on a file under its floor. It lives with the
repository's checks because it starts the page's code as a process, which no TypeScript test of another package may.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from gitrepo import write_file
from repo import ROOT

CHECK = ROOT / "apps/gantt/web/lint/coverageCheck.ts"
RAN = "TN:\nSF:src/a.ts\nLF:100\nLH:100\nend_of_record\n"


def run_check(page: Path, lcov: str) -> tuple[int, str]:
    """The check's exit code and what it printed, run in a page folder of two files whose report holds these records."""
    write_file(page, "src/a.ts", "export const a = 1;\n")
    write_file(page, "src/b.ts", "export const b = 2;\n")
    write_file(page, "reports/coverage/lcov.info", lcov)
    done = subprocess.run(
        ["node", str(CHECK)],
        cwd=page,
        capture_output=True,
        text=True,
        check=False,
    )
    return done.returncode, done.stdout


@pytest.mark.parametrize(
    ("lcov", "expected"),
    [
        (RAN, (0, "coverage: every file meets its floor\n")),
        (
            RAN + "TN:\nSF:src/b.ts\nLF:3\nLH:0\nend_of_record\n",
            (1, "coverage under the floor:\nsrc/b.ts lines 0.0 % < 90 %\n"),
        ),
    ],
)
def test_the_page_s_check_passes_a_report_at_its_floors_and_fails_a_file_no_test_loads(
    tmp_path: Path, lcov: str, expected: tuple[int, str]
) -> None:
    assert run_check(tmp_path, lcov) == expected
