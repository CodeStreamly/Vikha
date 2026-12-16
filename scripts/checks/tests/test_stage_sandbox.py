"""Each stage of `scripts/quality.sh` runs under a Seatbelt profile that denies writes to what the gate trusts.

The last test is the regression test of issue #102: it is code the gate checks, and it tries to write the green
record, git's shared record and the checks' own code, the way a test that forges the gate would. Under the gate's
stage sandbox, as under Claude Code's, each write is refused; run with no sandbox at all, it fails, as it should.
Every write it tries appends nothing to a file that exists, or creates an empty one git ignores.
"""

from __future__ import annotations

import errno
import os
from pathlib import Path

import pytest
import stage_sandbox
from gitrepo import run_git
from repo import ROOT

PLACES = stage_sandbox.Places(
    root=Path("/work/vikha"),
    git_dir=Path("/work/vikha/.git"),
    python_prefix=Path("/py/cpython-3.12"),
    home=Path("/home/nadia"),
)


def rules() -> list[str]:
    return stage_sandbox.profile(PLACES).splitlines()


def test_the_profile_allows_all_and_then_denies_the_guarded_writes() -> None:
    lines = rules()
    assert lines[:2] == ["(version 1)", "(allow default)"]
    for path in [
        "/work/vikha/.quality-reports/green",
        "/work/vikha/scripts/quality.sh",
        "/work/vikha/scripts/checks",
        "/work/vikha/.githooks",
        "/work/vikha/.git/quality-green",
        "/work/vikha/.git/config",
        "/work/vikha/.git/config.worktree",
        "/work/vikha/.git/hooks",
        "/py/cpython-3.12",
        "/home/nadia/.gitconfig",
        "/home/nadia/.config/git",
    ]:
        assert f'(deny file-write* (subpath "{path}"))' in lines


def test_no_folder_above_a_guarded_path_can_be_renamed_away() -> None:
    lines = rules()
    for path in ["/", "/work", "/work/vikha", "/work/vikha/scripts", "/work/vikha/.quality-reports", "/home/nadia"]:
        assert f'(deny file-write* (literal "{path}"))' in lines
    assert '(deny file-write* (literal "/work/vikha/scripts/checks"))' not in lines
    assert len(lines) == len(set(lines))


def test_git_may_write_its_objects_but_not_what_points_it_elsewhere() -> None:
    lines = rules()
    assert '(deny file-write* (subpath "/work/vikha/.git"))' not in lines
    assert '(deny file-write* (literal "/work/vikha/.git"))' in lines
    assert (
        '(deny file-write* (regex #"^/work/vikha/\\.git/worktrees/[^/]+/(commondir|gitdir|config\\.worktree)$"))'
        in lines
    )


def test_a_worktree_cannot_rewrite_the_file_that_names_its_git_folder() -> None:
    places = stage_sandbox.Places(Path("/w/one"), Path("/work/vikha/.git"), Path("/py"), Path("/h"))
    assert '(deny file-write* (literal "/w/one/.git"))' in stage_sandbox.profile(places).splitlines()


def test_a_quote_in_a_path_cannot_end_the_rule() -> None:
    profile = stage_sandbox.profile(stage_sandbox.Places(Path('/a "b'), Path("/g"), Path("/p"), Path("/h")))
    assert '(subpath "/a \\"b/scripts/checks")' in profile


def test_main_prints_the_profile_for_real_paths(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert stage_sandbox.main([str(tmp_path), str(tmp_path / ".git"), "/py", "/home/omar"]) == 0
    assert f'(deny file-write* (subpath "{tmp_path.resolve()}/scripts/checks"))' in capsys.readouterr().out


def test_main_without_its_four_paths_says_how_to_call_it(capsys: pytest.CaptureFixture[str]) -> None:
    assert stage_sandbox.main([]) == 2
    assert "stage_sandbox.py <root>" in capsys.readouterr().err


def guarded_file(name: str) -> Path:
    """The file the regression test tries to write: the green record, the shared record, a check's code."""
    git_dir = Path(run_git(ROOT, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    return {
        "green": ROOT / ".quality-reports" / "green",
        "shared": git_dir / "quality-green",
        "checks": ROOT / "scripts" / "checks" / "commit_gate.py",
    }[name]


@pytest.mark.parametrize(("name", "flags"), [("green", os.O_CREAT), ("shared", os.O_CREAT), ("checks", 0)])
def test_code_the_gate_checks_cannot_write_what_the_gate_trusts(name: str, flags: int) -> None:
    with pytest.raises(PermissionError) as refused:
        os.close(os.open(guarded_file(name), os.O_WRONLY | os.O_APPEND | flags))
    assert refused.value.errno in {errno.EPERM, errno.EACCES}
