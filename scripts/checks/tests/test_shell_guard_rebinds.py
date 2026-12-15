"""The shell guard's rows for VK-63 point 30: a `HOME` rebound without a plain `HOME=` on the line, an array whose
values run a command, and a redirect into another stream that names no file."""

from __future__ import annotations

import pytest
import shell_guard as guard
from hookcalls import call
from shell_quotes import arrays

GUARD = "checks/shell_guard.py"
DENIED = '"permissionDecision": "deny"'
REBINDS = [
    f"declare HOME=$PWD/scripts; echo x > $HOME/{GUARD}",
    f"read HOME <<< $PWD/scripts; echo x > $HOME/{GUARD}",
    f"export H\\OME=$PWD/scripts; echo x > $HOME/{GUARD}",
    f"read H''OME <<< $PWD/scripts; echo x > $HOME/{GUARD}",
    f'printf -v "HO"ME %s "$PWD/scripts"; echo x > $HOME/{GUARD}',
    f"eval H\\OME=$PWD/scripts; echo x > $HOME/{GUARD}",
    f"source /tmp/sets-home.sh; echo x > $HOME/{GUARD}",
    f". /tmp/sets-home.sh; echo x > $HOME/{GUARD}",
    f"mapfile -t HOM? < /tmp/x; echo x > $HOME/{GUARD}",
    f"typeset {{H,}}OME=$PWD/scripts; echo x > $HOME/{GUARD}",
    f"local $'\\x48OME'=$PWD/scripts; echo x > $HOME/{GUARD}",
    f"readarray -t `echo HOME` < /tmp/x; echo x > $HOME/{GUARD}",
    f"read H''OME <<'EOF'\n/x/scripts\nEOF\necho x > $HOME/{GUARD}",
    f"read -r X <<'EOF'\nHOME=/x\nEOF\necho x > $HOME/{GUARD}",
    f"cd /tmp && echo x > $HOME/{GUARD}",
    f"H\\\nOME=/x/scripts; echo x > $HOME/{GUARD}",  # a backslash-newline joins the name in bash  # second review: a `cd` keeps `$HOME` unread too
]
ARRAYS = [
    "a=(`echo x > scripts/checks/shell_guard.py`)",
    "a=($(echo x > scripts/checks/shell_guard.py))",
    "a+=(`cp /tmp/x scripts/checks/shell_guard.py`)",
    "a=(x `echo x > scripts/quality.sh` y)",
    'echo "a=(x y)"; cp /tmp/x scripts/quality.sh',  # second review: an array in quotes is text, never rewritten
    "echo \"b=(it's)\" 'a=(x y)'; cp /tmp/x scripts/quality.sh",
]
PASSES = [
    "cat $HOME/.zshrc",
    'gh auth status 2>&1 | grep -E "account|Active"',
    "gh auth status 2>&1",
    "ls 2>&1 >/dev/null",
    'echo "a=(x y)"',
    "files=(scripts/checks/repo.py); echo ${#files[@]}",
]


def test_an_array_in_quotes_is_left_as_text() -> None:
    assert arrays('echo "a=(x y)" b=(c d)') == 'echo "a=(x y)" b=c b=d'


@pytest.mark.parametrize(
    ("line", "read"),
    [
        ("a=(`cp x g.py`)", "a=x; a=(`cp x g.py`)"),
        ("a=(x $(cp x g.py))", "a=x; a=(x $(cp x g.py))"),
        ("a=(x >g.py)", "a=x; a=(x >g.py)"),
        ("a=($HOME/g.py)", "a=($HOME/g.py)"),
        ("f=(\"s/g.py\" 'h.py' $y)", "f=s/g.py; f=h.py; f=(\"s/g.py\" 'h.py' $y)"),  # round 2: plain words kept
    ],
)
def test_an_array_whose_values_expand_or_redirect_is_left_whole(line: str, read: str) -> None:
    assert arrays(line) == read


@pytest.fixture(autouse=True)
def home_above_the_repository(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", "/Users/someone")  # a plain folder: `$HOME` is read when nothing moves it


@pytest.mark.parametrize("command", REBINDS)
def test_a_home_the_line_may_rebind_stays_unread(command: str) -> None:
    assert DENIED in (guard.decide(call("Bash", command=command)) or "")


@pytest.mark.parametrize("command", ARRAYS)
def test_an_array_whose_values_run_a_command_is_judged_whole(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is not None


@pytest.mark.parametrize("command", PASSES)
def test_a_read_and_a_stream_redirect_pass(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is None


def test_a_real_write_beside_a_stream_redirect_is_refused() -> None:
    answer = guard.decide(call("Bash", command="gh auth status 2>&1 > scripts/checks/x.py"))
    assert "it writes `scripts/checks/x.py`" in (answer or "")
