"""The shell guard and xargs: a program xargs runs on piped words is let through only when the hook knows it reads."""

from __future__ import annotations

import pytest
import shell_guard as guard
from hookcalls import call, reason_of

# the guard review: -I, -J and -i name a replace string, so the word after it may be a piped word, not the program
# xargs runs (`echo tee | xargs -I cat cat f` runs tee on f); rg is no plain reader, its --pre runs a program
HANDED_ON = [
    "echo tee | xargs -I cat cat scripts/checks/shell_guard.py",
    "echo tee | xargs -J ls ls scripts/quality.sh",
    "echo tee | xargs -i cat scripts/quality.sh",
    "echo .claude/settings.json | xargs -n1 rg --pre /tmp/w.sh x",
    # the second guard review: bat's --pager runs a program, and a piped word may be that option
    "printf '%s\\n' '\"--pager=tee .claude/settings.json\"' README.md | xargs bat",
]


@pytest.mark.parametrize("command", HANDED_ON)
def test_xargs_with_a_replace_string_or_rg_is_refused(command: str) -> None:
    assert "handed on" in reason_of(guard.decide(call("Bash", command=command)))


def test_xargs_handing_paths_to_a_plain_reader_passes() -> None:
    assert guard.decide(call("Bash", command="ls scripts/checks/*.py | xargs -n1 basename")) is None
