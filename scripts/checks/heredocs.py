# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the commit gate reads as text, never as shell.

Heredoc bodies (`messages_blanked`): a commit's message and a script for an interpreter.

Words a command only prints, searches for or keeps in a variable (`printed_blanked`).
`echo 'git commit when green'` commits nothing. Its words are taken out of what `commit_gate.actions` reads only when
the gate can read the whole command, to its last character, and every simple command in it is one of these:

- a builtin that prints or moves (`BUILTINS`), or a variable set (`x='...'`) and nothing else;
- a program that only reads (`git_calls.SEARCHERS`), none of its words a variable or an option that may name a program
  to run (`rg --pre`), and no variable set anywhere in the command (`PATH` may name a planted `cat`);
- a git command that only looks (`LOOK`), never after a pipe: an outside diff program would get the text. Of its own
  words only the value of `--grep` is text; the others stay read.

They are joined by `;`, `&&`, `||`, `|` or a newline, and redirected to `/dev/null` or onto each other at most. A shell,
`eval`, `$x` as a command, a file written (it may be a pipe some shell reads), a parenthesis, a brace, `$(`, a
backquote, a lone `&`, a function, a heredoc, a backslash outside quotes: with one of them the command is none of these,
and the gate reads all of it as before, which can only refuse.

Standard library only: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from git_calls import SEARCHERS
from parsing import group

MESSAGE_HEREDOC = re.compile(
    r"""^\s*(?:(?:cd\s+[\w./~@+-]+|git\s+add(?:\s+[\w./@+:=-]+)*)\s*&&\s*)*git\s+(?:commit|tag)\s(?!(?:[^\n]*\s)?(?:-[A-Za-z]*[ec]|--[er]))"""
    r"""[^'"$`\\#<\n;&|(){}]*"""
    r"""(?:-F\s*-|--file(?:=|\s+)-)\s*<<(-?)[ \t]*(['"])(\w+)\2[ \t]*$"""
)

SCRIPT_HEREDOC = re.compile(  # a quoted heredoc fed to an interpreter that is not a shell, nothing after it
    r"""^\s*(?:cd\s+[\w./~@+-]+\s*&&\s*)*(?:[\w./~-]*/)?(?:python3?(?:\.\d+)?|node|ruby|perl)(?:\s+[\w./@+:=-]+)*"""
    r"""\s*<<(-?)[ \t]*(['"])(\w+)\2[ \t]*$"""
)


def messages_blanked(command: str) -> str:
    """The command with the body of each quoted heredoc that is the stdin message of `git commit` or `git tag`
    (`-F -`, `--file=-`) blanked to spaces where it stands: text git stores, never a call. Only on the command's first
    line, after at most a plain `cd` and `git add` chained with `&&`, with nothing quoted, escaped or expanded and no
    editor option (`-e`, `-c`, or any long option starting `--e` or `--r`, since git takes `--edi` for `--edit`):
    a quote left open above, an alias or function that makes `git` a shell, or another git call before it
    (`git config core.editor sh`) turns the body into calls. The subcommand stands right after `git`: a global option
    (`-c core.hooksPath=…`) may set a hook that runs the message. The body of a quoted heredoc fed to Python, node,
    ruby or perl (`python3 - <<'EOF'`) is blanked the same way: it is a script for that interpreter, not shell. A
    commit or push such a script starts is still held by git's own hooks (`.githooks/pre-commit`, `pre-push`); a body
    fed to a shell, or piped on (`<<'EOF' | sh`), stays read."""
    lines, out, i = command.split("\n"), list[str](), 0
    while i < len(lines):
        first = not "".join(out).strip()
        found = (MESSAGE_HEREDOC.match(lines[i]) or SCRIPT_HEREDOC.match(lines[i])) if first else None
        out.append(lines[i])
        i += 1
        while found and i < len(lines) and (lines[i].lstrip("\t") if group(found, 1) else lines[i]) != group(found, 3):
            out.append(" " * len(lines[i]))
            i += 1
    return "\n".join(out)


