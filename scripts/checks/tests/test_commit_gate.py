"""The commit gate: what fingerprint a green run leaves, and which commits and pushes the hook stops."""

from __future__ import annotations

import json
from pathlib import Path
from typing import TypedDict

import commit_gate as gate
import pytest
from git_calls import FALLBACK, HERE, Places, unquote
from gitrepo import new_repo, run_git
from parsing import Json, deny
from pydantic import TypeAdapter


class Decision(TypedDict):
    permissionDecision: str
    permissionDecisionReason: str


class Answer(TypedDict):
    hookSpecificOutput: Decision


ANSWER = TypeAdapter(Answer)


def payload(command: str, cwd: Path) -> str:
    call: dict[str, Json] = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd)}
    return json.dumps(call)


def test_the_fingerprint_does_not_depend_on_what_is_staged(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("two\n")
    unstaged = gate.worktree_tree(repo)
    run_git(repo, "add", "a.txt")
    assert gate.worktree_tree(repo) == unstaged
    assert unstaged != gate.head_tree(repo)


def test_the_fingerprint_takes_untracked_files_and_leaves_ignored_ones(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    clean = gate.worktree_tree(repo)
    assert clean == gate.head_tree(repo)
    (repo / "ignored").mkdir()
    (repo / "ignored" / "log.txt").write_text("noise\n")
    assert gate.worktree_tree(repo) == clean
    (repo / "new.txt").write_text("new\n")
    assert gate.worktree_tree(repo) != clean


def test_a_repository_with_no_commit_and_no_index_has_a_fingerprint(tmp_path: Path) -> None:
    run_git(tmp_path, "init", "-q")
    (tmp_path / "a.txt").write_text("one\n")
    assert len(gate.worktree_tree(tmp_path)) == 40


def test_the_fingerprint_leaves_the_real_index_alone(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "new.txt").write_text("new\n")
    gate.worktree_tree(repo)
    assert run_git(repo, "status", "--porcelain") == "?? new.txt"


def test_no_green_run_stops_a_commit(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / ".quality-reports").mkdir()
    (repo / ".quality-reports" / "green").write_text("")  # a full run that has begun and not ended green
    reason = gate.verdict(repo, "commit")
    assert reason is not None
    assert "no full green run" in reason


def test_a_commit_of_the_green_tree_passes_and_a_change_after_it_does_not(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("two\n")
    assert gate.record(repo) == 0
    assert gate.verdict(repo, "commit") is None
    (repo / "a.txt").write_text("three\n")
    reason = gate.verdict(repo, "commit")
    assert reason is not None
    assert "changed since" in reason


def test_after_committing_the_green_tree_the_push_passes(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("two\n")
    gate.record(repo)
    assert gate.verdict(repo, "push") is not None  # HEAD is still the old tree
    run_git(repo, "commit", "-q", "-am", "second")
    assert gate.verdict(repo, "push") is None


def test_a_run_whose_files_changed_meanwhile_records_nothing(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    before = gate.worktree_tree(repo)
    (repo / "a.txt").write_text("edited during the run\n")
    assert gate.record(repo, before) == 1
    assert gate.green_tree(repo) is None
    assert gate.record(repo, gate.worktree_tree(repo)) == 0
    assert gate.green_tree(repo) == gate.worktree_tree(repo)


@pytest.mark.parametrize(
    ("command", "found"),
    [
        ("git commit -m 'x'", [("commit", None)]),
        ("git add -A && git commit -m x && git push origin main", [("commit", None), ("push", None)]),
        ("git -C /some/where commit -m x", [("commit", "/some/where")]),
        ("git --no-pager -c core.editor=true commit", [("commit", None)]),
        ("cd /a && cd '/b c' && git push", [("push", HERE)]),  # unquoted it reads `cd /b`: judged as here
        ("cd /a && cd /b && git push", [("push", "/b")]),
        ("git status && git log", []),
        ("git log --grep commit", []),  # `commit` as a search word after a subcommand: no commit
        ("echo git commit", [("commit", None)]),  # words, not a commit: the hook errs on the side of looking
        ("legit commit", []),
        ("git commit-tree HEAD^{tree}", []),
        ("grep -F -e 'Bash(git commit:*)' settings.json", []),  # a quoted pattern a reader only searches for
        ('jq .ask s.json | grep -c "git push"', []),
        ("grep 'git commit' notes; git commit -m x", [("commit", None)]),
        ("echo 'git commit -m x' | sh", [("commit", HERE)]),  # a call in quotes counts here (VK-63 point 5)
        ("grep -l 'git push' *.sh | xargs bash", [("push", HERE)]),
        ('grep "$(git commit -m x)" f', [("commit", HERE)]),  # substitution inside double quotes runs
        ('grep "`git push`" f', [("push", HERE)]),
        ('grep \\"x; git commit -m y; echo \\" f', [("commit", None)]),  # escaped quotes quote nothing
        ("grep x #'\ngit commit -m y\necho '", [("commit", HERE)]),  # a quote in a comment: read as open
        ("grep x <<E\ngrep 'z\nE\ngit commit -m y\necho '", [("commit", HERE)]),  # one in a heredoc body too
        ("echo \"; grep \"; 'git' commit -m x", [("commit", HERE)]),  # a separator inside quotes fakes a head
        ("'git' commit -m x", [("commit", HERE)]),  # a quoted program name still runs
        ('"git" push', [("push", HERE)]),
        ("grep 'a|b' 'git commit' f", [("commit", HERE)]),  # a quote holding a separator: nothing is blanked
    ],
)
def test_the_commands_the_hook_looks_at(command: str, found: list[tuple[str, str | None]]) -> None:
    assert gate.actions(command) == [(verb, (where,)) for verb, where in found]


@pytest.mark.parametrize(
    ("command", "places"),
    [
        ("cd /a && cd /b && git commit", ("/b",)),
        ("cd /a; git commit", (FALLBACK, None, "/a")),  # the cd may fail: settled by whether /a exists
        ("cd /a && cd /b; git commit", (FALLBACK, None, "/a", "/b")),
        ("cd /w && cat > /tmp/m <<'EOF'\nfix: x\nEOF\ngit commit -F /tmp/m", (FALLBACK, None, "/w")),  # \n is ;
        ("(cd /a); git push", (None, "/a")),  # a subshell keeps its cd
        ("cd /a && git log | head -8 && git commit", ("/a",)),  # a pipe after the cd leaves the cd in force
        ("cd /a | cat && git commit", (None, "/a")),  # a cd inside a pipeline may stay in it
        ("true || cd /a && git commit", (None, "/a")),  # a cd after || may be skipped
    ],
)
def test_a_call_after_a_cd_it_does_not_depend_on_may_run_in_each_folder(command: str, places: Places) -> None:
    assert [where for _, where in gate.actions(command)] == [places]


def test_unquote_keeps_a_word_that_does_not_parse() -> None:
    assert unquote("'open") == "'open"
    assert unquote("''") == ""
    assert unquote('"/a b"') == "/a b"


def test_the_hook_denies_a_commit_without_a_green_run(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    reason = gate.hook(payload("git commit -m x", repo), repo)
    assert reason is not None
    assert reason.startswith("commit gate (commit)")
    answer = ANSWER.validate_json(deny(reason))
    assert answer["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert answer["hookSpecificOutput"]["permissionDecisionReason"] == reason


def test_the_hook_lets_a_green_commit_and_ordinary_commands_through(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert gate.hook(payload("ls -la", repo), repo) is None
    assert gate.hook(payload("git status", repo), repo) is None
    gate.record(repo)
    assert gate.hook(payload("git commit -m x", repo), repo) is None


def test_a_push_after_a_green_commit_in_the_same_command_passes(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    (repo / "a.txt").write_text("two\n")
    gate.record(repo)
    assert gate.hook(payload("git add -A && git commit -m x && git push origin main", repo), repo) is None
    reason = gate.hook(payload("git push origin main", repo), repo)  # HEAD is still the old tree
    assert reason is not None
    assert reason.startswith("commit gate (push)")
    reason = gate.hook(payload("'git' push; git commit -am x", repo), repo)  # a push before the commit: judged as one
    assert reason is not None
    assert reason.startswith("commit gate (push)")
    (repo / "a.txt").write_text("three\n")
    reason = gate.hook(payload("git commit -am x && git push", repo), repo)
    assert reason is not None
    assert reason.startswith("commit gate (commit)")


def test_the_hook_ignores_another_repository_and_a_folder_outside_any(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    other = new_repo(tmp_path / "other")
    assert gate.hook(payload("git commit -m x", other), repo) is None
    assert gate.hook(payload(f"git -C {other} commit -m x", repo), repo) is None
    assert gate.hook(payload(f"cd {repo} && git commit -m x", other), repo) is not None
    outside = tmp_path / "plain"
    outside.mkdir()
    assert gate.hook(payload("git commit -m x", outside), repo) is None
    assert gate.hook(payload("git -C /no/such/folder commit", outside), repo) is None


def test_a_folder_the_gate_cannot_read_counts_as_this_repository(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")  # these once crashed the gate; now each commit is judged as one here
    assert gate.hook(payload(f"cd {repo} && git -C ~+ commit -m x", tmp_path), repo) is not None
    answers = [gate.hook(payload(f"git -C {folder} commit -m x", repo), repo) for folder in ("~-", "~no-such-user-x")]
    assert len([answer for answer in answers if answer is not None]) == 2


@pytest.mark.parametrize(
    "spelled",
    [
        *("git -C $HOME/{name} commit", "git -C ${{HOME}}/{name} commit", "cd $HOME/{name} && git commit -m x"),
        *('git -C "$PWD" commit', "git -C $(pwd) commit -m x", "git -C `pwd` commit", "git -C $X commit"),
        *("git -C $(realpath $(pwd)) commit -m x", "git -C $(dirname $(pwd))/x commit", "git -C $(a $(b $(c))) commit"),
        *("git -C $(a $(b $(c $(d)))) commit", "git -C $(a $(b $(c $(d $(e))))) commit -m x"),  # too deep: fail closed
    ],
)
def test_a_folder_spelled_with_home_pwd_or_a_substitution_is_judged(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, spelled: str
) -> None:
    repo = new_repo(tmp_path / "repo")
    monkeypatch.setenv("HOME", str(tmp_path))
    assert gate.actions_in(spelled.format(name="repo"), repo, repo)[:1] == ["commit"]


def test_a_quoted_git_counts_as_one_in_this_repository_wherever_it_points(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    other = new_repo(tmp_path / "other")
    assert gate.hook(payload(f"cd {repo} && 'git' commit -m x", other), repo) is not None
    assert gate.hook(payload(f"git -C {other} commit -m x; 'git' push", other), repo) is not None


def test_a_cd_that_may_not_take_effect_leaves_the_call_in_the_starting_folder(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    other = new_repo(tmp_path / "other")
    assert gate.hook(payload("cd /no/such/folder; git commit -m x", repo), repo) is not None
    assert gate.hook(payload(f"(cd {other}); git commit -m x", repo), repo) is not None
    assert gate.hook(payload(f"cd {other} && git commit -m x", other), repo) is None


def test_a_quoted_push_before_a_commit_is_still_judged_as_a_push(tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")  # nothing green: whichever call is judged first is named
    reason = gate.hook(payload("'git' push; git commit -am x", repo), repo)
    assert reason is not None
    assert reason.startswith("commit gate (push)")


@pytest.mark.parametrize("text", ["not json", "[]", '{"tool_input": "x"}', '{"tool_input": {"command": 1}}'])
def test_the_hook_lets_through_what_is_not_a_bash_call(text: str, tmp_path: Path) -> None:
    repo = new_repo(tmp_path / "repo")
    assert gate.hook(text, repo) is None


def test_the_hook_without_a_cwd_uses_the_current_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    repo = new_repo(tmp_path / "repo")
    monkeypatch.chdir(repo)
    call: dict[str, Json] = {"tool_input": {"command": "git push"}}
    assert gate.hook(json.dumps(call), repo) is not None


def test_the_command_line(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    repo = new_repo(tmp_path / "repo")
    monkeypatch.setattr(gate, "ROOT", repo)
    assert gate.main(["check"]) == 1
    assert gate.main(["tree"]) == 0
    tree = capsys.readouterr().out.strip().splitlines()[-1]
    assert gate.main(["record", tree]) == 0
    assert gate.main(["check"]) == 0
    (repo / "a.txt").write_text("two\n")
    assert gate.main(["record", tree]) == 1
    assert gate.main(["record"]) == 0
    capsys.readouterr()
    (repo / "a.txt").write_text("three\n")  # HEAD's tree was green once, so a push would pass: a commit of this
    monkeypatch.setattr("sys.stdin", _Stdin(payload("git commit -am x", repo)))
    assert gate.main(["hook"]) == 0
    assert "deny" in capsys.readouterr().out
    monkeypatch.setattr("sys.stdin", _Stdin(payload("ls", repo)))
    assert gate.main(["hook"]) == 0
    assert capsys.readouterr().out == ""
    assert gate.main(["nonsense"]) == 2


class _Stdin:
    def __init__(self, text: str) -> None:
        self.text = text

    def read(self) -> str:
        return self.text
