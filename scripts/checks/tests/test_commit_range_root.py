"""A history that starts again: its first commit holds every file, and none of that is a change to an older copy."""

from __future__ import annotations

from pathlib import Path

import commit_message as cm
from gitrepo import new_repo, run_git

MIGRATIONS = "apps/gantt/server/migrations"
DROP = "ALTER TABLE payments ALTER COLUMN due_by_contract DROP NOT NULL;\n"


def commit_a_dropped_column(repo: Path, message: str) -> None:
    """Commit a migration that drops a column's NOT NULL: a change the check calls breaking."""
    migrations = repo / MIGRATIONS
    migrations.mkdir(parents=True)
    (migrations / "0003_payment_without_date.sql").write_text(DROP)
    run_git(repo, "add", "-A")
    run_git(repo, "commit", "-q", "-m", message)


def test_a_new_first_commit_is_judged_by_its_message_not_by_the_files_it_holds(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    old = run_git(repo, "rev-parse", "HEAD")
    run_git(repo, "checkout", "-q", "--orphan", "fresh")
    commit_a_dropped_column(repo, "chore: first commit")
    assert cm.commit_range(old, "HEAD", repo) == 0


def test_a_new_first_commit_with_a_bad_message_is_still_refused(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    old = run_git(repo, "rev-parse", "HEAD")
    run_git(repo, "checkout", "-q", "--orphan", "fresh")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "Initial commit")
    assert cm.commit_range(old, "HEAD", repo) == 1


def test_a_later_commit_that_drops_a_column_still_needs_the_mark(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    old = run_git(repo, "rev-parse", "HEAD")
    commit_a_dropped_column(repo, "chore: a payment may have no date")
    assert cm.commit_range(old, "HEAD", repo) == 1
