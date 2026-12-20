# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The parts of a shell line that Python's `shlex` reads differently from bash, made plain for the command reader.

- `$'...'` (ANSI-C quoting): bash ends it only at a quote no backslash escapes (`$'\\''` is one `'`), where `shlex`
  reads on to the next quote and swallows the commands between. It is rewritten as a single-quoted word of the text
  bash makes of it, every escape decoded as bash decodes it (`\\x73`, `\\163`, `\\u0073`, `\\cA`, `\\n`). A NUL ends
  the word, as in bash; a character no path can hold (a lone surrogate, a code past Unicode) becomes `${A}`.
- `$(...)` and backquotes: the commands they hold are judged on their own (`substituted`); in the line around them
  each becomes `${S}`, so the text glued to it stays one word (`scripts/$(printf q)uality.sh`) and is judged as a
  word the hook cannot read. A `$(` never closed is left as it is. Only what bash expands is made `${S}`: one inside
  single quotes or after a backslash is text (`echo '$(' ; cp ... ; echo ')'` runs the `cp`), but its commands are
  judged too, in case the hook misreads the quoting.
"""

from __future__ import annotations

import re
import shlex
import sys

from parsing import group, shell_words, substitute

# `$(`, a backquote, and a process substitution (`<(`, `>(`, zsh's `=(` at a word's start, never `a=(` an array)
SUBSTITUTION = re.compile(r"\$\(|`|[<>]\(|(?<![\w\]+])=\(")
RUN_BACKQUOTE = re.compile(r"(?:^|[^\\])(?:\\\\)*`")  # a backquote after an even run of backslashes: bash runs it
QUOTING = re.compile(r"['\"\\]")
CASE = re.compile(r"(?<![\w-])case(?![\w-])")  # a `case` in a substitution: its patterns' `)` do not close it
ESCAPE = re.compile(r"\\(?:x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|[0-7]{1,3}|c.|.)", re.DOTALL)
NAMED = {"a": "\a", "b": "\b", "e": "\x1b", "E": "\x1b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "v": "\v"}
NAMED |= {"\\": "\\", "'": "'", '"': '"', "?": "?"}
HELD = "${S}"  # what a substitution is in the line around it
UNREAD = "${A}"  # a character no path can hold (a lone surrogate): an expansion the hook cannot read
SURROGATE = re.compile("[\ud800-\udfff]")


def spans(line: str) -> list[tuple[int, int, str, bool]]:
    """Each `$(...)` and backquoted part of the line: where it starts, where it ends (-1 for a `$(` never closed),
    the commands it holds, and whether bash expands it. One inside single quotes or after a backslash is text to
    bash; it is still listed, so its commands are judged (`substituted`) when the quoting is misread."""
    found: list[tuple[int, int, str, bool]] = []
    index, quote = 0, ""
    nested = RUN_BACKQUOTE.search(line) is not None  # inside a backquoted command `\`` opens one that runs
    while index < len(line):
        at = index + (line[index] == "\\" and quote != "'")
        escaped_backquote = not nested and at != index and line[at : at + 1] == "`"  # text, unless it may nest
        if SUBSTITUTION.match(line, at) and not escaped_backquote:
            start, end, held = span(line, at)
            expands = at == index and quote != "'" and (line[at] in "$`" or not quote)  # `"<("` is text
            found.append((start, end, held, expands))
            if expands:
                index = len(line) if end < 0 else end
                continue
        index, quote = step(line, index, quote)
    return found


def step(line: str, index: int, quote: str) -> tuple[int, str]:
    """One step through the line outside substitutions, as bash quotes: a backslash takes the next character (not in
    single quotes), a single quote is plain inside double ones and a double one inside single ones."""
    char = line[index]
    if char == "\\" and quote != "'":
        return index + 2, quote
    if char in "'\"" and quote in ("", char):
        return index + 1, "" if quote else char
    return index + 1, quote


def span(line: str, at: int) -> tuple[int, int, str]:
    """The `$(...)` or backquoted part that starts at `at`: its start, its end (-1 for a `$(` never closed) and the
    commands it holds. A `)` is counted, not parsed: one in quotes may end it early (`substituted`)."""
    if line[at] == "`":
        return backquoted(line, at)
    end, depth = at + 2, 1
    while end < len(line) and depth:
        depth += {"(": 1, ")": -1}.get(line[end], 0)
        end += 1
    return at, -1 if depth else end, line[at + 2 : end - (depth == 0)]


def backquoted(line: str, at: int) -> tuple[int, int, str]:
    """The backquoted part that starts at `at`, as bash reads it: an escaped backquote inside does not close it, and
    the commands it holds have `\\`` and `\\\\` unescaped, so a backquote nested in it is judged as one."""
    end = at + 1
    while end < len(line) and line[end] != "`":
        end += 2 if line[end] == "\\" else 1
    held = re.sub(r"\\([`\\$])", r"\1", line[at + 1 : min(end, len(line))])
    return at, min(end + 1, len(line)), held


