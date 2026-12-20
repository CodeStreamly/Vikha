# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The documents' run: which changes since the last green run let the gate run only the stages that read text."""

from __future__ import annotations

from pathlib import Path

import commit_gate as gate
import docs_run
import pytest
from gitrepo import new_repo, write_file


def after_a_full_run(tmp_path: Path) -> Path:
    repo = new_repo(tmp_path / "repo")
    assert docs_run.record(repo, gate.worktree_tree(repo), None) == 0
    return repo


def test_ac1_a_change_of_rules_and_docs_only_is_a_documents_run(tmp_path: Path) -> None:
    repo = after_a_full_run(tmp_path)
    write_file(repo, ".claude/rules/agents/gate.md", "# A rule\n")
    write_file(repo, "Docs/Quality.md", "# Quality\n")
    write_file(repo, "apps/gantt/README.md", "# The app\n")
    write_file(repo, "CONTRIBUTING.md", "# Contributing\n")
    assert sorted(docs_run.changed(repo) or []) == [
        ".claude/rules/agents/gate.md",
        "CONTRIBUTING.md",
        "Docs/Quality.md",
        "apps/gantt/README.md",
    ]


def test_ac1_after_a_documents_run_the_next_documents_are_counted_from_it(tmp_path: Path) -> None:
    repo = after_a_full_run(tmp_path)
    write_file(repo, "Docs/one.md", "one\n")
    assert docs_run.record(repo, gate.worktree_tree(repo), "1") == 0
    write_file(repo, "Docs/two.md", "two\n")
    assert docs_run.changed(repo) == ["Docs/two.md"]


def test_ac2_any_other_file_changed_asks_for_every_stage(tmp_path: Path) -> None:
    repo = after_a_full_run(tmp_path)
    write_file(repo, "Docs/note.md", "note\n")
    (repo / "a.txt").write_text("two\n")
    assert docs_run.changed(repo) is None


def test_ac2_with_no_green_run_to_start_from_every_stage_runs(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    write_file(repo, "Docs/note.md", "note\n")
    assert docs_run.changed(repo) is None
    assert docs_run.record(repo, gate.worktree_tree(repo), "1") == 1
    assert gate.green_tree(repo) is None


def test_ac2_a_green_tree_git_no_longer_has_asks_for_every_stage_and_says_why(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    shared, _ = gate.shared_trees(repo)
    shared.write_text("0" * 40 + "\n")
    write_file(repo, "Docs/note.md", "note\n")
    assert docs_run.changed(repo) is None
    assert "git cannot compare with the last green tree, so every stage runs" in capsys.readouterr().err


def test_ac2_a_base_written_into_the_run_s_name_is_not_trusted(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    forged = gate.worktree_tree(repo)
    write_file(repo, ".quality-reports/green-run", f"full {forged}\n")
    write_file(repo, "Docs/note.md", "note\n")
    assert docs_run.changed(repo) is None


@pytest.mark.parametrize(
    "path",
    [
        ".claude/skills/check-a-fix/SKILL.md",
        ".claude/settings.md",
        "scripts/checks/notes.md",
        ".github/ISSUE_TEMPLATE/bug.md",
        "apps/gantt/design-system/README.md",
        "apps/gantt/web/src/words.md",
        "Docs/quality.json",
    ],
)
def test_ac4_a_file_read_as_code_or_configuration_is_never_a_document(tmp_path: Path, path: str) -> None:
    repo = after_a_full_run(tmp_path)
    write_file(repo, path, "text\n")
    assert docs_run.changed(repo) is None


def test_ac4_a_document_a_test_names_is_read_as_data_and_asks_for_every_stage(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    write_file(repo, "scripts/checks/tests/test_map.py", 'DOC = "Docs/Quality.md"\n')
    assert docs_run.record(repo, gate.worktree_tree(repo), None) == 0
    write_file(repo, "Docs/Quality.md", "# Quality\n")
    assert docs_run.changed(repo) is None


def test_ac4_a_document_a_test_names_by_its_file_name_alone_asks_for_every_stage(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    write_file(repo, "apps/gantt/server/test/rules.test.ts", "readFileSync(join(RULES, 'gate.md'))\n")
    assert docs_run.record(repo, gate.worktree_tree(repo), None) == 0
    write_file(repo, ".claude/rules/agents/gate.md", "# A rule\n")
    assert docs_run.changed(repo) is None


def test_a_documents_run_whose_tree_holds_more_than_documents_is_not_recorded(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = after_a_full_run(tmp_path)
    (repo / "a.txt").write_text("two\n")
    tree = gate.worktree_tree(repo)
    assert docs_run.record(repo, tree, "1") == 1
    assert gate.green_tree(repo) != tree
    assert "more than documents changed" in capsys.readouterr().err


def test_ac3_a_documents_run_is_recorded_for_the_commit_gate_named_and_said_last(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = after_a_full_run(tmp_path)
    full = gate.worktree_tree(repo)
    write_file(repo, "Docs/note.md", "note\n")
    docs = gate.worktree_tree(repo)
    capsys.readouterr()
    assert docs_run.record(repo, docs, "1") == 0
    assert gate.verdict(repo, "commit") is None
    assert (repo / docs_run.RUN).read_text() == f"docs {docs} {full}\n"
    assert capsys.readouterr().out.startswith("Green on the documents stages (1 documents changed")


def test_ac3_a_full_run_is_recorded_and_named(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    repo = new_repo(tmp_path / "repo")
    tree = gate.worktree_tree(repo)
    assert docs_run.record(repo, tree, None) == 0
    assert (repo / docs_run.RUN).read_text() == f"full {tree}\n"
    assert capsys.readouterr().out.startswith("Green: the commit gate")


def test_a_tree_changed_during_the_run_is_not_recorded(tmp_path: Path) -> None:
    repo = after_a_full_run(tmp_path)
    before = gate.worktree_tree(repo)
    write_file(repo, "Docs/note.md", "note\n")
    assert docs_run.record(repo, before, "1") == 1
    assert (repo / docs_run.RUN).read_text() == f"full {before}\n"


def test_the_command_prints_how_many_documents_changed_or_asks_for_every_stage(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = after_a_full_run(tmp_path)
    monkeypatch.setattr(docs_run, "ROOT", repo)
    write_file(repo, "Docs/note.md", "note\n")
    capsys.readouterr()
    assert docs_run.main(["changed"]) == 0
    assert capsys.readouterr().out == "1\n"
    assert docs_run.main(["record", gate.worktree_tree(repo), "docs", "1"]) == 0
    (repo / "a.txt").write_text("two\n")
    assert docs_run.main(["changed"]) == 1
    assert docs_run.main(["record", gate.worktree_tree(repo)]) == 0
    assert docs_run.main(["record", "tree", "half"]) == 2
