"""A shell command line read the way the shell guard needs it: its simple commands, where each runs, what it is fed.

The line is cut at newlines and at `;`, `&&`, `||`, `|`, `&`, `(` and `)`; a line ending in a backslash goes on, and
so does a quote left open (a multi-line `--body "..."` is one word of text). What a `$(...)` or a backquote holds is
judged as commands of its own, also inside double quotes, where the shell still runs it. A
here-document's body is taken out of the line and given to the command that opened it (`python3 - <<EOF`), so the
code it carries is judged with that command. An unquoted reserved word where a command starts (`do`, `then`, `{`,
`coproc`, `select`) runs nothing, so the word after it is the program (after `function`, the function's name; in
`coproc NAME { ...; }` the compound command after the name); a
`case` arm's pattern (`a | /*)`, over lines too) is text matched against, never a command. A quoted word (`"case"`,
`\\case`, `c''ase`, `"|"`) is never a reserved word or an operator, and a `$(...)` that holds a `case` is judged to
the line's end, since a pattern's `)` may look like its close. `cd` and `pushd` move the folder the commands after
them run in. A line that does not split as shell words (an open quote) is cut at white space instead: a malformed
command is still judged, never waved through.
"""

from __future__ import annotations

import re
from collections import deque
from dataclasses import dataclass, field, replace
from itertools import pairwise
from pathlib import Path

from guarded import expanded
from parsing import Unparsed, firsts, groups, shell_tokens
from shell_quotes import ansi, arrays, flattened, substituted

BREAKS = frozenset({";", "&&", "||", "|", "&", "|&", "(", ")", "()", ";;"})  # `f() {`: shlex keeps `()` whole
ROUGH_TOKEN = re.compile(r"[<>|&;()]+|[^\s<>|&;()]+")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([\w.-]+)\1")
MOVES = frozenset({"cd", "pushd"})
ANSI_C = re.compile(r"\$'")  # bash ends $'a\'b' where shlex does not: such text is never joined across lines
KEYWORDS = frozenset({"{", "}", "!", "if", "then", "elif", "else", "fi", "while", "until", "do", "done", "esac"})
KEYWORDS |= {"coproc", "select", "function"}
# an unquoted reserved word where a command starts opens or closes a compound command and runs nothing: the next
# word is the program (`do rm x`, `{ cp a b; }`); after `function` it is the function's name
COMPOUND = KEYWORDS | {"for", "case", "[[", "(("}  # after `coproc NAME`, one of these starts NAME's command
CASE_HEAD = 3  # `case <word> in`
MARK = ""  # set before a quote or a backslash outside quotes: a token holding one was quoted, so no keyword


@dataclass
class Command:
    """One simple command: its words, the folder it runs in, and the body of any here-document it reads."""

    words: list[str]
    cwd: Path
    fed: str = ""
    redirects: list[str] = field(default_factory=list)
    before: str = ""  # the break before the command (`;`, `&&`, `|`...), empty at the line's start
    after: str = ""  # the break after it, empty at the line's end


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


def marked(line: str) -> str:
    """The line with `MARK` before each quote and backslash that quotes (outside other quotes), so the tokens keep
    a trace of their quoting: `"case"`, `\\case` and `c''ase` are words, never the reserved word."""
    out: list[str] = []
    quote, escaped = "", False
    for char in line:
        if escaped:
            escaped = False
        elif quote:
            escaped = quote == '"' and char == "\\"
            quote = "" if char == quote else quote
        elif char in "\\'\"":
            out.append(MARK)
            escaped, quote = char == "\\", "" if char == "\\" else char
        out.append(char)
    return "".join(out)


def plain(word: str) -> str:
    """A token without its quoting trace."""
    return word.replace(MARK, "")


def tokens(line: str) -> list[str]:
    """The line's shell tokens, each quoted one keeping `MARK`, or, when it does not parse, its words split at white
    space and at every operator."""
    found = shell_tokens(marked(line))
    return firsts(ROUGH_TOKEN, line) if isinstance(found, Unparsed) else found


def operator(word: str) -> bool:
    """A redirection operator: `>`, `>>`, `>|`, `&>`, `2>`, `<`, `<<`, `<<<` and the like."""
    return bool(word) and set(word) <= set("<>&|0123456789") and bool({"<", ">"} & set(word))


