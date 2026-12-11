"""A shell command line read the way the shell guard needs it: its simple commands, where each runs, what it is fed.

The line is cut at newlines and at `;`, `&&`, `||`, `|`, `&`, `(` and `)`; a line ending in a backslash goes on, and
so does a quote left open (a multi-line `--body "..."` is one word of text). What a `$(...)` or a backquote holds is
judged as commands of its own, also inside double quotes, where the shell still runs it. A
here-document's body is taken out of the line and given to the command that opened it (`python3 - <<EOF`), so the
code it carries is judged with that command. `cd` and `pushd` move the folder the commands after them run in. A line
that does not split as shell words (an open quote) is cut at white space instead: a malformed command is still
judged, never waved through.
"""

from __future__ import annotations

import re
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

from parsing import Unparsed, firsts, groups, shell_tokens

BREAKS = frozenset({";", "&&", "||", "|", "&", "|&", "(", ")", ";;"})
ROUGH_TOKEN = re.compile(r"[<>|&;()]+|[^\s<>|&;()]+")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([\w.-]+)\1")
MOVES = frozenset({"cd", "pushd"})
SUBSTITUTION = re.compile(r"\$\(|`")
ANSI_C = re.compile(r"\$'")  # bash ends $'a\'b' where shlex does not: such text is never joined across lines
QUOTING = re.compile(r"['\"\\]")
OPENERS = frozenset({"{", "()", "then", "do", "else"})  # words that may stand before a `case` statement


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
    quoted: list[str] = []  # lines of a quote still open: one text with the line that closes it, as the shell reads it
    pending = deque(text.replace("\\\n", " ").split("\n"))
    while pending:
        line = pending.popleft()
        if waiting:
            if line.strip() == waiting[0]:
                waiting.pop(0)
            else:
                fed[-1] += line + "\n"
            continue
        quoted.append(line)
        joined = "\n".join(quoted)
        if isinstance(shell_tokens(joined), Unparsed) and not ANSI_C.search(joined):
            continue
        if ANSI_C.search(joined) and len(quoted) > 1:  # never joined: the first line alone, the rest read again
            pending.extendleft(reversed(quoted[1:]))
            joined = quoted[0]
        lines.append(joined)
        fed.append("")
        waiting = [found[1] for found in groups(HEREDOC, joined)]
        quoted = []
    return [*lines, *quoted], [*fed, *("" for _ in quoted)]  # a quote never closed: each line judged on its own


def substituted(line: str) -> list[str]:
    """The command lines inside the line's `$(...)` and backquotes: they run even inside double quotes."""
    inner: list[str] = []
    index = 0
    while match := SUBSTITUTION.search(line, index):
        end, depth = match.end(), 1
        if match.group() == "`":
            close = line.find("`", end)
            index = len(line) if close < 0 else close + 1
            inner.append(line[end:index].removesuffix("`"))
            continue
        while end < len(line) and depth:
            depth += {"(": 1, ")": -1}.get(line[end], 0)
            end += 1
        held = line[match.end() : end - (depth == 0)]
        inner.append(held)
        if QUOTING.search(held):  # a ")" in quotes or after a backslash may have cut it short: judge the whole rest
            inner.append(line[match.end() :])
        index = end
    return inner


def tokens(line: str) -> list[str]:
    """The line's shell tokens, or, when it does not parse, its words split at white space and at every operator."""
    found = shell_tokens(line)
    return firsts(ROUGH_TOKEN, line) if isinstance(found, Unparsed) else found


def operator(word: str) -> bool:
    """A redirection operator: `>`, `>>`, `>|`, `&>`, `2>`, `<`, `<<`, `<<<` and the like."""
    return bool(word) and set(word) <= set("<>&|0123456789") and bool({"<", ">"} & set(word))


def pattern_off(words: list[str], after: str, closing: str) -> None:
    """Drop a `case` arm's pattern (`/*)`, `;; *)`): text matched against, never a program."""
    if closing != ")":
        return
    if after == ";;":
        words.clear()
    elif "case" in words and words[words.index("case") + 2 : words.index("case") + 3] == ["in"]:
        start = words.index("case")
        before = words[:start]
        heads = [word for at, word in enumerate(before) if word not in OPENERS and before[at + 1 : at + 2] != ["()"]]
        if not heads:  # a case statement: only `{`, a function's `name ()`, `then`, `do` or `else` before it
            del words[start + 3 :]


def split(line: str, cwd: Path, fed: str) -> list[Command]:
    """One line's simple commands, each with the files it redirects into and the bodies it is fed."""
    found = [Command([], cwd)]
    words = tokens(line)
    skip = False
    after = ""  # the break before the command being read
    for index, word in enumerate(words):
        target = words[index + 1] if index + 1 < len(words) else ""
        if skip:
            skip = False
        elif word in BREAKS:
            pattern_off(found[-1].words, after, word)
            after = word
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
        passed = [cwd]  # a substitution runs where its place in the line is: judged in every folder the line visits
        for command in split(line, cwd, body):
            command.cwd = cwd
            if command.words[0:1] and command.words[0] in MOVES and command.words[1:]:
                cwd = (cwd / Path(command.words[-1]).expanduser()).resolve()
                passed.append(cwd)
            found.append(command)
        found.extend(inner for text in substituted(line) for folder in passed for inner in commands(text, folder))
    return found
