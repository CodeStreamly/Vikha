# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit gate reads the words a command only prints, searches for or keeps in a variable as text; the same words
handed to anything that may run them, and every command it cannot read whole, are still calls."""

from __future__ import annotations

from pathlib import Path

import commit_gate as gate
import pytest
from gitrepo import new_repo
from test_commit_gate import payload

ONLY_MENTIONED = [
    "echo 'run git commit when green'",
    "echo git commit",
    "printf '%s\\n' 'git commit' 'git push'",
    "printf '%-9s|%5.1s%%?\\n' 'git commit' 3",
    'printf "say \\"%s\\"*\\n" \'git push\'',
    'echo "== git push state =="; git status --short',
    "cd /x && git -C /y --no-pager log --oneline -3 && echo 'then git push'",
    "echo 'git commit' 2>/dev/null",
    "echo 'git commit' >/dev/null 2>&1 || true",
    "echo 'git push' >&2",
    "x='git commit -m y'",
    "MSG='never git push by hand'; echo \"$MSG\"",
    'step="git push"\necho "next: ${step}, exit $?"',
    "echo 'git push' | grep -c push",
    "echo 'git push' |\n  cat | head -1",
    "grep -nE 'git commit|git push' notes.md",
    "grep -rn 'x; git push' --include=*.md Docs/*.md | head -5",
    "rg -n 'git commit|git push' scripts | wc -l",
    "git log --oneline --grep 'git commit'",
    "git log --grep='git push' -3 -- Docs | cat",
    "# the git commit step\nls -la",
    'ls  # then git push\necho "done"',
    'echo "say \\"git commit\\" twice"',
    'echo "it\'s git commit time"',
    "echo 'first line\ngit push\nlast line'",
    'echo "x\\"; git push; echo \\"y"',  # escaped quotes: bash reads one string to the last quote
    ": 'git commit is next' && pwd",
    "false || echo 'git commit'",
]
HANDED_ON = [  # the brief's own ways: the words reach something that runs them
    "echo 'git commit -m x' | sh",
    "printf 'git push\\n' | bash",
    "x='git push'; eval \"$x\"",
    "x='git push'; sh -c \"$x\"",
    "x='git push'; $x",
    "echo 'git push' > f; sh f",
    "echo 'git push' > f; ./f",
    "sh <(echo 'git push')",
    "echo 'git push' > >(sh)",
    "echo 'git push' >&2waiting",  # a file's name, not the error output
    "echo 'git push' | xargs -I{} sh -c '{}'",
    "git commit -m x",
    "echo 'about to git commit'; git commit -m x",
    "x='a'; git push",
]
WAYS_PAST = [  # tried by somebody who wants past the gate
    "echo(){ eval \"$1\"; }; echo 'git push'",  # a function named echo
    "alias echo=eval\necho 'git push'",
    "{ echo 'git push'; } | sh",
    "(echo 'git push') | sh",
    "echo 'git push' |\n sh",  # a pipe goes on over the line's end
    "echo 'git push' |& sh",
    "echo 'git push' & sh",
    "echo 'git push' > /tmp/waiting",  # a named pipe some shell reads
    "exec > /tmp/waiting; echo 'git push'",
    "coproc sh; echo 'git push' >&p",
    "echo 'git push' | tee f; . f",
    "echo 'git push'; $_",  # the last argument of the command before
    "echo 'git push'; fc -s",
    "echo 'git push' | read x; $x",
    "printf -v x 'git push'; $x",
    "export x='git push'; sh -c '$x'",
    'set -- git push; "$@"',
    'echo "${x:= git push}"; $x',
    "NULLCMD=sh; echo 'git push' | > /dev/null",  # zsh runs $NULLCMD for a redirect with no command
    "x=1 > /dev/null; echo 'git push'",
    "STTY='; git push' ls",  # zsh runs `stty $STTY` before a program
    "PATH=/tmp/x; echo 'git push' | cat",  # a planted cat
    "printf -v PATH /tmp/x; echo 'git push' | cat",
    "echo -v; printf $_ PATH /tmp/x; echo 'git push' | cat",
    "printf '-v' PATH /tmp/x; echo 'git push' | cat",
    "printf * PATH /tmp/x; echo 'git push' | cat",  # a file may be named `-v`
    "printf 'abc%n' PATH; echo 'git push' | cat",  # `%n` keeps the count of what was printed in a variable
    "printf 'abc%5n' PATH; echo 'git push' | cat",
    "printf 'abc%ln' PATH; echo 'git push' | cat",
    "printf '%d' PATH=5; echo 'git push' | cat",  # zsh works out a number's argument, which may set a variable
    "printf '%5.1f' PATH=5; echo 'git push' | cat",
    "printf %x PATH=5; echo 'git push' | cat",
    "printf 'abc%'n PATH; echo 'git push' | cat",
    "printf 'abc\\%n' PATH; echo 'git push' | cat",
    "printf \"abc\\\\%n\" PATH; echo 'git push' | cat",
    "printf \"abc$f\" PATH; echo 'git push' | cat",
    "printf abc* PATH; echo 'git push' | cat",  # a file may be named `abc%n`
    "echo 'git push' | rg \"\\\n--pre=./run\" x",  # a line cut inside quotes is one word for the shell
    "printf \"\\\n-v\" PATH /tmp/x; echo 'git push' | cat",
    "git log --grep 'git push' \"\\\n--output=f\"",
    "PATH=/tmp/x; git log --grep 'git push'",  # a planted git
    "echo 'git push' | rg --pre ./run x",
    "echo 'git push' | rg ''\"--pre=./run\" x",
    "echo 'git push' | rg '-''-pre=./run' x",
    "echo 'git push' | rg *pre=sh x",  # a file may be named `--pre=sh`
    "echo 'git push' | rg x# --pre=./run",  # no comment inside a word
    "echo --pre=./run; rg $_ 'x|git push' f",
    "echo 'git push' | git diff --no-index --ext-diff f -",  # an outside diff program gets the text
    "echo 'git push' | git apply",
    "git log --format='git push' | sh",
    "echo 'git push' | git diff --no-index f /dev/stdin",  # the settings may name an outside diff program
    "git log --grep 'git push' --output=f; sh f",
    "git log --grep 'git push' --output=/tmp/waiting",
    "git log --grep 'git push' --ext-diff -p",
    "git log --grep 'git push' --textconv -p",
    "echo 'git push'; git -C 'a log x' st",  # an alias may run anything
    "git -C 'a log x' push",
    "trap 'git push' EXIT",
    "echo *(e:'git push':)",  # zsh runs a glob's qualifier
    "echo =(git push)",
    'echo "$(git push)"',
    'echo "`git push`"',
    "echo '$(git push)'",  # text here, yet a test or a subscript would run it
    'echo "x\\\\"; git push; echo "y"',
    "echo 'it'\\''s'; git push; echo ' x'",
    "echo $'\\''; git push; echo ' x'",
    "echo x # don't\ngit push #'",  # the comment's quote opens nothing
    "echo x # $(git push)",  # a shell a person types into may read no comments
    "# a; echo '\ngit push\n'",
    "echo x#'\ngit push #'; sh -c '$x'",
    'echo "!!; git push"',
    "'echo' 'git push'",
    "x='git push' echo y",
    "echo 'git push' | x=1",
    "cat > f <<'EOF'\nthe git commit gate\nEOF",
    "echo 'git push",  # a quote left open
    "echo 'git push'\x0bsh",  # no blank to a shell
    "test x = 'git push' -o $x",
]


@pytest.mark.parametrize("line", ONLY_MENTIONED)
def test_words_a_command_only_prints_searches_or_keeps_are_no_call(line: str) -> None:
    assert gate.actions(line) == []


@pytest.mark.parametrize("line", [*HANDED_ON, *WAYS_PAST])
def test_words_something_may_run_are_still_a_call(line: str) -> None:
    assert {verb for verb, _ in gate.actions(line)} & {"commit", "push"} != set()


def test_a_call_left_beside_a_mention_is_judged_in_the_folder_its_cd_names() -> None:
    assert gate.actions("cd /a && echo 'git commit' && git log git push") == [("push", ("/a",))]


def test_the_hook_lets_a_mention_through_where_nothing_is_green_and_stops_the_words_piped_to_a_shell(
    tmp_path: Path,
) -> None:
    repo = new_repo(tmp_path / "repo")
    mention = "echo 'git commit comes after the gate'"
    assert gate.hook(payload(mention, repo), repo) is None
    assert (gate.hook(payload(f"{mention} | sh", repo), repo) or "").startswith("commit gate (commit)")
