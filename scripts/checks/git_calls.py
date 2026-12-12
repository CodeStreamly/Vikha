"""How the commit gate (`commit_gate.actions`) reads where a shell command commits or pushes.

Each `git commit` / `git push` of a command is found with the folders it may run in: `git -C <dir>`, else the folder
of the last `cd` before it, else the folder the command started in. A `cd` the call does not depend on (after `;`,
`||`, `|`, a newline, a lone `&` or a subshell) may have failed or been contained, so the call may run in the starting
folder or after any `cd` before it: each is a place. Where quotes hide the call or its folder, the place is `HERE`,
judged as the guarded repository, which can only refuse, never let one through.

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import re

from parsing import group, shell_words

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
UNCHAINED = re.compile(r"[;|()\n]|(?<!&)&(?!&)")  # what lets a call run though the cd before it failed
CONTAINED = re.compile(r"[|()]|(?<!&)&(?!&)")  # a pipe, a subshell, a background job: the cd's move stays in it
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


def cd_targets(before: str) -> Places:
    """The folders the `cd`s before a call may leave it in: the last one's when the call runs only after it; after
    `;` or a newline, FALLBACK first (the last cd's folder if every cd's folder exists, else every folder); else the
    starting folder and each `cd`'s (after `||`, `|`, a lone `&` or a subshell, a failed or contained cd leaves it
    where the command started or where an earlier one took it)."""
    cds = list(CD.finditer(before))
    after = max((cd.end() for cd in cds), default=0)  # where the last cd ends; 0 when there is none
    if not after:
        return (None,)
    folders = tuple(unquote(group(cd, 1)) for cd in cds)
    if CONTAINED.search(before[after:]):
        return (None, *folders)
    return (FALLBACK, None, *folders) if UNCHAINED.search(before[after:]) else folders[-1:]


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


def unquote(word: str) -> str:
    """A shell word as the shell would pass it (quotes removed); the word itself when it does not parse."""
    parts = shell_words(word)
    return parts[0] if isinstance(parts, list) and parts else word
