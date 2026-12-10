"""A shell command line read the way the shell guard needs it: its simple commands, where each runs, what it is fed.

The line is cut at newlines and at `;`, `&&`, `||`, `|`, `&`, `(` and `)`; a line ending in a backslash goes on. A
here-document's body is taken out of the line and given to the command that opened it (`python3 - <<EOF`), so the
code it carries is judged with that command. `cd` and `pushd` move the folder the commands after them run in. A line
that does not split as shell words (an open quote) is cut at white space instead: a malformed command is still
judged, never waved through.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from parsing import Unparsed, firsts, groups, shell_tokens

BREAKS = frozenset({";", "&&", "||", "|", "&", "|&", "(", ")", ";;"})
ROUGH_TOKEN = re.compile(r"[<>|&;()]+|[^\s<>|&;()]+")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([\w.-]+)\1")
MOVES = frozenset({"cd", "pushd"})


@dataclass
class Command:
    """One simple command: its words, the folder it runs in, and the body of any here-document it reads."""

    words: list[str]
    cwd: Path
    fed: str = ""
    redirects: list[str] = field(default_factory=list)


def bodies(text: str) -> tuple[list[str], list[str]]:
    """The command's lines without here-document bodies, and each line's bodies joined (empty for most lines)."""
    lines: list[str] = []
    fed: list[str] = []
    waiting: list[str] = []
    for line in text.replace("\\\n", " ").split("\n"):
        if waiting:
            if line.strip() == waiting[0]:
                waiting.pop(0)
            else:
                fed[-1] += line + "\n"
            continue
        lines.append(line)
        fed.append("")
        waiting = [found[1] for found in groups(HEREDOC, line)]
    return lines, fed


def tokens(line: str) -> list[str]:
    """The line's shell tokens, or, when it does not parse, its words split at white space and at every operator."""
    found = shell_tokens(line)
    return firsts(ROUGH_TOKEN, line) if isinstance(found, Unparsed) else found


def operator(word: str) -> bool:
    """A redirection operator: `>`, `>>`, `>|`, `&>`, `2>`, `<`, `<<`, `<<<` and the like."""
    return bool(word) and set(word) <= set("<>&|0123456789") and bool({"<", ">"} & set(word))


def split(line: str, cwd: Path, fed: str) -> list[Command]:
    """One line's simple commands, each with the files it redirects into and the bodies it is fed."""
    found = [Command([], cwd)]
    words = tokens(line)
    skip = False
    for index, word in enumerate(words):
        target = words[index + 1] if index + 1 < len(words) else ""
        if skip:
            skip = False
        elif word in BREAKS:
            found.append(Command([], cwd))
        elif operator(word):
            skip = True
            if word.startswith("<<"):
                found[-1].fed += fed if word in {"<<", "<<-"} else target
            elif ">" in word:
                found[-1].redirects.append(target)
        else:
            found[-1].words.append(word)
    return [command for command in found if command.words or command.redirects or command.fed]


def commands(text: str, cwd: Path) -> list[Command]:
    """Every simple command of the line, each with the folder it runs in after the `cd`s before it."""
    lines, fed = bodies(text)
    found: list[Command] = []
    for line, body in zip(lines, fed, strict=True):
        for command in split(line, cwd, body):
            command.cwd = cwd
            if command.words[0:1] and command.words[0] in MOVES and command.words[1:]:
                cwd = (cwd / Path(command.words[-1]).expanduser()).resolve()
            found.append(command)
    return found
