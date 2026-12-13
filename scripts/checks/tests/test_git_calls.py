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
]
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
