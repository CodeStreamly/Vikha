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
from itertools import pairwise
from pathlib import Path

from repo import ROOT
from shell_commands import Command
from shell_targets import git_command, program, reads, resolve

UNSPELLED = re.compile(r"[$`*?\[{]")
ASSIGNMENT = re.compile(r"[A-Za-z_]\w*(\[[^]]*\])?\+?=")  # what bash takes as an assignment before the program
MOVERS = {  # a wrapper's options that run a text or move to another folder: its letters and its long options
    "env": ("SC", ("--split-string", "--chdir")),
    "sudo": ("DReis", ("--chdir", "--chroot", "--edit", "--shell", "--login")),  # -e edits, -s/-i run a shell
}
VALUED = {  # a wrapper's options that take the next word as their value: its letters and its long options
    "env": ("u", ("--unset",)),
    "sudo": ("ughpCTUrt", ("--user", "--group", "--host", "--prompt", "--close-from", "--role", "--type")),
}
GIT_MOVERS = ("-c", "--config-env", "--exec-path", "--git-dir", "--super-prefix")  # options that change what git runs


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
    parts = choices(word[start + 1 : close])
    if len(parts) == 1:
        return None  # a range: bash counts it out
    words: list[str] = []
    for choice in parts:
        more = spelled(word[:start] + choice + word[close + 1 :])
        if more is None:
            return None
        words += more
    return words


def pairs(word: str) -> list[tuple[int, int]]:
    """Every `{` with its own `}`, leftmost first, as bash pairs them; a brace with no partner stays literal."""
    opened: list[int] = []
    found: list[tuple[int, int]] = []
    for at, char in enumerate(word):
        if char == "{":
            opened.append(at)
        elif char == "}" and opened:
            found.append((opened.pop(), at))
    return sorted(found)


def choices(inside: str) -> list[str]:
    """The text of a brace group split at its own commas; a comma inside a nested group is part of a choice."""
    parts = [""]
    depth = 0
    for char in inside:
        if char == "," and depth == 0:
            parts.append("")
            continue
        depth = max(0, depth + {"{": 1, "}": -1}.get(char, 0))
        parts[-1] += char
    return parts


def group(word: str) -> tuple[int, int] | None:
    """Where the first brace group bash spells out sits (the leftmost with a comma of its own, or a range); a group
    with neither (`{x}`, `${x}`) stays literal, and the search goes on past it."""
    for start, close in pairs(word):
        inside = word[start + 1 : close]
        if len(choices(inside)) > 1 or ".." in inside:
            return start, close
    return None


def git_hidden(command: Command) -> bool:
    """Does git run something its words do not say: a config set on the line (`-c`, `--config-env`, an environment
    that moves its config), another repository's config (`-C` outside this one), `git config` itself, or a
    subcommand that is not a built-in (an alias)?"""
    words = command.words
    rest = program(words)
    if any(ASSIGNMENT.match(word) for word in words[: len(words) - len(rest)]):
        return True  # any variable may move git's config, editor, pager or programs (GIT_*, HOME, EDITOR, PATH...)
    sub = git_command(rest)
    options = rest[1 : len(rest) - len(sub)]
    if any(word.split("=", 1)[0] in GIT_MOVERS for word in options) or elsewhere(options, command.cwd):
        return True
    return bool(sub) and (sub[0] not in GIT_BUILTINS or sub[0] == "config")


def elsewhere(options: list[str], cwd: Path) -> bool:
    """Does a `-C` move git out of this repository, where another repository's config may run anything?"""
    folders = [cwd / later for word, later in pairwise(options) if word == "-C"]
    return any(not folder.resolve().is_relative_to(ROOT) for folder in folders)


def wrapper_moves(words: list[str], rest: list[str]) -> str | None:
    """The wrapper before the program that runs a text or moves to another folder (`env -S`, `env -C`, `sudo -D`,
    `sudo -R`), or None: the hook follows neither."""
    head = words[: len(words) - len(rest)]
    for at, name in enumerate(head):
        wrapper = name.rsplit("/", 1)[-1]
        if wrapper in MOVERS and any(mover(word, *MOVERS[wrapper]) for word in options(words[at + 1 :], wrapper)):
            return wrapper
    return None


def options(words: list[str], wrapper: str) -> list[str]:
    """A wrapper's options as getopt reads them, up to its program: an option that takes a value (`sudo -u root`,
    `env --unset NAME`) takes the next word with it, so the options after that value are still its own."""
    letters, longs = VALUED[wrapper]
    found: list[str] = []
    taking = False
    for word in words:
        if taking:
            taking = False
        elif word in ("-", "--") or not word.startswith("-"):
            break
        else:
            found.append(word)
            short = word[1:] if not word.startswith("--") else ""
            first = next((at for at, letter in enumerate(short) if letter in letters), None)
            taking = word in longs or (first is not None and first == len(short) - 1)
    return found


def mover(word: str, letters: str, longs: tuple[str, ...]) -> bool:
    """Is it one of the letters, alone or in a cluster (`-iS`), or one of the long options, whole or cut short as
    getopt allows (`--split`)?"""
    if word.startswith("--"):
        name = word.split("=", 1)[0]
        return len(name) > 2 and any(long.startswith(name) for long in longs)
    return word.startswith("-") and bool(set(letters) & set(word[1:]))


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
    settings = next((at for at, word in enumerate(head) if not ASSIGNMENT.match(word)), len(head))
    return next((word for word in head[settings:] if UNSPELLED.search(word)), None)  # past a wrapper, `X=$y` runs


def hidden_reason(command: Command, *, anywhere: bool) -> str | None:
    """Why the command hides what it runs or writes, or None."""
    words = program(command.words)
    wrapper = wrapper_moves(command.words, words)
    if wrapper is not None:
        return f"`{wrapper}` runs a text or moves to a folder (`env -S/-C`, `sudo -D/-R`) the hook cannot follow"
    unread = unspelled_head(command.words, words) if anywhere else None
    if anywhere and words[:1] == ["sudoedit"]:
        unread = "sudoedit"  # an editor that writes its arguments, outside what the hook reads
    if unread is not None:
        return f"the program `{unread}` is a word the hook cannot read, in a command that names a protected file"
    if anywhere and words[:1] == ["git"] and git_hidden(command):
        return "a git command the hook cannot read (an alias or a config set on the line), naming a protected file"
    return braced_reason(command)
