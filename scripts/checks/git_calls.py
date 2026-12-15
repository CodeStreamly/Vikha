"""How the commit gate (`commit_gate.actions`) reads where a shell command commits or pushes.

Each `git commit` / `git push` of a command is found with the folders it may run in: `git -C <dir>`, else the folder
of the last `cd` before it, else the folder the command started in. A `cd` the call does not depend on (after `;`,
`||`, `|`, a newline, a lone `&` or a subshell) may have failed or been contained, so the call may run in the starting
folder or after any `cd` before it: each is a place. Where quotes hide the call or its folder, or the call stands
in quotes a program may run (`su -c "..."`), the place is `HERE`, the guarded repository, which can only refuse.

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import re

from parsing import group, shell_words
from stored_message import EDITS, FIRST_MESSAGE, RUNS_MESSAGE

# `git`, its global options (`-C <dir>`, `-c <k=v>`, `--no-pager`, ...), then the subcommand.
WORD = r"""(?:'[^']*'|"[^"]*"|\$\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|`[^`]*`|[^\s;&|()'"`])+"""  # `$(a $(b))/x`
# one plain character per repeat: a repeat inside the repeat tried every split of a long folder, which took minutes
GIT_CALL = re.compile(rf"(?:^|[\s;&|(`'\"])git((?:\s+(?:-[Cc]\s+{WORD}|--?[\w-]+(?:=\S+)?))*)\s+(commit|push)(?![\w-])")
# `git`, a `$(` before any `commit`/`push` word, then one: WORD may not read it (nested deeper than three), so it
# counts as a call in this repository, which can only refuse, never let one through.
VERB = r"(?<![\w-])(commit|push)(?![\w-])"
OPAQUE = re.compile(rf"(?<![\w-])git\s(?:(?!{VERB})[^$]|\$(?!\())*+\$\(.*?{VERB}", re.DOTALL)
# Programs that only read their arguments: a quoted `git commit` they are given is text they search for, unless the
# line also hands text to something that runs it (`| sh`, `| xargs bash`, `eval`).
SEPARATORS = str.maketrans(";&|", "\n\n\n")
SEARCHERS = frozenset({"grep", "egrep", "fgrep", "rg", "jq", "cat", "wc", "head", "tail", "ls", "diff"})
QUOTED = re.compile(r"'[^']*'|\"[^\"]*\"")
HERE = "<this repository>"  # a git call whose folder the quotes hide: judged as one in the guarded repository
UNSURE = re.compile(r"[\\#$`]|<<")  # escapes, comments, substitutions, heredoc bodies: quotes that pair otherwise
RUNS_TEXT = re.compile(
    r"(?:^|[\s;&|(`])(?:sh|bash|zsh|dash|ksh|fish|eval|source|xargs|parallel|python[\d.]*|node|perl|ruby)(?![\w.-])"
)
CD = re.compile(rf"(?:^|[;&|(]\s*)cd\s+({WORD})")
# what lets a call run though the cd before it failed; a lone `|` binds tighter than `&&` and starts no new chain
UNCHAINED = re.compile(r"[;()\n]|\|\||(?<!&)&(?!&)")
CONTAINED = re.compile(r"[|()]|(?<!&)&(?!&)")  # a pipe, a subshell, a background job: the cd's move stays in it
LONE_AND = r"(?<![&|<>])&(?![&>])"  # a background job: not `&&`, `|&`, `2>&1` or `&>`
OPERATOR = re.compile(rf"&&|\|\||\|&|[;|()\n]|{LONE_AND}")
PIPES = frozenset({"|", "|&"})  # a cd joined to one runs in the pipe's own shell
FALLBACK = "<the starting folder, if the last cd failed>"  # after `;` or a newline: the cd's folder when it exists

Places = tuple[str | None, ...]  # the folders a call may run in: None is the starting folder


def calls(text: str, source: str, offsets: list[int]) -> dict[int, tuple[str, Places]]:
    """Each `git commit` / `git push` in `text` by where its verb stands, with the folders named for it."""
    found: dict[int, tuple[str, Places]] = {}
    last = max((verb.end() for verb in re.finditer(VERB, text)), default=0)  # past the last verb no call can end
    for match in GIT_CALL.finditer(text, 0, last):
        c = re.search(rf"-C\s+({WORD})", match.group(1))
        where = (unquote(c.group(1)),) if c else cd_targets(source[: match.start()])
        found[offsets[match.start(2)]] = (match.group(2), where)
    return found


def quoted_verbs(command: str) -> tuple[set[int], set[int]]:
    """Where a `commit` / `push` stands inside quotes: first, quotes a program may run (`su -c`, `ssh`), counted in
    this repository (VK-63 point 5); second, a message git only stores. A quote left open puts all in the first."""
    plain = unquoted(command)
    verbs = {verb.start(1) for verb in re.finditer(VERB, command)}
    if plain is None:
        return verbs, set()
    stored = {at for call in GIT_CALL.finditer(command) for at in stored_message(command, plain, call)}
    inside = {at for at in verbs if plain[at] == " "}  # a span misread as a message holds only unquoted verbs
    return inside - stored, inside & stored


