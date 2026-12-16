"""Commit messages: the Conventional shape, breaking changes found in the diff, and the hooks that ask for both."""

from __future__ import annotations

import io
import json
from pathlib import Path

import breaking
import commit_message as cm
import pytest
from gitrepo import new_repo, run_git
from repo import ROOT

GOOD = "feat(VK-16): the server answers its version"
LINKED = f"{GOOD}\n\nRefs #52"  # a feat commit names its board issue (test_commit_message_issues.py)


@pytest.mark.parametrize(
    "message",
    [
        GOOD,
        "feat(#52): the tasks come from the board",
        "docs: open-source project files",
        "fix(VK-3)!: payments keep their date\n\nBREAKING CHANGE: run the 0007 migration by hand.",
        "chore(deps): newer prettier\n# a comment git drops\n",
        "\n\nci: check pull request titles\n\n\n",
        'Revert "feat(VK-3): something"',
        "Merge branch 'main' into feature",
        "fixup! feat(VK-3): something",
        f"{GOOD}\n{cm.SCISSORS}\nanything under the scissors",
    ],
)
def test_a_conventional_message_passes(message: str) -> None:
    assert cm.problems(message) == []


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("", "the message is empty"),
        ("# only a comment", "the message is empty"),
        ("VK-3: board page", "the first line `VK-3: board page` is not `<type>(<scope>): <subject>`"),
        ("feature(VK-3): board", "`feature` is not a type; use one of feat, fix,"),
        ("feat(Board Page): board", "the scope `Board Page` is neither a task's issue (#52) nor one lowercase word"),
        ("feat(#5x): board", "the scope `#5x` is neither a task's issue (#52) nor one lowercase word"),
        ("feat(VK-3): ", "the subject is empty"),
        ("feat(VK-3): Board page", "the subject starts with a capital letter"),
        ("feat(VK-3): board page.", "the subject ends with a full stop"),
        ("feat: " + "x" * 100, "the first line is 106 characters; keep it to 100"),
        ("feat(VK-3): board\nmore text", "the first line must be followed by an empty line"),
    ],
)
def test_a_wrong_message_says_why(message: str, expected: str) -> None:
    found = cm.problems(message)
    assert len(found) == 1
    assert found[0].startswith(expected)


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("feat(VK-8)!: sign-in", True),
        ("feat(VK-8): sign-in\n\nBREAKING CHANGE: set the client id.", True),
        ("feat(VK-8): sign-in\n\nBREAKING-CHANGE: set the client id.", True),
        ("feat(VK-8): sign-in\n\nNot a BREAKING CHANGE: here", False),
        ("feat(VK-8): sign-in", False),
        ("", False),
    ],
)
def test_breaking_is_marked_by_the_bang_or_the_footer(message: str, expected: bool) -> None:
    assert cm.marked_breaking(message) is expected


def diff_of(path: str, added: list[str] = [], removed: list[str] = []) -> str:  # noqa: B006
    lines = [f"diff --git a/{path} b/{path}", f"--- a/{path}", f"+++ b/{path}", "@@ -1 +1 @@"]
    return "\n".join([*lines, *(f"-{r}" for r in removed), *(f"+{a}" for a in added)]) + "\n"


def created_diff(path: str, added: list[str]) -> str:
    lines = [f"diff --git a/{path} b/{path}", "new file mode 100644", "--- /dev/null", f"+++ b/{path}", "@@ -0,0 +1 @@"]
    return "\n".join([*lines, *(f"+{a}" for a in added)]) + "\n"


def deleted_diff(path: str) -> str:
    return f"diff --git a/{path} b/{path}\n--- a/{path}\n+++ /dev/null\n@@ -1 +1 @@\n"


def test_the_diff_is_read_file_by_file_even_where_a_line_looks_like_a_header() -> None:
    diff = diff_of("a.sql", ["-- added comment"], ["-- removed comment", "++ odd"]) + deleted_diff("gone.py")
    files = breaking.files_of(diff + "+stray line outside any file\n")
    assert files["a.sql"].added == ["-- added comment"]
    assert files["a.sql"].removed == ["-- removed comment", "++ odd"]
    assert "gone.py" in files


