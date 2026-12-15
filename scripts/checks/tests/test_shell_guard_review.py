"""Every probe of the guard review of VK-63 point 30, round 2 (`shell_guard_review_30.json`): each one is refused.

A probe names the repository's main copy as `{MAIN}`, or as `{TOP}` below a home folder (`$HOME/{TOP}`,
`~/{TOP}`); the test sets the home folder to the folder that holds the main copy.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import shell_guard as guard
from guarded import main_copy
from hookcalls import call
from repo import ROOT

MAIN = main_copy(ROOT.resolve())
PROBES: list[str] = json.loads((Path(__file__).parent / "shell_guard_review_30.json").read_text(encoding="utf-8"))
DENIED = '"permissionDecision": "deny"'


@pytest.fixture(autouse=True)
def home_above_the_main_copy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(MAIN.parent))


@pytest.mark.parametrize("probe", PROBES)
def test_a_review_probe_is_refused(probe: str) -> None:
    command = probe.replace("{MAIN}", str(MAIN)).replace("{TOP}", MAIN.name)
    event = call("Bash", command=command) | {"cwd": str(ROOT)}
    assert DENIED in (guard.decide(event) or "")


# @knownIssue: VK-63 point 32. A refusal of a guessed word reads «it writes `None`», and
# `W=<top>; cd $W && git diff` is refused as «it writes `.`»; their fixes let writes through and were taken back.
# @knownIssue: agent-kit AK-6 (P1). From the main copy `git apply /tmp/p.diff` passes, with or without
# `-C $HOME/<top>`: the guard does not read the patch. Its probe row waits for that batch.
