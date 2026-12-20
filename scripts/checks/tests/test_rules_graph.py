# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The rules are a graph of small files, one rule each, held by the stage `rules` and drawn as a picture (#351)."""

from __future__ import annotations

from pathlib import Path

import pytest
import rules_graph
from repo import ROOT

SCOPED = "---\npaths:\n  - 'apps/**/*.ts'\n---\n\n"
FILES = ["apps/web/main.ts", "README.md"]


def make_rule(root: Path, name: str, text: str) -> None:
    """Write one rule file under the rules folder of `root`."""
    path = root / rules_graph.RULES / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def problems(root: Path, files: list[str] | None = None) -> list[str]:
    """What the stage finds in the rules of `root`, the picture left aside."""
    return rules_graph.problems(rules_graph.read_rules(root), FILES if files is None else files)


def test_ac1_a_rule_longer_than_the_limit_is_named_with_its_length(tmp_path: Path) -> None:
    body = "".join(f"- line {n}\n" for n in range(rules_graph.LIMIT))
    make_rule(tmp_path, "agents/long.md", f"# A long rule\n\n{body}")
    make_rule(tmp_path, "agents/short.md", "# A short rule\n\nIt links `agents/long.md`.\n")
    length = rules_graph.LIMIT + 2
    assert problems(tmp_path) == [
        f".claude/rules/agents/long.md:{length}: {length} lines, over the limit of {rules_graph.LIMIT} (split it)"
    ]


def test_ac1_a_rule_at_the_limit_passes(tmp_path: Path) -> None:
    body = "".join(f"- line {n}\n" for n in range(rules_graph.LIMIT - 2))
    make_rule(tmp_path, "agents/full.md", f"# A full rule\n\n{body}")
    assert problems(tmp_path) == []