@pytest.mark.parametrize(
    ("diff", "expected"),
    [
        (diff_of("apps/gantt/.env.example", ["NEW_KEY=", "export OTHER=1", "# NOT_A_KEY="]), 2),
        (diff_of("apps/gantt/.env.example", ["MOVED=1"], ["MOVED=0"]), 0),
        (created_diff("deploy/.env.example", ["VIKHA_PORT=63200", "DATABASE_URL="]), 0),  # a new example asks nothing
        (created_diff("deploy/.env.example", ["A=1"]) + diff_of("apps/gantt/.env.example", ["NEW_KEY="]), 1),
        (diff_of("apps/gantt/gantt/infrastructure/migrations/0007_x.sql", ["ALTER TABLE t DROP COLUMN c;"]), 1),
        (diff_of("migrations/0007_x.sql", ["alter table t rename column a to b;"]), 1),
        (diff_of("db/migrations/0007_x.sql", ["ALTER TABLE t ALTER COLUMN c TYPE bigint;"]), 1),
        (diff_of("db/migrations/0007_x.sql", ["CREATE TABLE t (id int); -- never DROP it"]), 0),
        (diff_of("db/migrations/0007_x.txt", ["DROP TABLE t;"]), 0),
        (diff_of("apps/gantt/gantt/interface/http.py", [], ['        elif path == "/api/rates":']), 1),
        (diff_of("src/mcp.ts", [], ["server.registerTool('list_tasks', {"]), 1),
        (
            diff_of("src/a.ts", ["app.get('/api/plan', h)"], []) + diff_of("src/b.ts", [], ["app.get('/api/plan', h)"]),
            0,
        ),
        (diff_of("apps/gantt/tests/test_http.py", [], ['get(url + "/health")']), 0),
        (diff_of("web/src/a.test.ts", [], ["fetch('/api/plan')"]), 0),
        (diff_of("README.md", [], ["`/api/plan`"]), 0),
    ],
)
def test_breaking_changes_are_found_in_the_diff(diff: str, expected: int) -> None:
    assert len(breaking.breaking_reasons(diff)) == expected


def test_the_verdict_says_exactly_what_to_write() -> None:
    breaking = diff_of("apps/gantt/.env.example", ["NEW_KEY="])
    reason = cm.verdict("feat(VK-2): settings", breaking)
    assert reason is not None
    assert "apps/gantt/.env.example adds the setting NEW_KEY" in reason
    assert "`BREAKING CHANGE: <what someone who hosts Vikha must do>`" in reason
    assert f"for example `{cm.EXAMPLE}`" in reason
    assert cm.verdict("feat(VK-2)!: settings\n\nRefs #52", breaking) is None
    assert cm.verdict(LINKED, "") is None


@pytest.mark.parametrize(
    ("command", "expected"),
    [
        (f'git commit -m "{GOOD}"', GOOD),
        (f"git add -A && git commit -am '{GOOD}' && git push", GOOD),
        (f'git commit -m "{GOOD}" -m "Body."', f"{GOOD}\n\nBody."),
        (f'git commit --message "{GOOD}"', GOOD),
        (f'git commit "--message={GOOD}"', GOOD),
        (f'git commit "-m{GOOD}"', GOOD),
        (f"git commit -m \"$(cat <<'EOF'\n{GOOD}\n\nBody.\nEOF\n)\"", f"{GOOD}\n\nBody."),
        ("git commit", None),
        ("git commit -m", None),
        ("git commit -m 'unclosed", None),
    ],
)
def test_the_message_is_read_from_the_command(command: str, expected: str | None) -> None:
    assert cm.message_in(command) == expected


def call(**fields: object) -> str:
    return json.dumps(fields)


def payload(command: str, cwd: Path) -> str:
    return call(tool_name="Bash", tool_input={"command": command}, cwd=str(cwd))


def a_new_setting(repo: Path) -> None:
    """The repository's `.env.example`, committed, gains a setting: a breaking change (a new example file is not)."""
    (repo / ".env.example").write_text("FIRST=1\n")
    run_git(repo, "add", ".env.example")
    run_git(repo, "commit", "-q", "-m", "an example")
    (repo / ".env.example").write_text("FIRST=1\nSECOND=2\n")


