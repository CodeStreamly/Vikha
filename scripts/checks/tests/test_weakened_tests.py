"""The test guard: an edit may not take assertions out of a test or switch a case off; `@knownIssue` passes.

The cases of the hook it ports (block-test-weakening, write-family.sh) first, then Python's own forms.
"""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest
import weakened_tests as guard
from gitrepo import new_repo, run_git
from hookcalls import call, edit, reason_of, write
from parsing import Json

TS = "apps/gantt/web/test/unit/a.test.ts"
PY = "apps/gantt/tests/unit/test_a.py"
TWO = "assert.equal(a, 1);\nassert.equal(b, 2);"
ONE = "assert.equal(a, 1);"


@pytest.mark.parametrize(
    ("path", "old", "new"),
    [
        (TS, TWO, ONE),
        (TS, "expect(a).toBe(1); expect(b).toBe(2);", "expect(a).toBe(1);"),
        (TS, "t.assert.ok(a);", "run(a);"),
        (PY, "assert a == 1\nassert b == 2\n", "assert a == 1\n"),
        (PY, "with pytest.raises(ValueError):\n    run()\n", "run()\n"),
        (PY, "assert_saved(a)\n", "save(a)\n"),
    ],
)
def test_fewer_assertions_are_refused(path: str, old: str, new: str) -> None:
    assert "removes 1 assertion(s)" in reason_of(guard.decide(edit(path, old, new)))


@pytest.mark.parametrize(
    ("path", "old", "new"),
    [
        (TS, "it('x', () => {", "it.skip('x', () => {"),
        (TS, "describe('x', () => {", "describe.only('x', () => {"),
        (TS, "test('x', () => {", "test.todo('x', () => {"),
        (TS, "it('x', () => {", "xit('x', () => {"),
        (TS, "void test('x', () => {", "void test('x', { skip: true }, () => {"),
        (PY, "def test_a():", "@pytest.mark.skip\ndef test_a():"),
        (PY, "def test_a():", "@pytest.mark.xfail(reason='later')\ndef test_a():"),
        (PY, "def test_a():\n    run()", "def test_a():\n    pytest.skip('later')\n    run()"),
    ],
)
def test_switching_a_case_off_is_refused(path: str, old: str, new: str) -> None:
    assert "switches a case off" in reason_of(guard.decide(edit(path, old, new)))


@pytest.mark.parametrize(
    "event",
    [
        edit(TS, ONE, TWO),
        edit(TS, ONE, "assert.equal(a, 2);"),
        edit(TS, "it.skip('x', () => {", "it('x', () => {"),
        edit(TS, TWO, f"/** @knownIssue money - the rounding waits */\n{ONE}"),
        edit("apps/gantt/web/src/main.ts", TWO, ONE),
        edit("apps/gantt/web/test/README.md", TWO, ONE),
        write(TS, ONE),
        call("Bash", command="echo"),
    ],
)
def test_other_edits_pass(event: dict[str, Json]) -> None:
    assert guard.decide(event) is None


def test_a_write_that_adds_a_skip_is_refused() -> None:
    assert "switches a case off" in reason_of(guard.decide(write(PY, "@pytest.mark.skip\ndef test_a(): ...\n")))


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("apps/gantt/tests/unit/test_plan.py", True),
        ("apps/gantt/tests/support.py", True),
        ("apps/gantt/web/test/fixtures.ts", True),
        ("apps/gantt/web/src/plan.test.ts", True),
        ("plugins/x/a.spec.ts", True),
        ("scripts/checks/weakened_tests.py", False),
        ("apps/gantt/gantt/domain/plan.py", False),
    ],
)
def test_test_files_by_convention(path: str, expected: bool) -> None:
    assert guard.is_test(path) is expected


