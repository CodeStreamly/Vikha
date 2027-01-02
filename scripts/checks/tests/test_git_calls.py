# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Where a commit runs after the `cd`s before it: a pipe holds a `cd` only when the `cd` is in the pipe itself."""

from __future__ import annotations

from pathlib import Path

import commit_gate
import pytest
from git_calls import HERE
from test_commit_message import answer_beside

ELSEWHERE = [
    "cd {other} && printf 'vikha: a note\\n' > msg && git commit -q -m \"vikha: a note\"",
    'cd {other} && git status | head -1 && git commit -q -m "vikha: a note"',  # a later pipe holds no cd
    'cd {other} && git commit -q -m "vikha: say git push in the docs"',  # a message is text git stores
    "cd {other} && git commit -q --message='vikha: say git commit twice'",
    'cd {other} && git commit -q -m "vikha: no expansion here"',  # a plain first message stays text
]
# A program that runs its quoted text (VK-63 point 5): a call inside the quotes may run anywhere, so it counts here.
VERB_TEXT = "git " + "commit -m x"
QUOTED_RUNS = [
    f'cd /tmp/other && script -qc "cd /x; {VERB_TEXT}" /dev/null',
    f'cd /tmp/other && su me -c "cd /x && {VERB_TEXT}"',
    f'cd /tmp/other && timeout 5 env -S "cd /x; {VERB_TEXT}"',
    f'cd /tmp/other && trap "cd /x; {VERB_TEXT}" EXIT',
    f'cd /tmp/other && nohup "cd /x; {VERB_TEXT}"',
    'cd /tmp/other && ssh h "cd /x; git push"',
    "cd /tmp/other && watch 'cd /x; git push'",
    f"cd /tmp/other && flock /tmp/l -c 'cd /x && {VERB_TEXT}'",  # VK-63 point 1: a lock wrapper runs its text
    f"cd /tmp/other && flock -c 'cd /x; {VERB_TEXT}' /tmp/l",
    f'cd /tmp/other && flock /tmp/l bash -lc "cd /x; {VERB_TEXT}"',
    f"cd /tmp/other && osascript -e 'do shell script \"cd /x; {VERB_TEXT}\"'",
    f'cd /tmp/other && git commit -m "$(cd /x; {VERB_TEXT})"',  # a substitution in a message runs
    f'cd /tmp/other && git commit -m "a" -m "{VERB_TEXT}"',  # only the first message is read as text
    f'cd /tmp/other && echo "x; {VERB_TEXT}',  # a quote left open: where the shell reads on is unknown
    # `git commit` as an argument of a program that runs its later arguments: the "message" is code, not text
    f"cd /tmp/other && sh -c 'eval \"$3\"' {VERB_TEXT[:10]} -m 'cd /x && {VERB_TEXT}'",
    f"cd /tmp/other && bash -c 'eval $3' {VERB_TEXT[:10]} -m 'cd /x && {VERB_TEXT}'",
    f"cd /tmp/other && sh -c 'eval \"$3\"' {VERB_TEXT[:10]} -m 'cd /x; git push'",
    f'cd /tmp/other && sh -c \'eval "$3"\' {VERB_TEXT[:10]} -m "cd /x; git push"',
]


@pytest.mark.parametrize("line", QUOTED_RUNS)
def test_a_call_inside_quotes_another_program_runs_counts_here(line: str) -> None:
    assert (HERE,) in [places for _, places in commit_gate.actions(line)]


# Text git stores may still run: an editor, a hook, a function or alias named git, a later call that prints it into
# a shell. The message's verb then counts here.
PUSH = "git -C /x push"
MESSAGE_RUNS = [
    f"GIT_EDITOR=sh git commit -e -m '{PUSH}'",
    f"EDITOR=sh git commit -e -m '{PUSH}'",
    f"X=1 git commit -m '{PUSH}'",  # any assignment before git
    f"git commit --edi -m '{PUSH}'",  # VK-63 point 3: git takes `--edi` for `--edit`
    f"git -c core.editor=sh commit -e -m '{PUSH}'",
    f"git -c core.hooksPath=/tmp/h commit -m '{PUSH}'",
    f"git --no-pager commit -m '{PUSH}'",  # any global option
    f"git(){{ eval \"$3\"; }}; git commit -m '{PUSH}'",
    f"git () {{ :; }}; git commit -m '{PUSH}'",
    f"function git {{ eval \"$3\"; }}; git commit -m '{PUSH}'",
    f"cd /tmp/x && git commit -m '{PUSH}' && git log -1 --format=%s | sh",
    f"alias git='sh -c'; git commit -m '{PUSH}'",
    f"git commit -m '{PUSH}' -e",
    f"git commit -qe -m '{PUSH}'",
    f"git commit --ed -m '{PUSH}'",
    f"git commit -m '{PUSH}' -C HEAD",
    f"git commit -m '{PUSH}' -c HEAD",
    f"git commit -m '{PUSH}' --reuse-message=HEAD",
    f"git commit -m '{PUSH}' --reedit-message HEAD",
    f"git commit -m '{PUSH}' -t f",
    f"git commit -m '{PUSH}' --template=f",
    f"git commit -m '{PUSH}' -F f",
    f"git commit -m '{PUSH}' --file=f",
    f"git commit -m '{PUSH}' > F; chmod +x F; ./F",
    f"git commit -m '{PUSH}'; . F",
    f"git commit -m '{PUSH}'; source F",
    f"git commit -m '{PUSH}'; env F",
    f"git commit -m '{PUSH}'; exec F",
    f"git commit -m '{PUSH}'; xargs F",
    f"VISUAL=sh; git commit -m '{PUSH}'",
    "cd /x && git add a b && git commit -m 'x: git push mentioned'",  # a second git call: fails closed
]


