"""A path an agent names is judged as the file it reaches: case, `..`, symlinks and worktrees give no way around a guard.

Every Write and Edit hook reads its target through `guarded.relative`, so each attempt is tried on the hooks too.
"""

from __future__ import annotations

from pathlib import Path

import config_guard
import content_guard
import guarded
import pytest
import version_guard
from hookcalls import edit, reason_of, write
from shell_commands import commands


def repo(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    (root / ".claude").mkdir(parents=True)
    (root / ".claude/approved-weakenings.json").write_text('{"note": "x", "approved": []}', encoding="utf-8")
    (root / "scripts").mkdir()
    (root / "scripts/quality.sh").write_text('STAGES=(\n  "ruff|.|uv run ruff check"\n)\n', encoding="utf-8")
    (root / "version.txt").write_text("0.1.0\n", encoding="utf-8")
    return root


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (".Claude/Approved-Weakenings.json", ".claude/approved-weakenings.json"),
        ("SCRIPTS/QUALITY.SH", "scripts/quality.sh"),
        ("scripts/../scripts/quality.sh", "scripts/quality.sh"),
        (".claude/worktrees/feature/scripts/quality.sh", "scripts/quality.sh"),
        ("scripts/new-file.sh", "scripts/new-file.sh"),
        ("/elsewhere/quality.sh", None),
    ],
)
def test_a_path_is_the_file_it_reaches(tmp_path: Path, raw: str, expected: str | None) -> None:
    assert guarded.relative(raw, repo(tmp_path)) == expected


def test_a_symlink_is_the_file_it_points_at(tmp_path: Path) -> None:
    root = repo(tmp_path)
    (root / "notes.txt").symlink_to(root / ".claude/approved-weakenings.json")
    assert guarded.relative("notes.txt", root) == ".claude/approved-weakenings.json"


@pytest.mark.parametrize(
    ("relative", "globs", "expected"),
    [
        ("scripts/checks/size.py", guarded.GUARDS, True),
        ("Scripts/Checks/SIZE.py", guarded.GUARDS, True),
        ("scripts/checks/tests/test_size.py", guarded.GUARDS, False),
        ("apps/gantt/web/tsconfig.json", guarded.GUARDS, True),
        ("tsconfig.json", guarded.GUARDS, True),
        ("apps/gantt/web/lint/rules/noAny.ts", guarded.GUARDS, True),
        ("apps/gantt/web/src/main.ts", guarded.PROTECTED, False),
        ("apps/gantt/pyproject.toml", guarded.PROTECTED, True),
        ("CHANGELOG.md", guarded.PROTECTED, True),
    ],
)
def test_globs_match_whole_paths_with_case_ignored(relative: str, globs: tuple[str, ...], expected: bool) -> None:
    assert guarded.matches(relative, globs) is expected


def test_a_folder_covers_the_guards_inside_it() -> None:
    assert guarded.covers(".", guarded.PROTECTED) is True
    assert guarded.covers("Scripts", guarded.PROTECTED) is True
    assert guarded.covers("apps/gantt/web/src", guarded.PROTECTED) is False


def test_a_case_variant_of_the_approvals_is_refused_by_every_write_hook(tmp_path: Path) -> None:
    root = repo(tmp_path)
    event = write(str(root / ".Claude/Approved-Weakenings.json"), "{}")
    assert "only he writes it" in reason_of(config_guard.decide(event, root))
    assert "only he writes it" in reason_of(content_guard.decide(event, root))


def test_a_case_variant_of_a_gate_is_still_judged(tmp_path: Path) -> None:
    root = repo(tmp_path)
    event = edit(str(root / "Scripts/Quality.SH"), '  "ruff|.|uv run ruff check"\n', "")
    assert "scripts/quality.sh makes a quality check weaker" in reason_of(config_guard.decide(event, root))


def test_a_case_variant_of_a_release_file_is_refused(tmp_path: Path) -> None:
    root = repo(tmp_path)
    assert "release-please" in str(version_guard.decide(write(str(root / "VERSION.txt"), "9.9.9\n"), root))
    assert "release-please" in str(version_guard.decide(write(str(root / "docs/Changelog.MD"), "x"), root))


def test_a_worktree_copy_of_a_gate_is_judged_as_the_gate(tmp_path: Path) -> None:
    root = repo(tmp_path)
    copy = root / ".claude/worktrees/feature/scripts"
    copy.mkdir(parents=True)
    (copy / "quality.sh").write_text((root / "scripts/quality.sh").read_text(encoding="utf-8"), encoding="utf-8")
    event = edit(str(copy / "quality.sh"), '  "ruff|.|uv run ruff check"\n', "")
    assert "scripts/quality.sh makes a quality check weaker" in reason_of(config_guard.decide(event, root))


def test_a_command_line_splits_into_its_commands_and_folders(tmp_path: Path) -> None:
    (tmp_path / "sub").mkdir()  # bash may skip any cd, so the commands after it are judged in both folders
    found = commands("cd sub && cat <<-EOF > out.txt\nbody line\n\tEOF\necho 'open", tmp_path)
    assert [(c.words, c.cwd.name, c.redirects, c.fed) for c in found] == [
        (["cd", "sub"], tmp_path.name, [], ""),
        (["cat"], tmp_path.name, ["out.txt"], "body line\n"),
        (["cat"], "sub", ["out.txt"], "body line\n"),
        (["echo", "'open"], tmp_path.name, [], ""),
        (["echo", "'open"], "sub", [], ""),
    ]


def test_a_here_string_feeds_its_text(tmp_path: Path) -> None:
    assert [c.fed for c in commands("python3 <<< 'print(1)' 2>&1", tmp_path)] == ["print(1)"]
