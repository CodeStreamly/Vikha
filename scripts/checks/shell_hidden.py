"""What a shell command hides from a plain reading of its words, for the shell guard (`shell_guard.py`).

Three shapes a review found (pm.cr's no_delete, 2026-12-11): a program word that only the shell spells out (`/bin/c?`,
`{c,}p`, `${x}p`, `$x`), a git subcommand that is an alias (`git -c alias.t=checkout t`, `GIT_CONFIG_*`, or an alias
in any config file), and a path in braces (`quality.{sh,x}`). In a command that names a protected file, the first
two are refused: the hook cannot tell what runs. Braces are spelled out as bash does (`{a,b}`); a range (`{a..z}`)
is not, and is refused whenever it is written to. Bash, not fnmatch, decides what a glob means, so no glob is
matched against program names here.
"""

from __future__ import annotations

import re
import shutil
import subprocess

from repo import ROOT
from shell_commands import Command
from shell_targets import git_command, program, reads, resolve

UNSPELLED = re.compile(r"[$`*?\[{]")
ASSIGNMENT = re.compile(r"[A-Za-z_]\w*(\[[^]]*\])?\+?=")  # what bash takes as an assignment before the program
GIT_SETTERS = re.compile(r"(GIT_\w*|HOME|XDG_CONFIG_HOME|PATH)\+?=")  # what changes which config git reads


def git_builtins() -> frozenset[str]:
    """git's built-in subcommands, as this machine's git lists them; none when git cannot say."""
    git = shutil.which("git")
    if git is None:
        return frozenset()  # every subcommand is then unknown: a git line naming a protected file is refused
    done = subprocess.run([git, "--list-cmds=builtins"], capture_output=True, text=True, check=False)  # noqa: S603  fixed words
    return frozenset(done.stdout.split()) if done.returncode == 0 else frozenset()


GIT_BUILTINS = git_builtins()


def spelled(word: str) -> list[str] | None:
    """Every word bash makes of `word`'s braces (`a.{x,y}` → a.x, a.y); None for a range bash would count out."""
    found = group(word)
    if found is None:
        return [word]
    start, close = found
    inside = word[start + 1 : close]
    if "," not in inside:
        return None  # a range: bash counts it out
    words: list[str] = []
    for choice in inside.split(","):
        more = spelled(word[:start] + choice + word[close + 1 :])
        if more is None:
            return None
        words += more
    return words


def group(word: str) -> tuple[int, int] | None:
    """Where the first brace group bash spells out sits (an innermost one with a comma or a range); a group with
    neither (`{x}`, `${x}`) stays literal, so the search goes on past it."""
    close = word.find("}")
    while close >= 0:
        start = word.rfind("{", 0, close)
        inside = word[start + 1 : close] if start >= 0 else ""
        if "," in inside or ".." in inside:
            return start, close
        close = word.find("}", close + 1)
    return None


def git_hidden(words: list[str]) -> bool:
    """Does git run something its words do not say: a config set on the line (`-c`, `--config-env`, an environment
    that moves its config), `git config` itself, or a subcommand that is not a built-in (an alias)?"""
    rest = program(words)
    if any(GIT_SETTERS.match(word) for word in words[: len(words) - len(rest)]):
        return True
    sub = git_command(rest)
    if any(word == "-c" or word.startswith("--config-env") for word in rest[1 : len(rest) - len(sub)]):
        return True
    return bool(sub) and (sub[0] not in GIT_BUILTINS or sub[0] == "config")


def braced_reason(command: Command) -> str | None:
    """Why a word in braces writes a protected file, or None; a reader may name guards in braces."""
    if reads(command):
        return None
    for word in [*command.words, *command.redirects]:
        if "{" not in word:
            continue
        words = spelled(word)
        if words is None:
            return f"`{word}` names files the hook cannot spell out"
        for item in (found for each in words for found in resolve(each, command.cwd, ROOT)):
            if item.protected:
                return f"`{word}` names `{item.relative}`, a protected file"
    return None


def unspelled_head(words: list[str], rest: list[str]) -> str | None:
    """The first word up to the program that the shell spells out (a glob, a brace, an expansion), or None; a real
    assignment (`X=$y`) only sets a variable, so its value may hold anything."""
    head = words[: len(words) - len(rest) + 1]
    return next((word for word in head if UNSPELLED.search(word) and not ASSIGNMENT.match(word)), None)


def hidden_reason(command: Command, *, anywhere: bool) -> str | None:
    """Why the command hides what it runs or writes, or None."""
    words = program(command.words)
    unread = unspelled_head(command.words, words) if anywhere else None
    if unread is not None:
        return f"the program `{unread}` is a word the hook cannot read, in a command that names a protected file"
    if anywhere and words[:1] == ["git"] and git_hidden(command.words):
        return "a git command the hook cannot read (an alias or a config set on the line), naming a protected file"
    return braced_reason(command)
