"""The shell guard after the security review of VK-51: only what bash expands is a substitution, a value set for a
program that the hook cannot read is a place it may write, a glob in a folder may reach the repository through a link
after it, a named `coproc` still runs its command, and `find` deletes from every starting point."""

from __future__ import annotations

from pathlib import Path

import pytest
import shell_guard as guard
from hookcalls import call, output_of, reason_of
from repo import ROOT
from test_shell_reading import answer_to

OTHER_GIT = "/srv/other-repo/.git"  # another repository's: this copy's own `.git` holds the green record, named first

WRITES = [
    # a `$(` or a backquote inside single quotes, or escaped, is text: the command between two quoted pieces runs
    ("echo '$(' ; cp /tmp/x scripts/quality.sh ; echo ')' \\'", "writes `scripts/quality.sh`"),
    ("echo '$(' ; echo x > scripts/quality.sh ; echo ')' \\'", "writes `scripts/quality.sh`"),
    ("echo '`' ; cp /tmp/x scripts/quality.sh ; echo '`' \\'", "writes `scripts/quality.sh`"),
    ('echo "\\$(" ; cp /tmp/x scripts/quality.sh ; echo ")" \\"', "writes `scripts/quality.sh`"),
    ("echo \\$\\( ; tee scripts/quality.sh < x ; echo \\) \\'", "writes `scripts/quality.sh`"),
    # inside double quotes bash still runs it
    ('echo "$(cp /tmp/x scripts/quality.sh)"', "writes `scripts/quality.sh`"),
    # a value set for a program that the hook cannot read may say where it writes (`COVERAGE_FILE`)
    ("COVERAGE_FILE=$(echo scripts/quality.sh) uv run pytest --cov", "a write the hook cannot read"),
    ("COVERAGE_FILE=`echo scripts/quality.sh` uv run pytest --cov", "a write the hook cannot read"),
    ("f=$(echo x) cat scripts/quality.sh", "a write the hook cannot read"),
    ("COVERAGE_FILE=$(echo x); cat scripts/quality.sh", "a write the hook cannot read"),  # may be exported already
    # a shell variable is written through only where a later word uses it, a write the hook cannot read
    ("f=$(grep -rln 'def open_items' scripts/checks/*.py | head -1); cp /tmp/x \"$f\"", "a write the hook cannot"),
    # `coproc NAME` takes a compound command, whose own commands run
    ("coproc X { cp /tmp/x scripts/quality.sh; }", "writes `scripts/quality.sh`"),
    ("coproc X ( cp /tmp/x scripts/quality.sh )", "writes `scripts/quality.sh`"),
    ("coproc X while true; do cp /tmp/x scripts/quality.sh; done", "writes `scripts/quality.sh`"),
    ("coproc cp /tmp/x scripts/quality.sh", "writes `scripts/quality.sh`"),
    # git's repository, work tree or index set to a value the hook cannot read: which files it writes is unknown
    ("GIT_WORK_TREE=$(echo scripts) git checkout quality.sh", "which repository git touches"),
    ("GIT_WORK_TREE=`echo scripts` git restore quality.sh", "which repository git touches"),
    ("GIT_DIR=$X git reset --hard", "which repository git touches"),
    ("env GIT_INDEX_FILE=${I} GIT_COMMON_DIR=x git commit -m x", "which repository git touches"),
    # ... or earlier on the line, by an assignment, `export` or `declare`
    ("export GIT_WORK_TREE=$(echo scripts); git checkout quality.sh", "which repository git touches"),
    ("declare -x GIT_DIR=$X; git reset --hard", "which repository git touches"),
    ("GIT_DIR=$(pwd); export GIT_DIR; git commit -m x", "which repository git touches"),
    ("typeset -x GIT_INDEX_FILE=$Y && git add -A", "which repository git touches"),
    ("GIT_DIR=$X\ngit status; git stash", "which repository git touches"),
    # `find` deletes from every starting point
    ("find /tmp scripts -name quality.sh -delete", "writes `scripts"),
]
PASSES = [
    # a value the hook cannot read, for a variable that never names a place written
    "TEST_DATABASE_URL=$(supabase status -o env | grep DB_URL) uv run pytest scripts/checks",
    # a shell variable set alone writes nothing; only a later write through it would
    "f=$(grep -rln 'def open_items' scripts/checks/*.py | head -1); grep -n 'def open_items' -A30 \"$f\"",
    'e="$PWD"; .venv/bin/python scripts/checks/shell_guard.py hook',  # exported, it is refused (test_shell_guard)
    "GIT_DIR=$(git rev-parse --git-common-dir) git status",  # git reads only
    "GIT_WORK_TREE=/tmp/w git checkout x",  # a value the hook reads is judged as a path
    "export GIT_DIR=$(git rev-parse --git-common-dir); git status; git log -1",  # set for reads only
    "export GIT_DIR=$X; unset GIT_DIR; git stash",  # taken back before git writes
    "GIT_DIR=$X; GIT_DIR=/tmp/r; git stash",  # set again to a value the hook reads
    "X=$(pwd); git stash",  # another variable
    "grep -n '$(' scripts/quality.sh",  # a quoted `$(` is text that bash never runs
    "grep -c '`' scripts/quality.sh; echo '`'",
]


