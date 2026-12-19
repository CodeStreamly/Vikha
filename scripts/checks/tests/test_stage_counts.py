# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every tool's own count, green or red, becomes `<found> · <checked>` in the words every stage shares."""

from __future__ import annotations

import pytest
from stage_counts import Counts, counts

JSCPD = "│ Total:     │ 153            │ 14253       │\n└──┘\nFound 2 clones.\ntime: 21.000ms\n"


@pytest.mark.parametrize(
    ("log", "said"),
    [
        ("2 failed, 976 passed in 61.20s (0:01:01)", "2 failed · 978 tests checked"),
        ("3 failed in 0.40s", "3 failed · 3 tests checked"),
        ("978 passed in 65.44s\nDone in 66.1s", "0 failed · 978 tests checked"),
        ("1 failed, 1390 passed in 40.12s\nTOTAL 99%\n7 passed in 9.01s", "1 failed · 1398 tests checked"),
        (
            "Test Files  1 failed | 29 passed (30)\n      Tests  2 failed | 282 passed (284)",
            "2 failed · 284 tests checked",
        ),
        ("ℹ tests 233\nℹ pass 231\nℹ fail 2", "2 failed · 233 tests checked"),
        ("src/a.ts(3,1): error TS2322: x\nsrc/b.ts(9,2): error TS2345: y\nFiles:  392", "2 errors · 392 files checked"),
        ("(4478 / 4478) 100.00%\n(497 / 500) 99.40%", "3 untyped · 4978 identifiers checked"),
        (
            "✘ 3 dependency violations (3 errors). 81 modules, 204 dependencies cruised.",
            "3 violations · 81 modules checked",
        ),
        (JSCPD, "2 clones · 153 files checked"),
        ("Found 0 clones.", "0 clones"),
        ("72 entry points detected (61 manual entry)\n✗ 4 issues found", "4 issues · 72 entry points checked"),
        ("note: skipped 55 files\n✓ No code duplication found (0.02s)", "0 issues"),
        ("x\n72 entry points detected\nunused export: a", "1 issues · 72 entry points checked"),
        ("Found 3 errors in 1 file (checked 105 source files)", "3 errors · 105 files checked"),
        ("Success: no issues found in 105 source files", "0 errors · 105 files checked"),
        (
            "Would reformat: a.py\n1 file would be reformatted, 104 files already formatted",
            "1 unformatted · 105 files checked",
        ),
        ("All checks passed!\n105 files checked", "0 errors · 105 files checked"),
        ("a.py:3:1: F401 unused\nFound 2 errors.\n[*] 2 fixable", "2 errors"),
        ("[warn] a.md\n[warn] Code style issues found in 2 files. Run Prettier with --write to fix.", "2 unformatted"),
        ("In a.sh line 5: x\n  ^-- SC2016 (info): y\nlint:shell: 11 scripts", "1 findings · 11 scripts checked"),
        ("424 files, 2 swallowed errors", "2 swallowed errors · 424 files checked"),
        ("151 files, 9 commits: 61 findings before going public", "61 findings · 160 files and commits checked"),
        (
            "apps/a.ts:12: a function of 52 lines\n424 files measured against the size limits",
            "1 over a limit · 424 files checked",
        ),
        ("2 dependencies outside the catalogs", "2 outside the catalogs"),
        ("build failed: error in host.js\ndist: ds | fonts: 0", "1 errors · 0 fonts checked"),
    ],
)
def test_each_tool_is_said_in_one_form(log: str, said: str) -> None:
    found = counts(log)
    assert found is not None
    assert found.text() == said


def test_a_log_no_reader_knows_has_no_counts() -> None:
    assert counts("image: /health answered 200\npnpm: Done in 3.2s") is None


def test_counts_without_a_checked_part_say_only_what_was_found() -> None:
    assert Counts(0, "outside the catalogs").text() == "0 outside the catalogs"
    assert Counts(1, "failed", 7, "tests").text() == "1 failed · 7 tests checked"