@pytest.mark.parametrize("line", MESSAGE_RUNS)
def test_a_message_that_may_run_counts_here(line: str) -> None:
    assert ("push", (HERE,)) in commit_gate.actions(line)


@pytest.mark.parametrize(
    ("line", "verbs"),
    [
        ('git commit -m "say git push"', ["commit"]),  # the first plain message is text git stores: no call
        ('git commit -q -m "fix(VK-1): say git push in text"', ["commit"]),
        ("echo 'git commit -m ' ; git push ; echo ' x'", ["commit", "push"]),  # quotes misread as a message
    ],
)
def test_only_a_verb_quoted_in_the_first_message_is_text(line: str, verbs: list[str]) -> None:
    assert [verb for verb, _ in commit_gate.actions(line)] == verbs


MAYBE_HERE = [
    # main's UNCHAINED reads the `&` of `2>&1` and `|&` as a background job: the commit is judged here too
    'cd {other} && git add a.txt 2>&1 | tail -1 && git commit -m "bad"',
    'cd {other} && git status |& head -1 && git commit -m "bad"',
    'cd {other} && (git add a.txt) && git commit -m "bad"',  # any paren after the cd: judged here (main's rule)
    'cd {other} | true && git commit -m "bad"',  # the cd runs in the pipe
    'true | cd {other} && git commit -m "bad"',
    'cd {other} |& true && git commit -m "bad"',
    'cd {other} && a | b || git commit -m "bad"',  # runs when the cd failed
    'cd {other} && git add a.txt | tail -1; git commit -m "bad"',  # after `;` the cd may have failed
    'cd {other} && true & git commit -m "bad"',  # a background job holds its cd
    '(cd {other} && true) && git commit -m "bad"',  # a subshell holds its cd
]


QUOTED_PARENS = [  # a quoted or escaped `(` hides nothing: the `)` after it still closes the cd's subshell
    '(cd /tmp/other && echo "(") && git push',
    "(cd /tmp/other && echo '(') && git commit -m \"x: y\"",
    '(cd /tmp/other && echo \\() && git commit -m "x: y"',
    'x=$(cd /tmp/other && echo "(") && git commit -m "x: y"',
    "(cd /tmp/other && echo ${x:-(}) && git push",  # bash reads a paren inside ${...} as text
    "(cd /tmp/other && echo ${x#(}) && git push",
    "(cd /tmp/other && echo `echo (`) && git push",
    "(cd /tmp/other && : <<<(  ) && git push",
    "(cd /tmp/other && [[ a =~ ( ]]) && git push",
    "(cd /tmp/other && true #(\n) && git push",  # a paren inside a comment is no paren
    "(cd /tmp/other && echo $((1)) ) && git push",
    "(cd /tmp/other && cat <(true) ) && git push",
    '(cd /tmp/other && echo "$(echo "(")" ) && git push',  # quotes nest inside `$(`
]


@pytest.mark.parametrize("line", QUOTED_PARENS)
def test_a_quoted_paren_never_keeps_a_contained_cd(line: str) -> None:
    assert None in commit_gate.actions(line)[0][1] or commit_gate.actions(line)[0][1] == (HERE,)


@pytest.mark.parametrize(
    ("line", "judged"), [*((line, False) for line in ELSEWHERE), *((line, True) for line in MAYBE_HERE)]
)
def test_a_commit_is_judged_only_where_the_cds_before_it_may_leave_it_here(
    tmp_path: Path, line: str, judged: bool
) -> None:
    answer = answer_beside(tmp_path / "other", line)
    assert judged or answer is None
    assert not judged or (answer or "").startswith("commit message:")


# What a revision ends with, `^{commit}` or `@{push}`, is a part of its name and no command of git.
REVISIONS = [
    "git rev-parse v1.2.0^{commit}",
    "git log -1 $(git describe)^{commit}",
    'git cat-file -t "$(git describe)^{commit}"',
    'git log -1 --format=%h; for c in HEAD HEAD~1; do echo "$(git diff $c | wc -l)"; done; git rev-parse v1^{commit}',
    "git rev-list --count $(git merge-base HEAD main)..@{push}",
]
AFTER_A_REVISION = [
    (f"git rev-parse $(git describe)^{{commit}} && {VERB_TEXT}", "commit"),
    (f"git log $(git describe)^{{commit}}; cd /tmp/other; {PUSH}", "push"),
    ("git $(git rev-parse v1^{commit}) commit", "commit"),
    ("git $(true) {commit,}", "commit"),
]


@pytest.mark.parametrize("line", REVISIONS)
def test_the_end_of_a_revision_is_no_call(line: str) -> None:
    assert commit_gate.actions(line) == []


@pytest.mark.parametrize(("line", "verb"), AFTER_A_REVISION)
def test_a_call_beside_a_revision_is_still_one(line: str, verb: str) -> None:
    assert [found for found, _ in commit_gate.actions(line)] == [verb]
