"""Which variable values on a shell line may name the repository's top, for the shell guard (`shell_targets.py`).

The top in `CLAUDE_PROJECT_DIR` runs where it runs anyway; the top in any other variable may make a program read a
file written there (`HOME=.` makes git read `./.gitconfig`, which can run a command through `core.fsmonitor`).
"""

from __future__ import annotations

import os
import re
from dataclasses import replace
from pathlib import Path

from parsing import group, substitute
from shell_commands import Command, bodies
from shell_targets import program, resolve

ASSIGNMENT = re.compile(r"^(\w+)(?:\[[^]]*\])?\+?=(.*)$", re.DOTALL)  # X=v, X+=v, A[0]=v
PROJECT_DIR = "CLAUDE_PROJECT_DIR"
# what can make `CLAUDE_PROJECT_DIR` or `HOME` another name or set it (`declare -n CLAUDE_PROJECT_DIR=HOME`,
# `read HOME`, `printf -v HOME`), run text that does, or move the folder a later relative path starts from (`cd`)
RENAMES = re.compile(
    r"(?<![\w-])(?:declare|typeset|local|eval|source|\.|read|printf|export|mapfile|readarray|cd)(?![\w-])"
)
# a quote, an escape, an expansion, a brace or a glob may spell one of RENAMES or a name otherwise (`de''clare`,
# `$'\x64eclare'`, `d${E}clare`, `{typese,-n}t`, `decla*`, `H\OME`)
SPELLED = re.compile(r"""['"\\$`{}*?\[]""")


HOME_READ = re.compile(r"\$(?:HOME\b|\{HOME\})")
UNREAD_HOME = "HOME_UNREAD"  # a name `guarded.known` does not read: the home is a value the hook cannot read
PLAIN_FOLDER = re.compile(r"/[\w./-]*")
QUOTED_END = re.compile(r"""<<-?\s*(['"])\w+\1""")  # `<<'EOF'`: quotes around a plain word that ends a body


def home_spelled(line: str) -> str:
    """The line with `$HOME` and `${HOME}` written as the home folder (VK-63 point 24), when every `HOME` on it is
    such a read and nothing else on it may set the variable: one set, looped over or named any other way, a rename
    builtin or a `cd` (RENAMES), any quote, escape, other expansion, brace or glob (SPELLED, VK-63 point 30) outside
    a here-document's body and the quotes of its end word, any `HOME` in a body, or a home folder whose name would
    need quoting turns each read into one the hook cannot read (UNREAD_HOME)."""
    home = os.environ.get("HOME", "")
    lines, fed = bodies(line)  # a here-document's body is text fed to a program: only a `HOME` in it counts
    rest = QUOTED_END.sub("<<", HOME_READ.sub("", "\n".join(lines)))
    named = "HOME" in "".join(fed) or "HOME" in rest or "\\\n" in line  # `bodies` reads `\` and a newline as a
    # space, where bash joins the words around them (`H\`, `OME=x`)
    if PLAIN_FOLDER.fullmatch(home) and not (named or RENAMES.search(rest) or SPELLED.search(rest)):
        return HOME_READ.sub(home.replace("\\", "\\\\"), line)  # a replacement string: only `\` is special
    return substitute(HOME_READ, line, lambda read: read.replace("HOME", UNREAD_HOME))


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
