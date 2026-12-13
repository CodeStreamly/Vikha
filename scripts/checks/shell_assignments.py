"""Which variable values on a shell line may name the repository's top, for the shell guard (`shell_targets.py`).

The top in `CLAUDE_PROJECT_DIR` runs where it runs anyway; the top in any other variable may make a program read a
file written there (`HOME=.` makes git read `./.gitconfig`, which can run a command through `core.fsmonitor`).
"""

from __future__ import annotations

import re

from parsing import group

ASSIGNMENT = re.compile(r"^(\w+)(?:\[[^]]*\])?\+?=(.*)$", re.DOTALL)  # X=v, X+=v, A[0]=v
PROJECT_DIR = "CLAUDE_PROJECT_DIR"


def only_project_dir(words: list[str]) -> set[str]:
    """The values that only `CLAUDE_PROJECT_DIR` takes among the words: a value any other variable also takes is
    not in it. A `for` loop gets none: its loop values set a variable too (`for HOME in . CLAUDE_PROJECT_DIR=.`)."""
    if words[:1] == ["for"]:
        return set()
    found = [match for match in (ASSIGNMENT.match(word) for word in words) if match]
    other = {group(match, 2) for match in found if group(match) != PROJECT_DIR}
    return {group(match, 2) for match in found if group(match) == PROJECT_DIR} - other