def stored_message(command: str, plain: str, call: re.Match[str]) -> range:
    """Where the first plain `-m` / `--message` of a `git commit` stands when git only stores it (the rule:
    `stored_message.py`); else an empty range."""
    cut = max(plain.rfind(c, 0, call.start(1)) for c in ";&|(\n") + 1  # where git's simple command may start
    message = FIRST_MESSAGE.match(command, call.end()) if group(call, 2) == "commit" else None
    if message is None or command[cut : call.start(1) - 3].strip() or group(call, 1).strip():
        return range(0)
    spans = ((call.start(1) - 3, call.start(1)), (message.start(1), message.end()))
    rest = "".join(" " if any(a <= i < b for a, b in spans) else char for i, char in enumerate(command))
    return range(0) if RUNS_MESSAGE.search(rest) or EDITS.search(rest) else range(message.start(1), message.end())


def cd_targets(before: str) -> Places:
    """The folders the `cd`s before a call may leave it in: the last one's when the call runs only after it; after
    `;` or a newline, FALLBACK first (the last cd's folder if every cd's folder exists, else every folder); else the
    starting folder and each `cd`'s (after `||`, `|`, a lone `&` or a subshell, a failed or contained cd leaves it
    where the command started or where an earlier one took it). `may_not_move`, `closed` and `piped` each may say
    so; any one of them is enough."""
    cds = list(CD.finditer(before))
    after = max((cd.end() for cd in cds), default=0)  # where the last cd ends; 0 when there is none
    if not after:
        return (None,)
    folders = tuple(unquote(group(cd, 1)) for cd in cds)
    if may_not_move(before, cds[-1]) or closed(before[after:]) or piped(before, cds[-1]):
        return (None, *folders)
    return (FALLBACK, None, *folders) if UNCHAINED.search(before[after:]) else folders[-1:]


PAIRING_UNSURE = re.compile(r"""\\[\\'"`$]|[#$`]|<<""")  # what may pair quotes otherwise than QUOTED reads them
CD_ARGUMENT = re.compile(r"(?:^|[;&|(]\s*)cd\s+$")
EDGE = " \t;&|()"  # what stands around a whole quoted word (not glued: `c'd'` is the command cd)
SPECIAL = re.compile(r"[()|;&\n]")


def args_blanked(command: str) -> str:
    """The command with each whole quoted word that holds `(`, `)`, `;`, `|`, `&` or a newline blanked to spaces
    where it stands: text, so no subshell or separator before a commit, and never `cd` or `git`; a cd's own folder
    stays. Untouched when something may run quoted text (`eval`, `bash -c`) or the quotes may pair otherwise
    (PAIRING_UNSURE): then they are read as code, which can only refuse."""
    if RUNS_TEXT.search(command) or PAIRING_UNSURE.search(command):
        return command
    out = list(command)
    for first, last in quoted_spans(command):
        alone = (first == 0 or command[first - 1] in EDGE) and (last + 1 == len(command) or command[last + 1] in EDGE)
        if alone and SPECIAL.search(command[first : last + 1]) and not CD_ARGUMENT.search(command[:first]):
            out[first : last + 1] = " " * (last + 1 - first)
    return "".join(out)


def quoted_spans(command: str) -> list[tuple[int, int]]:
    """Where each quoted string starts and ends, paired the way bash pairs them: from the first quote, left to right
    (no backslash or expansion is in the command: PAIRING_UNSURE)."""
    spans, start = list[tuple[int, int]](), -1
    for i, char in enumerate(command):
        if start < 0 and char in "'\"":
            start = i
        elif start >= 0 and char == command[start]:
            spans.append((start, i))
            start = -1
    return spans


def may_not_move(before: str, cd: re.Match[str]) -> bool:
    """Whether the last `cd` may leave the call where the command started though every cd succeeds: it sits in a
    pipeline or a background job of its own (`cd a | x`, `x | cd a`, `cd a &`), a subshell is around (a parenthesis
    after it), or an `||` earlier in its list may skip it (`x || cd a && git commit`). A pipeline later in the chain
    (`cd a && git log | head && git commit`) runs after the cd and leaves it in force."""
    rest = before[cd.end() :]
    first = CONTAINED.search(rest)
    own = before[: cd.start() + cd.group(0).index("cd")]
    piped_in = re.search(r"(?<!\|)\|\s*$", own) is not None
    skipped = "||" in re.split(r"[;\n]", own)[-1]
    return bool(re.search(r"[()]", rest)) or own_pipeline(rest, first) or piped_in or skipped


def own_pipeline(rest: str, first: re.Match[str] | None) -> bool:
    """Whether the first separator after the cd joins it to a pipeline or a background job (`|` or a lone `&`), not
    `&&`, `||`, `;` or a newline before that."""
    chain = re.search(r"\|\||&&|[;\n]", rest)
    return first is not None and (chain is None or first.start() < chain.start())