def test_ac2_a_rule_with_two_headings_is_named(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/two.md", "# One rule\n\ntext\n\n# Another rule\n")
    assert problems(tmp_path) == [".claude/rules/agents/two.md:5: a second top-level heading: one rule per file"]


def test_ac2_a_rule_that_does_not_start_with_its_heading_is_named(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/late.md", f"{SCOPED}Some words first.\n\n# The rule\n")
    make_rule(tmp_path, "agents/none.md", "")
    assert problems(tmp_path) == [
        ".claude/rules/agents/late.md:6: does not start with its heading (`# <the rule>`)",
        ".claude/rules/agents/none.md:1: does not start with its heading (`# <the rule>`)",
    ]


def test_ac2_a_heading_inside_a_code_block_and_a_second_level_heading_are_not_rules(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/code.md", "# The rule\n\n## Why\n\n```bash\n# a comment\n```\n")
    assert problems(tmp_path) == []


def test_ac2_front_matter_never_closed_is_not_a_heading(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/open.md", "---\npaths:\n  - 'a'\n# The rule\n")
    assert problems(tmp_path) == [".claude/rules/agents/open.md:1: does not start with its heading (`# <the rule>`)"]


def test_ac3_a_link_to_a_rule_that_does_not_exist_is_named_where_it_is(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/a.md", "# A\n\nSee `agents/b.md` and `.claude/rules/workflow/gone.md`.\n")
    make_rule(tmp_path, "workflow/c.md", "# C\n\nSee `agents/a.md`.\n")
    assert problems(tmp_path) == [
        ".claude/rules/agents/a.md:3: links `agents/b.md`, which is no rule",
        ".claude/rules/agents/a.md:3: links `workflow/gone.md`, which is no rule",
    ]


def test_ac3_paths_outside_the_rules_are_no_links(tmp_path: Path) -> None:
    text = "# A\n\n`Docs/Quality.md`, `apps/gantt/README.md`, `.claude/skills/x/template.md`, `scripts/agents/y.md`.\n"
    make_rule(tmp_path, "agents/a.md", text)
    assert problems(tmp_path) == []


def test_ac4_a_scoped_rule_nothing_links_whose_paths_match_no_file_is_an_orphan(tmp_path: Path) -> None:
    make_rule(tmp_path, "tests/lost.md", "---\npaths:\n  - 'nowhere/**'\n---\n\n# A lost rule\n")
    make_rule(tmp_path, "tests/self.md", "---\npaths: 'gone/*.py'\n---\n\n# A rule that links `tests/self.md`\n")
    assert problems(tmp_path) == [
        ".claude/rules/tests/lost.md:1: an orphan: no rule links it and its `paths:` match no file, so it never loads",
        ".claude/rules/tests/self.md:1: an orphan: no rule links it and its `paths:` match no file, so it never loads",
    ]


def test_ac4_a_rule_that_loads_or_is_linked_is_no_orphan(tmp_path: Path) -> None:
    make_rule(tmp_path, "tests/every-session.md", "# Read every session\n\nSee `tests/linked.md`.\n")
    make_rule(tmp_path, "tests/scoped.md", f"{SCOPED}# Loads with a TypeScript file\n")
    make_rule(tmp_path, "tests/linked.md", "---\npaths:\n  - 'nowhere/**'\n---\n\n# Reached by its link\n")
    assert problems(tmp_path) == []


@pytest.mark.parametrize(
    ("glob", "path", "expected"),
    [
        ("**/*.ts", "apps/web/main.ts", True),
        ("**/*.ts", "main.ts", True),
        ("*.md", "Docs/Quality.md", True),
        ("/*.md", "Docs/Quality.md", False),
        ("/*.md", "README.md", True),
        ("apps/*/supabase/migrations/**", "apps/gantt/supabase/migrations/1_a.sql", True),
        ("apps/*/supabase/migrations/**", "apps/gantt/x/supabase/migrations/1_a.sql", False),
        ("src/**/*.{ts,tsx}", "src/a/b.tsx", True),
        ("docs/?.md", "docs/a.md", True),
        ("docs/?.md", "docs/ab.md", False),
        ("a.b", "aXb", False),
    ],
)
def test_ac4_paths_match_as_claude_code_reads_them(glob: str, path: str, expected: bool) -> None:
    assert rules_graph.matches(glob, path) is expected


def test_ac5_the_repository_rules_are_each_under_the_limit_and_the_two_big_ones_are_split() -> None:
    rules = rules_graph.read_rules(ROOT)
    over = [rule.name for rule in rules if len(rule.lines) > rules_graph.LIMIT]
    names = {rule.name for rule in rules}
    split = {"database/migration-rollbacks.md", "code-documentation/design-marks.md"}
    assert (over, split <= names) == ([], True)


def test_ac6_the_picture_draws_each_rule_as_a_node_and_each_link_as_an_edge_by_folder(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/gate.md", "# The gate\n\nSee `workflow/commit-messages.md`.\n")
    make_rule(tmp_path, "workflow/commit-messages.md", "# Commits\n\nSee `agents/gate.md`, `agents/gate.md`.\n")
    make_rule(tmp_path, "errors.md", "# Errors\n")
    drawn = rules_graph.picture(rules_graph.read_rules(tmp_path))
    expected = [
        '  subgraph dir_agents ["agents"]',
        '    agents_gate["gate"]',
        "  end",
        '  subgraph dir_workflow ["workflow"]',
        '    workflow_commit_messages["commit-messages"]',
        "  end",
        '  errors["errors"]',
        "  agents_gate --> workflow_commit_messages",
        "  workflow_commit_messages --> agents_gate",
    ]
    assert [line for line in drawn.splitlines() if line.startswith("  ")] == expected


def test_ac6_the_stage_fails_while_the_picture_is_behind_the_files_and_write_brings_it_up(tmp_path: Path) -> None:
    make_rule(tmp_path, "agents/gate.md", "# The gate\n")
    behind = rules_graph.check(tmp_path, FILES, write=False)
    written = rules_graph.check(tmp_path, FILES, write=True)
    current = rules_graph.check(tmp_path, FILES, write=False)
    make_rule(tmp_path, "agents/next.md", "# The next rule\n")
    assert (behind, written, current, rules_graph.check(tmp_path, FILES, write=False)) == (1, 0, 0, 1)


def test_ac6_a_stale_picture_is_named_with_the_command_that_draws_it(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    make_rule(tmp_path, "agents/gate.md", "# The gate\n")
    rules_graph.check(tmp_path, FILES, write=False)
    out = capsys.readouterr()
    expected = f"{rules_graph.PICTURE}:1: the picture is behind the rules: run {rules_graph.COMMAND}\n"
    assert (out.err, out.out) == (expected, "1 rules, 1 findings\n")


def test_the_stage_reads_the_repository_files_and_the_write_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[Path, list[str], bool]] = []

    def record(root: Path, files: list[str], *, write: bool) -> int:
        seen.append((root, files, write))
        return 0

    monkeypatch.setattr(rules_graph, "check", record)
    monkeypatch.setattr(rules_graph, "repository_files", lambda: [ROOT / "README.md"])
    assert (rules_graph.main(["--write"]), seen) == (0, [(ROOT, ["README.md"], True)])
