"""The shell guard and readers that write: an output value glued into an option cluster, and rg's --pre program."""

from __future__ import annotations

import pytest
import shell_guard as guard
from hookcalls import call, reason_of

# the guard review 13.12: the glued value was stripped to `uo.claude/...` and never matched the path; rg --pre runs a
# program on each file it reads
WRITES = [
    "sort -uo.claude/settings.json f",
    "sort -o.claude/settings.json f",
    "rg --pre /tmp/w.sh x .claude/settings.json",
    "rg --pre=/tmp/w.sh x scripts/quality.sh",
    # the second guard review: sort's --compress-program runs a program, which may write anything
    "sort --compress-program=sh -S 1 .claude/settings.json",
]


@pytest.mark.parametrize("command", WRITES)
def test_a_reader_that_writes_a_protected_file_is_refused(command: str) -> None:
    assert guard.decide(call("Bash", command=command)) is not None


def test_a_reader_with_plain_options_passes() -> None:
    assert guard.decide(call("Bash", command="rg -n x .claude/settings.json")) is None
    assert "writes" in reason_of(guard.decide(call("Bash", command="sort -o scripts/quality.sh f")))
