# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every session loads only the rules it always needs, within a total the stage `rules` holds (#352)."""

from __future__ import annotations

from pathlib import Path

import pytest
import rules_budget
import rules_graph
from repo import ROOT


def make_file(root: Path, name: str, text: str) -> None:
    """Write one file under `root`."""
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_ac1_rules_read_every_session_over_the_budget_are_named_with_their_total_and_the_largest() -> None:
    sizes = {".claude/rules/agents/a.md": rules_budget.ALWAYS - 10, ".claude/rules/agents/b.md": 11}
    total = rules_budget.ALWAYS + 1
    how = "give a rule about some files its `paths:`, or move a procedure into a skill"
    over = f"the rules read every session hold {total} characters, over the budget of {rules_budget.ALWAYS}"
    expected = f".claude/rules/agents/a.md:1: {over}; the largest is this one ({rules_budget.ALWAYS - 10}): {how}"
    assert rules_budget.always_problems(sizes) == [expected]


def test_ac1_rules_read_every_session_at_the_budget_pass() -> None:
    sizes = {".claude/rules/agents/a.md": rules_budget.ALWAYS - 1, ".claude/rules/agents/b.md": 1}
    assert rules_budget.always_problems(sizes) == []


def test_ac1_the_stage_counts_only_the_rules_with_no_paths(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    every = "# Read every session\n\n" + "x" * (rules_budget.ALWAYS - 100) + "\n"
    scoped = "---\npaths:\n  - '**'\n---\n\n# Scoped\n\n" + "y" * rules_budget.ALWAYS + "\n"
    make_file(tmp_path, ".claude/rules/agents/every.md", every)
    make_file(tmp_path, ".claude/rules/agents/scoped.md", scoped)
    written = rules_graph.check(tmp_path, ["README.md"], write=True)
    assert (written, capsys.readouterr().out) == (0, "2 rules, 0 findings\n")


def test_ac2_an_entry_file_over_its_limit_is_named_with_its_length(tmp_path: Path) -> None:
    make_file(tmp_path, "AGENTS.md", "line\n" * (rules_budget.ENTRY_LIMIT + 1))
    make_file(tmp_path, "CLAUDE.md", "line\n" * rules_budget.ENTRY_LIMIT)
    length = rules_budget.ENTRY_LIMIT + 1
    assert rules_budget.entry_problems(tmp_path) == [
        f"AGENTS.md:{length}: {length} lines, over the {rules_budget.ENTRY_LIMIT} advised for an entry file"
    ]


def test_ac2_a_missing_entry_file_is_no_problem(tmp_path: Path) -> None:
    assert rules_budget.entry_problems(tmp_path) == []


def test_ac3_the_repository_reads_every_session_within_the_budget() -> None:
    rules = rules_graph.read_rules(ROOT)
    always = {rule.where: sum(len(line) + 1 for line in rule.lines) for rule in rules if rule.paths is None}
    assert (rules_budget.always_problems(always), rules_budget.entry_problems(ROOT)) == ([], [])