@dataclass
class Reader:
    """Reads a line's tokens into simple commands; whether a `case` pattern is open goes on to the next line."""

    cwd: Path
    fed: str
    pattern: bool = False  # inside a `case` arm's pattern, up to its `)`: text matched against, never a program
    found: list[Command] = field(default_factory=list)
    skip: bool = False  # the token is a redirect's target, already taken
    depth: int = 0  # inside a `$(` never closed (`flattened` leaves it): its commands are judged on their own
    naming: bool = False  # after `function`: the next word is the function's name, not a program
    casing: bool = False  # the command began with an unquoted `case`
    coproc: bool = False  # after `coproc`: a word then a compound command (`coproc X {`) is that command's name

    def take(self, word: str, target: str) -> None:
        """One token, with the token after it (a redirect's target); a quoted one carries `MARK`."""
        if self.skip:
            self.skip = False
        elif not self.substitution(word):
            self.read(word, target)

    def read(self, word: str, target: str) -> None:
        """A token outside an unclosed `$(`: a break, a redirect, a reserved word or a word of the command."""
        if self.pattern:
            self.pattern = word not in {")", "esac"}  # `(`, `|` and the pattern's own words are text
        elif word in BREAKS:
            self.pattern, self.casing, self.coproc = word == ";;", False, False
            self.found[-1].after = word
            self.found.append(Command([], self.cwd, before=word))
        elif operator(word):
            self.redirect(word, target)
        elif not self.opens(word):
            self.word(word)

    def opens(self, word: str) -> bool:
        """Is it an unquoted reserved word where a command starts (`do`, `{`, `function`)? It runs nothing. In
        `coproc NAME {`, `coproc NAME while`, NAME is a name and the compound command after it starts afresh."""
        words = self.found[-1].words
        if self.coproc and len(words) == 1:
            self.coproc = False
            if word in COMPOUND:
                words.clear()
        if words or word not in KEYWORDS:
            return False
        self.naming, self.coproc = word == "function", word == "coproc"
        return True

    def substitution(self, word: str) -> bool:
        """Is the token part of a `$(...)` that stays one word of its command (`X=$(a | b) program`)?"""
        words = self.found[-1].words
        if self.depth:
            self.depth += {"(": 1, ")": -1}.get(word, 0)
            return True
        if word == "(" and words[-1:] and words[-1].endswith("$"):
            words[-1] += "(...)"
            self.depth = 1
            return True
        return False

    def redirect(self, word: str, target: str) -> None:
        """A redirection: the file it writes into, or the body or text it feeds the command."""
        self.skip = True
        if word.startswith("<<"):
            self.found[-1].fed += self.fed if word in {"<<", "<<-"} else plain(target)
        elif ">" in word:
            self.found[-1].redirects.append(plain(target))

    def word(self, word: str) -> None:
        """A word of the command; an unquoted `case <word> in` runs nothing: the arms' patterns follow it."""
        words = self.found[-1].words
        if self.naming:
            self.naming = False  # `function name`: a name, run only where it is called
            return
        self.casing = self.casing or (not words and word == "case")
        words.append(plain(word))
        if self.casing and word == "in" and len(words) == CASE_HEAD:
            words.clear()
            self.pattern, self.casing = True, False


def split(line: str, reader: Reader) -> list[Command]:
    """One line's simple commands, each with the files it redirects into and the bodies it is fed."""
    reader.found = [Command([], reader.cwd)]
    words = tokens(line)
    for index, word in enumerate(words):
        reader.take(word, words[index + 1] if index + 1 < len(words) else "")
    return [command for command in reader.found if command.words or command.redirects or command.fed]


def option_values(words: list[str], names: frozenset[str]) -> list[str]:
    """The values given to the named options, as `-o value` or `--name=value`."""
    found = [value for option, value in pairwise(words) if option in names]
    return found + [word.split("=", 1)[1] for word in words if word.split("=", 1)[0] in names and "=" in word]


def moved(command: Command, folders: list[Path]) -> list[Path]:
    """The folders the commands after this one may run in: the ones before a `cd` and the ones it leads to. Bash may
    skip a `cd` in many ways (`false && cd`, a pipe, a subshell, an `if` or `while` body, a function, a folder that
    is missing or cannot be entered), so the commands after any `cd` are judged in both (security reviews of the
    shell guard)."""
    if not (command.words[0:1] and command.words[0] in MOVES and command.words[1:]):
        return folders
    target = command.words[-1].split("\0", 1)[0]  # a program's argument ends at a NUL byte
    after = [(folder / (expanded(target, folder) or target)).resolve() for folder in folders]
    return [*folders, *(folder for folder in after if folder not in folders)]


def commands(text: str, cwd: Path) -> list[Command]:
    """Every simple command of the line, once for each folder it may run in after the `cd`s before it."""
    lines, fed = bodies(text)
    found: list[Command] = []
    folders = [cwd]
    pattern = False  # a `case` pattern left open at a line's end goes on in the next line
    for raw, body in zip(lines, fed, strict=True):
        line = arrays(ansi(raw))
        passed = list(folders)  # a substitution runs where its place in the line is: judged in every folder visited
        reader = Reader(cwd, body, pattern)
        # @refactor: `nested` is no longer read; drop it once config_guard's code_numbers is merged into main (the
        # main copy's weakening check still reads `nested = 0` as a ceiling)
        nested = 0
        for command in split(flattened(line), reader):
            nested += {"(": 1, ")": -1}.get(command.before, 0)
            found.extend(replace(command, cwd=folder) for folder in folders)
            folders = moved(command, folders)
            passed.extend(folder for folder in folders if folder not in passed)
        pattern = reader.pattern
        found.extend(inner for text in substituted(line) for folder in passed for inner in commands(text, folder))
    return found