def test_the_hook_judges_a_commit_in_its_repository(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    a_new_setting(repo)
    assert cm.hook(payload(f'git commit -m "{LINKED}"', repo), repo) is not None
    assert cm.hook(payload(f'git commit -m "{GOOD}!"', repo), repo) is not None
    assert cm.hook(payload('git commit -m "feat!: first setting" -m "Refs #52"', repo), repo) is None
    assert cm.hook(payload("git commit", repo), repo) is None


@pytest.mark.parametrize(
    "stdin",
    [
        "not json",
        "[1]",
        call(tool_input="no"),
        call(tool_input={"command": 7}),
        call(tool_input={"command": "git status"}),
    ],
)
def test_the_hook_lets_other_calls_run(stdin: str) -> None:
    assert cm.hook(stdin) is None


def test_the_hook_leaves_another_repository_alone(tmp_path: Path) -> None:
    other = new_repo(tmp_path / "other")
    assert cm.hook(payload('git commit -m "bad message"', other), ROOT) is None


ELSEWHERE = [
    'cd {other} && git add a.txt && git commit -q -m "vikha: a note"',
    "cd {other}; cat > /tmp/m <<'EOF'\nvikha: a note\nEOF\ngit commit -F /tmp/m",
    'git -C {other} commit -q -m "vikha: a note"',
]
MAYBE_HERE = [
    'git commit -q -m "vikha: a note"',
    'cd {other}\ngit add a.txt; git commit -q -m "vikha: a note"',  # after a newline the cd may fail when it runs
    'cd $X && git commit -m "bad"',  # a folder the hook cannot read: judged as here
    'cd /no/such/folder; git commit -m "bad"',  # a cd that fails leaves the call where it started
    '(cd {other}); git commit -m "bad"',  # a subshell's cd stays in it
    'cd /no/such && cd {other}; git commit -m "bad"',  # the second cd never ran
    'cd {other} | true; git commit -m "bad"',
]


def answer_beside(other: Path, line: str) -> str | None:
    """The hook's answer, in this repository, to a line that may name `other`, a repository of its own."""
    return cm.hook(payload(line.format(other=new_repo(other)), ROOT), ROOT)


@pytest.mark.parametrize("line", ELSEWHERE)
def test_a_commit_that_runs_in_another_repository_is_not_judged(tmp_path: Path, line: str) -> None:
    assert answer_beside(tmp_path / "other", line) is None


@pytest.mark.parametrize("line", MAYBE_HERE)
def test_a_commit_that_may_run_here_is_judged(tmp_path: Path, line: str) -> None:
    assert "commit message:" in (answer_beside(tmp_path / "other", line) or "")


def test_a_commit_after_a_cd_and_a_semicolon_is_told_how_to_chain_it(tmp_path: Path) -> None:
    assert (answer_beside(tmp_path / "o", 'cd {other} && b; git commit -m "x"') or "").endswith("before the call.")


def test_a_long_folder_before_a_git_call_is_read_in_linear_time() -> None:
    folder = "~/" + "a" * 4000  # once read with nested repeats: a path of 40 letters took minutes
    assert cm.hook(payload(f"git -C {folder} config --get core.hooksPath; echo push", ROOT), ROOT) is None


def test_the_hook_runs_without_a_cwd_and_in_a_repository_with_no_commit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_git(tmp_path, "init", "-q")
    (tmp_path / "a.txt").write_text("one\n")
    monkeypatch.chdir(tmp_path)
    stdin = call(tool_input={"command": "git commit -m 'bad message'"})
    assert cm.hook(stdin, tmp_path.resolve()) is not None


def test_git_commit_msg_hook_reads_the_file_and_the_staged_diff(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    a_new_setting(repo)
    run_git(repo, "add", ".env.example")
    message = tmp_path / "MSG"
    message.write_text(f"{LINKED}\n")
    assert cm.commit_msg(message, repo) == 1
    message.write_text("feat(VK-2)!: first setting\n\nRefs #52\n")
    assert cm.commit_msg(message, repo) == 0


def test_a_range_of_commits_is_checked_one_by_one(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    repo = new_repo(tmp_path / "repo")
    base = run_git(repo, "rev-parse", "HEAD")
    (repo / "b.txt").write_text("b\n")
    run_git(repo, "add", "b.txt")
    run_git(repo, "commit", "-q", "-m", LINKED)
    assert cm.commit_range(base, "HEAD", repo) == 0
    (repo / "c.txt").write_text("c\n")
    run_git(repo, "add", "c.txt")
    run_git(repo, "commit", "-q", "-m", "Added c")
    assert cm.commit_range(base, "HEAD", repo) == 1
    assert "2 commits, 1 with a message to fix" in capsys.readouterr().out


def test_after_a_forced_push_every_commit_since_the_fork_is_checked(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "chore: the commit the push replaced")
    old = run_git(repo, "rev-parse", "HEAD")
    run_git(repo, "reset", "-q", "--hard", "HEAD~1")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "Added a commit under the new head")
    run_git(repo, "commit", "-q", "--allow-empty", "-m", "chore: the new head")
    assert cm.commit_range(old, "HEAD", repo) == 1
    assert cm.commit_range("2d392dc681cd58ca6c9431a0ea5b09a01f570b24", "HEAD", repo) == 1


def test_main_runs_each_mode(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = new_repo(tmp_path / "repo")
    monkeypatch.chdir(repo)
    (tmp_path / "MSG").write_text(LINKED)
    assert cm.main(["msg", str(tmp_path / "MSG")]) == 0
    assert cm.main(["range", "HEAD", "HEAD"]) == 0
    assert cm.main(["title", GOOD]) == 0
    assert cm.main(["title", "Update things"]) == 1
    assert cm.main([]) == 2
    monkeypatch.setattr("sys.stdin", io.StringIO(payload("git commit -m 'Bad'", ROOT)))
    assert cm.main(["hook"]) == 0
    assert '"permissionDecision": "deny"' in capsys.readouterr().out
    monkeypatch.setattr("sys.stdin", io.StringIO("not json"))
    assert cm.main(["hook"]) == 0
    assert capsys.readouterr().out == ""
