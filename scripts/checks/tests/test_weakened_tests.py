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
