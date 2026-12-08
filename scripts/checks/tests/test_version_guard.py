"""The version guard: release-please's files and version fields, and tracked migrations, are not edited by hand."""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
import version_guard as guard
from gitrepo import new_repo, run_git
from parsing import Json

PACKAGE = '{\n  "name": "web",\n  "version": "0.1.0",\n  "private": true\n}\n'


def event(tool: str, **tool_input: Json) -> dict[str, Json]:
    return {"tool_name": tool, "tool_input": tool_input}


def make_repo(tmp_path: Path) -> Path:
    root = new_repo(tmp_path / "repo")
    (root / "web").mkdir()
    (root / "web/package.json").write_text(PACKAGE)
    (root / "migrations").mkdir()
    (root / "migrations/0001_first.sql").write_text("CREATE TABLE t (id int);\n")
    run_git(root, "add", "--all")
    run_git(root, "commit", "-q", "-m", "files")
    return root


@pytest.mark.parametrize(
    "call",
    [
        event("Write", file_path="CHANGELOG.md", content="# Changelog\n"),
        event("Edit", file_path="plugins/vikha-time/CHANGELOG.md", old_string="a", new_string="b"),
        event("Write", file_path=".release-please-manifest.json", content="{}"),
        event("Edit", file_path="version.txt", old_string="0.1.0", new_string="0.2.0"),
    ],
)
def test_release_please_files_are_refused(tmp_path: Path, call: dict[str, Json]) -> None:
    reason = guard.decide(call, make_repo(tmp_path))
    assert reason is not None
    assert "release-please owns versions" in reason


@pytest.mark.parametrize(
    "call",
    [
        event("Edit", file_path="web/package.json", old_string='"0.1.0"', new_string='"0.2.0"'),
        event("Write", file_path="web/package.json", content=PACKAGE.replace("0.1.0", "1.0.0")),
        event("Write", file_path="web/package.json", content='{"name": "web"}'),
        event(
            "MultiEdit",
            file_path="web/package.json",
            edits=[{"old_string": "web", "new_string": "page"}, {"old_string": "0.1", "new_string": "0.9"}],
        ),
    ],
)
def test_a_changed_version_field_is_refused(tmp_path: Path, call: dict[str, Json]) -> None:
    reason = guard.decide(call, make_repo(tmp_path))
    assert reason is not None
    assert "the `version` field changes (0.1.0 ->" in reason


@pytest.mark.parametrize(
    "call",
    [
        event("Edit", file_path="web/package.json", old_string='"private": true', new_string='"private": false'),
        event("Edit", file_path="web/package.json", old_string="private", new_string="internal", replace_all=False),
        event("Edit", file_path="web/package.json", old_string="", new_string="x"),
        event("MultiEdit", file_path="web/package.json", edits=["junk", {"old_string": 1}]),
        event("MultiEdit", file_path="web/package.json", edits="not a list"),
        event("Write", file_path="web/package.json", content=None),
        event("Write", file_path="new/package.json", content='{"version": "1.0.0"}'),
        event("Write", file_path="migrations/0002_second.sql", content="CREATE TABLE u (id int);\n"),
        event("Write", file_path="README.md", content="# Vikha\n"),
        event("Write", file_path="/elsewhere/CHANGELOG.md", content="x"),
        event("Bash", command="echo > CHANGELOG.md"),
        {"tool_name": "Write", "tool_input": "not a dict"},
    ],
)
def test_other_calls_pass(tmp_path: Path, call: dict[str, Json]) -> None:
    assert guard.decide(call, make_repo(tmp_path)) is None


def test_every_occurrence_counts_when_replace_all_is_set(tmp_path: Path) -> None:
    repo = make_repo(tmp_path)
    (repo / "web/package.json").write_text('{"version": "0.1.0", "note": "0.1.0"}')
    call = event("Edit", file_path="web/package.json", old_string="0.1.0", new_string="0.2.0", replace_all=True)
    assert guard.decide(call, repo) is not None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ('{"version": "1.2.3"}', "1.2.3"),
        ('{"version": 3}', None),
        ("[1]", None),
        ('{"version": "1.2.3", broken', "1.2.3"),
        ("not json at all", None),
    ],
)
def test_the_version_is_read_from_json_or_from_broken_text(text: str, expected: str | None) -> None:
    assert guard.version_of(text) == expected


def test_a_tracked_migration_is_never_edited(tmp_path: Path) -> None:
    repo = make_repo(tmp_path)
    for call in (
        event("Edit", file_path="migrations/0001_first.sql", old_string="id", new_string="key"),
        event("Write", file_path="migrations/0001_first.sql", content="DROP TABLE t;\n"),
    ):
        reason = guard.decide(call, repo)
        assert reason is not None
        assert "Write the change as a new migration" in reason


def test_the_hook_denies_with_the_reason(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event("Write", file_path="CHANGELOG.md", content="x"))))
    assert guard.main(["version_guard.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
    assert guard.main(["version_guard.py"]) == 2