# places where bash reads a paren as text or by rules of their own (`${x:-(}`, a backtick, a here-string, `[[ =~ ( ]]`,
# a case pattern): the parens cannot be counted, so the cd may have been left
UNREAD_PARENS = re.compile(r"\$\{|\$\(|`|<<<|\[\[|\bcase\b")  # `"$(echo "(")"`: quotes nest inside `$(`


def closed(text: str) -> bool:
    """Does a `)` in the text after a cd close a subshell the cd ran in (`(cd x); y`)? One opened after it and
    closed again (`cd x && (y) && z`) leaves the move in place. Only the parens bash reads count: a quoted or
    escaped one (`echo "("`, `echo \\(`) is text; a quote left open may hide the close, so it counts as one."""
    plain = unquoted(text)
    if plain is None or UNREAD_PARENS.search(plain):
        return True
    depth = 0
    for char in plain:
        depth += {"(": 1, ")": -1}.get(char, 0)
        if depth < 0:
            return True
    return False


def unquoted(text: str) -> str | None:
    """The text with every quoted or escaped character blanked, as bash quotes (`$'...'` takes escapes); None when
    a quote is left open."""
    out: list[str] = []
    at, quote = 0, ""
    while at < len(text):
        char = text[at]
        if char == "\\" and quote not in ("'",):
            out.append("  ")
            at += 2
            continue
        if not quote and text.startswith("$'", at):
            quote, at = "$'", at + 2
            out.append("  ")
            continue
        if (quote == "$'" and char == "'") or (char in "'\"" and quote in ("", char)):
            quote = "" if quote else char
            out.append(" ")
        else:
            out.append(" " if quote else char)
        at += 1
    return None if quote else "".join(out)


def piped(before: str, cd: re.Match[str]) -> bool:
    """Is the cd itself a part of a pipe (`cd x | y`, `y | cd x`), whose shell keeps its move?"""
    ahead = OPERATOR.search(before, cd.end())
    behind = [found.group(0) for found in OPERATOR.finditer(before, 0, cd.start() + 1)][-1:]
    return bool(ahead and ahead.group(0) in PIPES) or bool(set(behind) & PIPES)


def searched_text_blanked(command: str) -> str:
    """The command with every literal quoted argument of a searcher (`grep 'git commit' f`) blanked to spaces where
    it stands. Untouched when anything runs text, or when the shell may read the quotes otherwise than this pairing
    does (UNSURE): then a quoted `git commit` counts, which can only refuse, never let one through."""
    quotes = list(QUOTED.finditer(command))
    if RUNS_TEXT.search(command) or UNSURE.search(command) or any(re.search(r"[;&|\n]", q.group(0)) for q in quotes):
        return command  # a separator inside quotes would mislead the head read from the raw text
    blanked = command
    for quoted in quotes:
        start, end = quoted.span()
        head = command[:start].translate(SEPARATORS).rsplit("\n", 1)[-1].split()
        if head[:1] and head[0] in SEARCHERS:
            blanked = blanked[:start] + " " * (end - start) + blanked[end:]
    return blanked


MESSAGE_HEREDOC = re.compile(
    r"""^\s*(?:(?:cd\s+[\w./~@+-]+|git\s+add(?:\s+[\w./@+:=-]+)*)\s*&&\s*)*git\s+(?:commit|tag)\s(?!(?:[^\n]*\s)?(?:-[A-Za-z]*[ec]|--(?:re)?edit))"""
    r"""[^'"$`\\#<\n;&|(){}]*"""
    r"""(?:-F\s*-|--file(?:=|\s+)-)\s*<<(-?)[ \t]*(['"])(\w+)\2[ \t]*$"""
)


def messages_blanked(command: str) -> str:
    """The command with the body of each quoted heredoc that is the stdin message of `git commit` or `git tag`
    (`-F -`, `--file=-`) blanked to spaces where it stands: text git stores, never a call. Only on the command's first
    line, after at most a plain `cd` and `git add` chained with `&&`, with nothing quoted, escaped or expanded and no
    editor option (`-e`, `-c`, `--edit`, `--reedit-message`): a quote left open above, an alias or function that
    makes `git` a shell, or another git call before it (`git config core.editor sh`) turns the body into calls. The
    subcommand stands right after `git`: a global option (`-c core.hooksPath=…`) may set a hook that runs the
    message."""
    lines, out, i = command.split("\n"), list[str](), 0
    while i < len(lines):
        found = MESSAGE_HEREDOC.match(lines[i]) if not "".join(out).strip() else None
        out.append(lines[i])
        i += 1
        while found and i < len(lines) and (lines[i].lstrip("\t") if group(found, 1) else lines[i]) != group(found, 3):
            out.append(" " * len(lines[i]))
            i += 1
    return "\n".join(out)


def unquote(word: str) -> str:
    """A shell word as the shell would pass it (quotes removed); the word itself when it does not parse."""
    parts = shell_words(word)
    return parts[0] if isinstance(parts, list) and parts else word