def test_assertions_moved_to_a_changed_test_file_of_the_folder_pass(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = repo / "tests"
    folder.mkdir()
    (folder / "test_a.py").write_text("def test_x():\n    assert a == 1\n    assert b == 2\n    assert c\n")
    (folder / "test_old.py").write_text("assert c\n")
    run_git(repo, "add", "--all")
    run_git(repo, "commit", "-q", "-m", "tests")
    (folder / "test_b.py").write_text("def test_x():\n    assert a == 1\n")
    (folder / "test_d.py").write_text("assert b == 2\n")  # one line here, the other there: no single file took both
    (repo / "test_e.py").write_text("assert a == 1\nassert b == 2\n")  # outside the folder: not where it went
    assert guard.decide(edit(str(folder / "test_a.py"), "    assert a == 1\n", ""), repo) is None
    both = edit(str(folder / "test_a.py"), "    assert a == 1\n    assert b == 2\n", "")
    assert "removes 2 assertion(s)" in reason_of(guard.decide(both, repo))
    unchanged = edit(str(folder / "test_a.py"), "    assert c\n", "")  # only in a file HEAD already had
    assert "removes 1 assertion(s)" in reason_of(guard.decide(unchanged, repo))


def test_a_move_inside_a_worktree_is_read_from_the_worktree_s_own_repository(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")  # the main checkout, where the hook runs; its worktrees are ignored there
    (repo / ".gitignore").write_text(".claude/worktrees/\n")
    run_git(repo, "add", "--all")
    run_git(repo, "commit", "-q", "-m", "ignore worktrees")
    run_git(repo, "worktree", "add", "-q", "-b", "w", str(repo / ".claude" / "worktrees" / "w"))
    tree = repo / ".claude" / "worktrees" / "w"
    folder = tree / "tests"
    folder.mkdir()
    (folder / "test_a.py").write_text("def test_x():\n    assert a == 1\n")
    run_git(tree, "add", "--all")
    run_git(tree, "commit", "-q", "-m", "tests")
    (folder / "test_b.py").write_text("def test_x():\n    assert a == 1\n")
    assert guard.decide(edit(str(folder / "test_a.py"), "    assert a == 1\n", ""), repo) is None


def committed_tests(repo: Path, files: dict[str, str]) -> Path:
    """Write `files` into `tests/` of a fresh repository that ignores its worktrees, commit them, return the folder."""
    (repo / ".gitignore").write_text(".claude/worktrees/\n")
    folder = repo / "tests"
    folder.mkdir()
    for name, text in files.items():
        (folder / name).write_text(text)
    run_git(repo, "add", "--all")
    run_git(repo, "commit", "-q", "-m", "tests")
    return folder


def worktree(repo: Path) -> Path:
    """A worktree of `repo` on a new branch, where the hook trusts one: `.claude/worktrees/w`."""
    tree = repo / ".claude" / "worktrees" / "w"
    run_git(repo, "worktree", "add", "-q", "-b", "w", str(tree))
    return tree


TEST_A = "def test_x():\n    assert r == []\n"
TEST_B = "def test_y():\n    assert r == []\n"


def refusal(repo: Path, test_file: Path, line: str) -> str:
    """The guard's reason, judged from the checkout `repo`, for an Edit that turns `line` of `test_file` into a pass."""
    return reason_of(guard.decide(edit(str(test_file), line, "    pass\n"), repo))


def branch_case(tmp_path: Path, files: dict[str, str]) -> tuple[Path, Path]:
    """A checkout with `files` and an empty conftest committed in `tests/`, and its worktree `w` on a new branch."""
    repo = new_repo(tmp_path / "repo")
    committed_tests(repo, {**files, "conftest.py": ""})
    return repo, worktree(repo)


def worktree_refusal(repo: Path, tree: Path, line: str) -> str:
    """The guard's reason for dropping `line` from the worktree's test_a, with conftest first in `git status`."""
    (tree / "tests" / "conftest.py").write_text("x = 1\n")  # first in `git status`, which strips its leading space
    return refusal(repo, tree / "tests" / "test_a.py", line)


def test_a_worktree_head_moved_to_an_empty_commit_gives_no_baseline(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    committed_tests(
        repo, {"test_a.py": "def test_x():\n    assert a == 1\n", "test_b.py": "def test_y():\n    assert a == 1\n"}
    )
    tree = repo / ".claude" / "worktrees" / "g"
    run_git(repo, "worktree", "add", "-q", "--detach", str(tree), "HEAD")
    empty = run_git(tree, "commit-tree", "4b825dc642cb6eb9a060e54bf8d69288fbee4904", "-m", "empty").strip()
    run_git(tree, "update-ref", "--no-deref", "HEAD", empty)  # the agent moves the worktree's own HEAD
    assert "removes 1 assertion(s)" in refusal(repo, tree / "tests" / "test_a.py", "    assert a == 1\n")


def test_a_line_the_worktree_branch_committed_is_no_move(tmp_path: Path) -> None:
    repo, tree = branch_case(tmp_path, {"test_a.py": "def test_x():\n    assert r == []\n"})
    (tree / "tests" / "test_b.py").write_text("def test_y():\n    assert r == []\n")
    run_git(tree, "add", "--all")
    run_git(tree, "commit", "-q", "-m", "an unrelated test")  # committed on the branch: no move made just now
    (tree / "tests" / "test_b.py").write_text("def test_y():\n    assert r == []\n\n")
    assert "removes 1 assertion(s)" in worktree_refusal(repo, tree, "    assert r == []\n")


def test_a_line_the_branch_dropped_and_wrote_back_is_no_move(tmp_path: Path) -> None:
    files = {"test_a.py": "def test_x():\n    assert r == []\n", "test_b.py": "def test_y():\n    assert r == []\n"}
    repo, tree = branch_case(tmp_path, files)
    (tree / "tests" / "test_b.py").write_text("def test_y():\n    pass\n")
    run_git(tree, "commit", "-q", "-am", "drop it on the branch")
    (tree / "tests" / "test_b.py").write_text("def test_y():\n    assert r == []\n")  # main held it: nothing moved
    assert (repo / "tests" / "test_b.py").read_text() == TEST_B  # the very line main holds
    assert (tree / "tests" / "test_a.py").read_text() == TEST_A
    assert "removes 1 assertion(s)" in worktree_refusal(repo, tree, "    assert r == []\n")


def test_a_main_copy_without_a_head_gives_a_worktree_no_baseline(tmp_path: Path) -> None:
    repo, tree = branch_case(tmp_path, {"test_a.py": "def test_x():\n    assert r == []\n"})
    run_git(repo, "checkout", "-q", "--orphan", "empty")  # the main copy's HEAD names no commit
    (tree / "tests" / "test_b.py").write_text("def test_y():\n    assert r == []\n")
    assert "removes 1 assertion(s)" in worktree_refusal(repo, tree, "    assert r == []\n")


def test_a_nested_repository_that_is_no_worktree_of_the_checkout_gives_no_baseline(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")  # the agent could make its own repository inside, with any HEAD it likes
    folder = committed_tests(new_repo(repo / "nest"), {"test_a.py": "def test_x():\n    assert a == 1\n"})
    (folder / "test_b.py").write_text("def test_x():\n    assert a == 1\n")
    assert "removes 1 assertion(s)" in refusal(repo, folder / "test_a.py", "    assert a == 1\n")


def two_committed_tests(tmp_path: Path) -> tuple[Path, Path]:
    """Make a repository with two committed test files, each holding one assertion.

    Args:
        tmp_path: The folder the repository is made in.

    Returns:
        The repository and its tests folder.
    """
    repo = new_repo(tmp_path / "repo")
    return repo, committed_tests(
        repo, {"test_a.py": "def test_x():\n    assert a == 1\n", "test_b.py": "def test_y():\n    assert a == 1\n"}
    )


def test_a_planted_git_file_pointing_at_the_checkout_gives_no_baseline(tmp_path: Path) -> None:
    repo, folder = two_committed_tests(tmp_path)
    (folder / ".git").write_text(f"gitdir: {repo / '.git'}\n")  # same common dir, but no worktree of the checkout
    assert "removes 1 assertion(s)" in refusal(repo, folder / "test_a.py", "    assert a == 1\n")


def test_a_worktree_registered_by_hand_outside_the_worktrees_folder_gives_no_baseline(tmp_path: Path) -> None:
    files = {"test_a.py": "def test_x():\n    assert a == 1\n", "test_b.py": "def test_y():\n    assert a == 1\n"}
    repo = new_repo(tmp_path / "repo")
    folder = committed_tests(repo, files)
    admin = repo / ".git" / "worktrees" / "fake"  # what `git worktree add` writes, written by hand
    admin.mkdir(parents=True)
    (admin / "gitdir").write_text(f"{folder / '.git'}\n")
    (admin / "commondir").write_text("../..\n")
    (admin / "HEAD").write_text(run_git(repo, "rev-parse", "HEAD").strip() + "\n")
    (folder / ".git").write_text(f"gitdir: {admin}\n")
    assert "removes 1 assertion(s)" in refusal(repo, folder / "test_a.py", "    assert a == 1\n")


def test_a_decoy_file_does_not_count_as_where_assertions_moved(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    folder = repo / "tests"
    folder.mkdir()
    (folder / "test_a.py").write_text("def test_x():\n    assert a == 1\n")
    (folder / "test_c.py").write_text("assert a == 1\n")
    run_git(repo, "add", "--all")
    run_git(repo, "commit", "-q", "-m", "tests")
    gone = edit(str(folder / "test_a.py"), "    assert a == 1\n", "")
    (folder / "notes.txt").write_text("assert a == 1\n")  # not a test file
    assert "removes 1 assertion(s)" in reason_of(guard.decide(gone, repo))
    (folder / "test_c.py").write_text("assert a == 1\nassert z\n")  # changed, but HEAD already held the line
    assert "removes 1 assertion(s)" in reason_of(guard.decide(gone, repo))
    (folder / "test_b.py").write_text("# assert a == 1 was here\n")  # inside another line, not the line itself
    assert "removes 1 assertion(s)" in reason_of(guard.decide(gone, repo))
    (folder / "test_b.py").write_text("assert a == 1\n")  # took one copy of the line; the edit removes two
    twice = edit(str(folder / "test_a.py"), "    assert a == 1\n    assert a == 1\n", "")
    assert "removes 2 assertion(s)" in reason_of(guard.decide(twice, repo))


def test_the_hook_prints_the_deny(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(edit(TS, TWO, ONE))))
    assert guard.main(["weakened_tests.py", "hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