@pytest.mark.parametrize(("command", "named"), [*WRITES, *((line, None) for line in PASSES)])
def test_a_write_the_review_found_is_refused_and_nothing_else(command: str, named: str | None) -> None:
    answer = answer_to(command)
    if named is None:
        assert answer is None
    else:
        assert named in reason_of(answer)


def test_a_delete_hidden_between_quoted_pieces_is_put_to_the_owner(tmp_path: Path) -> None:
    (tmp_path / "a.log").write_text("x")
    output = output_of(answer_to(f"echo '$(' ; rm -rf {tmp_path}/a.log ; echo ')' \\'"))
    assert output["permissionDecision"] == "ask"
    assert f"`{tmp_path.resolve()}/a.log` (outside the repository)" in str(output["permissionDecisionReason"])


def test_a_delete_through_a_link_after_a_globbed_folder_is_refused(tmp_path: Path) -> None:
    (tmp_path / "a").mkdir()
    (tmp_path / "a" / "lnk").symlink_to(ROOT / "scripts")
    assert "a write the hook cannot read" in reason_of(answer_to(f"rm -rf {tmp_path}/*/lnk/checks"))
    for line in ("rm -rf /tmp/*/lnk/sub", "rm -rf /tmp/*/*/sub", "rm -rf /tmp/**/sub", "rm -rf /tmp/a*b/c/d"):
        assert "a write the hook cannot read" in reason_of(answer_to(line))


def test_a_globbed_folder_with_only_the_deleted_name_after_it_is_put_to_the_owner() -> None:
    for line in ("rm -rf /tmp/pytest-of-*/pytest-current", "rm -rf /tmp/build-*/cache", "rm /tmp/notes/*.txt"):
        assert output_of(answer_to(line))["permissionDecision"] == "ask"


def test_find_deletes_from_every_starting_point(tmp_path: Path) -> None:
    assert "(a git repository's own folder)" in reason_of(answer_to(f"find {tmp_path} {OTHER_GIT} -delete"))


@pytest.mark.parametrize(
    ("spelled", "named"),
    [
        ("find -Q {git} -delete", "the hook cannot read"),  # an option it does not know: what follows is unread
        ("find -s -q {git} -delete", "the hook cannot read"),
        ("find -- {git} -delete", "(a git repository's own folder)"),
        ("find -f{git} -delete", "(a git repository's own folder)"),
        ("find -sxf {git} -delete", "(a git repository's own folder)"),
        ("find -HLf{git} -name x -delete", "(a git repository's own folder)"),
        ("find -O2 -D tree -- . {git} -delete", "(a git repository's own folder)"),
    ],
)
def test_find_reads_every_starting_point_after_its_options(tmp_path: Path, spelled: str, named: str) -> None:
    line = spelled.format(git=OTHER_GIT)
    assert named in reason_of(guard.decide({**call("Bash", command=line), "cwd": str(tmp_path)}))


@pytest.mark.parametrize(
    "line", ["find -L -- . -name '*.log' -delete", "find -name '*.log' -delete", "find -x -delete"]
)
def test_find_from_a_folder_outside_the_repository_is_put_to_the_owner(tmp_path: Path, line: str) -> None:
    output = output_of(guard.decide({**call("Bash", command=line), "cwd": str(tmp_path)}))
    assert output["permissionDecision"] == "ask"
    assert f"`{tmp_path.resolve()}` (outside the repository)" in str(output["permissionDecisionReason"])