BUILTINS = frozenset({"echo", "printf", "cd", "pwd", "true", "false", ":"})
VALUE = r"\$(?:\w+|\{\w+\}|\?)"
# possessive repeats: a word is read once, never split another way; the shell drops a backslash before a line's end
WORD = rf"""(?:[\w./,:@%+=~*?-]|'[^'$`]*+'|"(?:[^"\\$`!]|\\[^$`!\n]|{VALUE})*+"|{VALUE})++"""
TOKEN = re.compile(
    r"(?P<gap>[ \t]+)|(?P<end>(?:&&|\|\||[;|\n])[ \t\n]*)"
    r"|(?P<note>(?<![^\s;&|])#[\w ./,:@%+=~*?-]*+(?![^\n]))"  # a comment that is harmless where `#` opens none too
    r"|(?P<hush>(?:(?:&|[12])?>>?[ \t]*/dev/null|[12]?>&[12])(?![^\s;&|]))"
    rf"|(?P<word>{WORD})"
)
KEPT = re.compile(r"[A-Za-z_]\w*=")
SHORT = r"-\w[\w=,.:/]*"
PLAIN = r"(?!['\"]*[-*?])[^$]+"  # no option, also none in quotes or given by a file's name (`*`)
CONVERSION = r"%(?:%|[-+ #0]*\d*(?:\.\d*)?[sbqc])"  # of text alone: zsh works out a number's argument, `x=1` too
# printf sets any variable by `-v` or a `%n` of its format, which a variable or a file's name may hold too
# @knownIssue defect - a letter of the format spelled by its number counts as sure (VH-986)
SURE_FORMAT = re.compile(
    rf"""(?!['"]*-)(?:'(?:[^'%]|{CONVERSION})*'|"(?:[^"\\$%]|\\[^%]|{CONVERSION})*"|[^'"$%*?]|{CONVERSION})*"""
)
READ = re.compile(rf"{SHORT}|--(?:(?:include|exclude(?:-dir)?)=[\w./*]+)?|{PLAIN}")
LOOK = re.compile(r"git(?: --no-pager| -C [\w./~][\w./~-]*)* (?:status|log|diff|show|rev-parse|ls-files)(?: |\Z)")
# no `--output`, `--ext-diff` or `--textconv`, whole or cut short as git takes them: a file written, a program run
LOOKED = re.compile(rf"{SHORT}|--(?:(?!ou|ex|te)[\w-]+(?:=[^$]*)?)?|{PLAIN}")


@dataclass
class Simple:
    """One simple command: the break before it, its words as written, where each stands, and the comment after it."""

    before: str
    words: list[str] = field(default_factory=list)
    spans: list[tuple[int, int]] = field(default_factory=list)
    notes: list[tuple[int, int]] = field(default_factory=list)
    hushed: bool = False

    def take(self, token: re.Match[str]) -> None:
        """One token of the command: a word, a comment or a redirect to nowhere."""
        if token.lastgroup == "word":
            self.words.append(group(token, 0))
            self.spans.append(token.span())
        self.notes += [token.span()] if token.lastgroup == "note" else []
        self.hushed = self.hushed or token.lastgroup == "hush"


def printed_blanked(command: str) -> str:
    """The command with the words it only prints, searches for or keeps blanked to spaces where they stand; untouched
    when any part of it may run them or cannot be read."""
    parts = simples(command)
    if parts is None or not harmless(parts):
        return command
    out = list(command)
    for first, last in (span for part in parts for span in [*part.notes, *said(part)]):
        out[first:last] = " " * (last - first)
    return "".join(out)


def simples(command: str) -> list[Simple] | None:
    """The command's simple commands, or None when a character of it is none of the plain tokens (`TOKEN`)."""
    found, at = [Simple("")], 0
    while at < len(command):
        token = TOKEN.match(command, at)
        if token is None:
            return None
        if token.lastgroup == "end":
            found.append(Simple(group(token, 0).strip()))
        else:
            found[-1].take(token)
        at = token.end()
    return found


def harmless(parts: list[Simple]) -> bool:
    """Can nothing in the command run the words another part prints or keeps?"""
    kinds = [kind(part) for part in parts]
    piped = {told for told, part in zip(kinds, parts, strict=True) if part.before == "|"}
    outside = {"reader", "look"} & set(kinds)
    return "unread" not in kinds and piped <= {"builtin", "reader"} and not (outside and "kept" in kinds)


def kind(part: Simple) -> str:
    """What a simple command does: `nothing`, `kept` (variables set), `builtin`, `reader`, `look`, else `unread`."""
    if all(KEPT.match(word) for word in part.words):
        told = "kept" if part.words else "nothing"
        return "unread" if part.hushed else told  # zsh runs $NULLCMD for a redirect with no program
    head, rest = part.words[0], part.words[1:]
    if head in BUILTINS:
        return "builtin" if head != "printf" or SURE_FORMAT.fullmatch("".join(rest[:1])) else "unread"
    if head in SEARCHERS:
        return "reader" if all(READ.fullmatch(word) for word in rest) else "unread"
    looks = LOOK.match(" ".join(part.words)) and all(LOOKED.fullmatch(word) for word in rest)
    return "look" if looks else "unread"


def said(part: Simple) -> list[tuple[int, int]]:
    """Where the words stand that are text: all of a command's, of a git command's only what `--grep` looks for."""
    if kind(part) != "look":
        return part.spans
    pairs = zip(part.spans[1:], part.words[1:], part.words, strict=False)  # each word with the one before it
    return [span for span, word, last in pairs if last == "--grep" or word.startswith("--grep=")]
