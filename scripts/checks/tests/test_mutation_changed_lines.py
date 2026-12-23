# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Mutation on changed lines, read: which lines a change touches, which a config mutates, and which mutants a
report names."""

from __future__ import annotations

import mutation_changed as guard
import pytest
from test_mutation_changed import make_result

DIFF = """diff --git a/src/money.ts b/src/money.ts
index 1..2 100644
--- a/src/money.ts
+++ b/src/money.ts
@@ -3 +3 @@ export const a = 1;
-old
+new
@@ -10,0 +11,3 @@ x
+one
+two
+three
@@ -20,2 +23,0 @@ y
-gone
-gone
diff --git a/src/removed.ts b/src/removed.ts
--- a/src/removed.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-a
-b
diff --git a/src/only.ts b/src/only.ts
--- a/src/only.ts
+++ b/src/only.ts
@@ -4,2 +3,0 @@
-a
-b
"""


def test_a_diff_gives_the_lines_each_file_gains_or_edits_and_nothing_for_removals() -> None:
    assert guard.changed_ranges(DIFF) == {"src/money.ts": [(3, 3), (11, 13)]}


@pytest.mark.parametrize(
    ("path", "taken"),
    [("src/money.ts", True), ("src/a/b.ts", True), ("src/main.ts", False), ("test/money.test.ts", False)],
)
def test_a_config_takes_the_files_its_globs_match_but_not_those_it_leaves_out(path: str, taken: bool) -> None:
    assert guard.covered(path, ["src/**/*.ts", "!src/main.ts"]) is taken


def test_the_targets_are_the_changed_ranges_and_the_new_files_a_config_covers() -> None:
    ranges = {"src/money.ts": [(3, 3), (11, 13)], "src/main.ts": [(1, 2)], "README.md": [(1, 1)]}
    assert guard.targets(ranges, ["src/fresh.ts", "test/fresh.test.ts"], ["src/**/*.ts", "!src/main.ts"]) == [
        "src/money.ts:3-3",
        "src/money.ts:11-13",
        "src/fresh.ts",
    ]


def test_a_survivor_and_a_mutant_no_test_runs_are_named_and_killed_ones_are_not() -> None:
    result = make_result(
        ("Killed", 3, "ArithmeticOperator"),
        ("Survived", 11, "EqualityOperator"),
        ("Timeout", 12, "BlockStatement"),
        ("NoCoverage", 13, "StringLiteral"),
    )
    assert guard.survivors(result, ["src/money.ts:3-3", "src/money.ts:11-13"]) == [
        "src/money.ts:11:7 EqualityOperator Survived, replaced by { }",
        "src/money.ts:13:7 StringLiteral NoCoverage, replaced by { }",
    ]


def test_a_mutant_whose_report_gives_no_replacement_is_still_named() -> None:
    result: guard.Report = {
        "files": {
            "src/money.ts": {
                "mutants": [
                    {"status": "Survived", "mutatorName": "Block", "location": {"start": {"line": 3, "column": 1}}}
                ]
            }
        }
    }
    assert guard.survivors(result, ["src/money.ts:3-3"]) == ["src/money.ts:3:1 Block Survived"]


def test_a_survivor_outside_the_mutated_lines_is_an_old_result_and_not_named() -> None:
    result = make_result(
        ("Survived", 2, "StringLiteral"), ("Survived", 7, "StringLiteral"), ("NoCoverage", 30, "Block")
    )
    assert guard.survivors(result, ["src/money.ts:7-9", "src/fresh.ts"]) == [
        "src/money.ts:7:7 StringLiteral Survived, replaced by { }"
    ]


def test_a_new_file_is_mutated_whole_so_each_of_its_survivors_is_named() -> None:
    assert guard.survivors(make_result(("Survived", 40, "StringLiteral")), ["src/money.ts"]) == [
        "src/money.ts:40:7 StringLiteral Survived, replaced by { }"
    ]