def substituted(line: str) -> list[str]:
    """The command lines inside the line's `$(...)` and backquotes: they run even inside double quotes. A quoted one
    bash never runs is judged too: the hook fails closed where its reading of the quotes may be wrong."""
    inner: list[str] = []
    for start, _, held, _ in spans(line):
        inner.append(held)
        if QUOTING.search(held) or CASE.search(held):  # a ")" in quotes, after a backslash or ending a case pattern
            inner.append(line[start + 2 :])  # may have cut it short: the whole rest is judged too
    return inner


# `f=(a b)`, `f+=(c)`, `f=(a $(b))`: shlex reads a subshell
ARRAY = re.compile(r"(?<![\w$])(\w+)(\+?=)\(((?:[^()]|\$\([^()]*\))*)\)")
RUNS = re.compile(r"[$`<>()]")  # a value that expands or redirects: the array is left for the reader to judge whole


def arrays(line: str) -> str:
    """The line with each array assignment `f=(a "b c")` outside quotes written as one assignment per value
    (`f=a f='b c'`), so each value is judged as a place the variable may name. One in quotes is text; one whose
    values do not split, or hold an expansion or a redirect (`` a=(`cp x guarded.py`) ``), is left as it is, so the
    command it runs is still seen, after an assignment of each of its plain words (`left_whole`; VK-63 point 30)."""
    plain = bare(line)

    def spelled(found: re.Match[str]) -> str:
        values = shell_words(found.group(3))
        if found.start() not in plain:
            return found.group(0)
        if RUNS.search(found.group(3)) or not isinstance(values, list) or not values:
            return left_whole(found)
        return " ".join(f"{found.group(1)}{found.group(2)}{shlex.quote(value)}" for value in values)

    return ARRAY.sub(spelled, line)


def left_whole(found: re.Match[str]) -> str:
    """An array left as it is, after one assignment of each plain word of it, its quotes and backslashes dropped
    (`f=(guarded.py $y)` is `f=guarded.py; f=(guarded.py $y)`): its values are still places the variable may name."""
    words = (re.sub(r"""['"\\]""", "", word) for word in group(found, 3).split())
    kept = [f"{group(found)}={shlex.quote(word)}" for word in words if word and not RUNS.search(word)]
    return "; ".join([*dict.fromkeys(kept, ""), group(found, 0)])


def bare(line: str) -> set[int]:
    """Where the line's characters stand outside quotes and escapes, as bash reads them (`step`)."""
    found: set[int] = set()
    index, quote = 0, ""
    while index < len(line):
        if not quote and line[index] not in "\\'\"":
            found.add(index)
        index, quote = step(line, index, quote)
    return found


def flattened(line: str) -> str:
    """The line with each `$(...)` and backquoted part bash expands as `${S}`: one piece of the word it stands in. A
    quoted one stays text for the command reader; a `$(` never closed stays too, kept one word to the line's end."""
    out: list[str] = []
    at = 0
    for start, end, _, expands in spans(line):
        if not expands:
            continue
        if end < 0:
            break
        out += [line[at:start], HELD]
        at = end
    return "".join([*out, line[at:]])


def ansi(line: str) -> str:
    """The line with each `$'...'` outside other quotes rewritten as a plain single-quoted word (see the module)."""
    out: list[str] = []
    index, quote = 0, ""
    while index < len(line):
        char = line[index]
        if not quote and line.startswith("$'", index):
            index, word = ansi_word(line, index + 2)
            out.append(word)
            continue
        step = 2 if char == "\\" and quote != "'" else 1
        out.append(line[index : index + step])
        quote = (char if not quote else "") if char in "'\"" and (not quote or char == quote) else quote
        index += step
    return "".join(out)


def ansi_word(line: str, start: int) -> tuple[int, str]:
    """Where the `$'...'` that starts before `start` ends, and the word it is rewritten as; an unclosed one stays."""
    index = start
    while index < len(line) and line[index] != "'":
        index += 2 if line[index] == "\\" else 1
    if index >= len(line):
        return len(line), line[start - 2 :]
    text = substitute(ESCAPE, line[start:index], decoded).split("\0", 1)[0]  # bash ends the word at a NUL
    word = text.replace("'", "'\"'\"'")
    return index + 1, "'" + SURROGATE.sub(f"'{UNREAD}'", word) + "'"


def decoded(escape: str) -> str:
    """One `$'...'` escape as bash decodes it: `\\xHH`, `\\NNN`, `\\uHHHH`, `\\cX`, `\\n` and the like; an escape
    bash does not know stays as it is written (`\\q`)."""
    body = escape[1:]
    if body[:1] in "xuU" and len(body) > 1:
        code = int(body[1:], 16)
        return chr(code) if code <= sys.maxunicode else "\udfff"  # past Unicode: read as a lone surrogate, unread
    if body[:1] in "01234567":
        return chr(int(body, 8))
    if body[:1] == "c" and len(body) > 1:
        return chr(ord(body[1]) & 0x1F)
    return NAMED.get(body, escape)
