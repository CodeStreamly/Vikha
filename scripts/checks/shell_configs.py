"""A variable that points a program's config or helper into the repository, for the shell guard (VK-63 points 11, 12).

`HOME=. git status` makes git read `./.gitconfig`, `GIT_CONFIG_GLOBAL=./x` reads `./x`, `GIT_CONFIG_KEY_0=...` sets a
key outright, `BAT_CONFIG_PATH`, `RIPGREP_CONFIG_PATH` and `LESSOPEN` make a reader run what a file the agent wrote
says. Such a variable set to a place in the repository, or to a value the hook cannot read (`$PWD`, `$(pwd)`), is
refused; so is one a loop or `select` sets from words (`for HOME in .`, `for HOME; do` over `set --`). A value
outside the repository (`HOME=/tmp/h`, `GIT_CONFIG_GLOBAL=/dev/null`) passes.

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import re
from pathlib import Path

from shell_commands import Command
from shell_targets import UNKNOWN, resolve

CONFIGS = re.compile(
    r"^(?:HOME|ZDOTDIR|BASH_ENV|ENV|INPUTRC|XDG_CONFIG_\w+|GIT_CONFIG\w*|BAT_CONFIG_\w+|RIPGREP_CONFIG_PATH"
    r"|LESSOPEN|LESSCLOSE|LESSKEY\w*)$"
)
ASSIGNED = re.compile(r"^(\w+)\+?=(.*)$", re.DOTALL)
LOOPS = frozenset({"for", "select"})


def config_reason(command: Command, root: Path) -> str | None:
    """Why the command points a config into the repository, or None."""
    words = command.words
    looped = words[1:2] if words[:1] and words[0] in LOOPS else words[:1] if words[1:2] == ["in"] else []
    if looped and CONFIGS.match(looped[0]):  # the reader drops `select` as a keyword: `HOME in .` is left
        return f"a loop sets `{looped[0]}`, which tells a program where its config is, from words the hook cannot weigh"
    for word in words:
        found = ASSIGNED.match(word)
        if found is None or not CONFIGS.match(found.group(1)):
            continue
        value = found.group(2)
        places = resolve(value, command.cwd, root) if value else []
        if UNKNOWN.search(value) or any(place.relative is not None for place in places):
            return f"`{found.group(1)}={value}` points a program's config where this line may have written it"
    return None
