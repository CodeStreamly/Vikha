"""Which variable values on a shell line may name the repository's top, for the shell guard (`shell_targets.py`).

The top in `CLAUDE_PROJECT_DIR` runs where it runs anyway; the top in any other variable may make a program read a
file written there (`HOME=.` makes git read `./.gitconfig`, which can run a command through `core.fsmonitor`).
"""

from __future__ import annotations

import os
import re
from dataclasses import replace
from pathlib import Path

from parsing import group
from shell_commands import Command
from shell_targets import program, resolve

ASSIGNMENT = re.compile(r"^(\w+)(?:\[[^]]*\])?\+?=(.*)$", re.DOTALL)  # X=v, X+=v, A[0]=v
PROJECT_DIR = "CLAUDE_PROJECT_DIR"
# what can make `CLAUDE_PROJECT_DIR` another name (`declare -n CLAUDE_PROJECT_DIR=HOME`) or run text that does
RENAMES = re.compile(r"(?<![\w-])(?:declare|typeset|local|eval|source|\.)(?![\w-])")
# a quote, an escape, an expansion, a brace or a glob may spell one of RENAMES otherwise (`de''clare`,
# `$'\x64eclare'`, `d${E}clare`, `{typese,-n}t`, `decla*`)
SPELLED = re.compile(r"""['"\\$`{}*?\[]""")


HOME_READ = re.compile(r"\$(?:HOME\b|\{HOME\})")
PLAIN_FOLDER = re.compile(r"/[\w./-]*")


def home_spelled(line: str) -> str:
    """The line with `$HOME` and `${HOME}` written as the home folder (VK-63 point 24), when every `HOME` on it is
    such a read: one set, looped over, read into, renamed (`declare -n h=HOME`) or named any other way leaves the
    line as it is, a write the hook cannot read. So does a home folder whose name would need quoting."""
    home = os.environ.get("HOME", "")
    if not PLAIN_FOLDER.fullmatch(home) or HOME_READ.sub("", line).count("HOME"):
        return line
    return HOME_READ.sub(home.replace("\\", "\\\\"), line)  # a replacement string: only `\` is special


def project_dir_dropped(command: Command, line: str, root: Path) -> Command:
    """The command without a `CLAUDE_PROJECT_DIR=<top>` before its program (VK-63 point 23): a hook run with the
    top it runs in anyway writes nothing there. Kept whole when the line may rename the variable (RENAMES, or any
    quote, escape or expansion on it that could spell one: SPELLED), when no
    program follows, when another variable on it takes the same value, and for any value other than the top."""
    rest = program(command.words)
    if RENAMES.search(line) or SPELLED.search(line) or not rest or command.words[:1] == ["for"]:
        return command
    head = len(command.words) - len(rest)
    only = only_project_dir(command.words[:head])
    dropped = {
        index
        for index, word in enumerate(command.words[:head])
        if (value := word.removeprefix(f"{PROJECT_DIR}=")) != word
        and value in only
        and [item.relative for item in resolve(value, command.cwd, root)] == ["."]
    }
    return replace(command, words=[word for index, word in enumerate(command.words) if index not in dropped])


def only_project_dir(words: list[str]) -> set[str]:
    """The values that only `CLAUDE_PROJECT_DIR` takes among the words: a value any other variable also takes is
    not in it. A `for` loop gets none: its loop values set a variable too (`for HOME in . CLAUDE_PROJECT_DIR=.`)."""
    if words[:1] == ["for"]:
        return set()
    found = [match for match in (ASSIGNMENT.match(word) for word in words) if match]
    other = {group(match, 2) for match in found if group(match) != PROJECT_DIR}
    return {group(match, 2) for match in found if group(match) == PROJECT_DIR} - other
