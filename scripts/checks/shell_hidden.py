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
    close = word.find("}")
    start = word.rfind("{", 0, close) if close >= 0 else -1  # the first brace pair with no brace inside it
    inside = word[start + 1 : close] if start >= 0 else ""
    if "," not in inside:
        return None if ".." in inside else [word]
    words: list[str] = []
    for choice in inside.split(","):
        more = spelled(word[:start] + choice + word[close + 1 :])
        if more is None:
            return None
        words += more
    return words


def git_hidden(words: list[str]) -> bool:
    """Does git run something its words do not say: an alias, set on the line or in any config file?"""
    line = " ".join(words)
    if any(setting in line for setting in ("GIT_CONFIG", "alias.", "include.path", "includeIf")):
        return True
    sub = git_command(program(words))[:1]
    return bool(sub) and sub[0] not in GIT_BUILTINS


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


def hidden_reason(command: Command, *, anywhere: bool) -> str | None:
    """Why the command hides what it runs or writes, or None."""
    words = program(command.words)
    if anywhere and words and UNSPELLED.search(words[0]):
        return f"the program `{words[0]}` is a word the hook cannot read, in a command that names a protected file"
    if anywhere and words[:1] == ["git"] and git_hidden(command.words):
        return "a git command the hook cannot read (an alias or a config set on the line), naming a protected file"
    return braced_reason(command)
