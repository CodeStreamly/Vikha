"""Whether a git command runs something its words do not say, for the shell guard (`shell_hidden.py`).

git may run what no word of the line names: an alias (`git -c alias.t=checkout t`, `GIT_CONFIG_*`, or an alias in
any config file), a program its config or environment names (a pager, an editor, `core.fsmonitor`), or another
repository's config (`-C` outside this one), and any variable set before it but GitHub's tokens (`GH_TOKEN`,
`shell_targets.TOKENS`), which git never reads. A `git config` that sets or edits a value is such a line; one that only
reads (`--get`, `--get-all`, `--get-regexp`, `--list`, `--show-origin`, git 2.46's `get` and `list`) is not. Apart
from that, a git command that may write with its repository, work tree or index set to a value the hook cannot read,
on the command or earlier on the line, or run in a folder the hook cannot read (`repository_unread`), touches files
the hook cannot name.
"""

from __future__ import annotations

import re
import shutil
import subprocess
from itertools import pairwise
from pathlib import Path

from repo import ROOT
from shell_commands import Command
from shell_globs import UNREAD_PART
from shell_reads import GIT_READS
from shell_targets import TOKENS, UNKNOWN, git_command, program

ASSIGNMENT = re.compile(r"[A-Za-z_]\w*(\[[^]]*\])?\+?=")  # what bash takes as an assignment before the program
GIT_MOVERS = ("-c", "--config-env", "--exec-path", "--git-dir", "--super-prefix")  # options that change what git runs
CONFIG_READS = frozenset({"--get", "--get-all", "--get-regexp", "--list", "-l", "get", "list"})  # `git config` reads
CONFIG_OPTIONS = frozenset(
    {"--local", "--global", "--system", "--worktree", "--show-origin", "--show-scope", "--name-only", "--null", "-z"}
    | {"--includes", "--no-includes", "--all", "--regexp", "--bool", "--int", "--path", "--expiry-date"}
)  # what may stand beside a read without making it a write (no `--add`, `--unset`, `--file`, `--edit`, `--blob`)
REPOSITORY = frozenset({"GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"})  # where git reads and writes
CONFIG_NAMES = 2  # a read names at most a key and a value pattern (`--get-regexp credential '^x'`)
SETTERS = frozenset({"export", "declare", "typeset", "local", "readonly"})  # builtins that set a variable they name


def git_builtins() -> frozenset[str]:
    """git's built-in subcommands, as this machine's git lists them; none when git cannot say."""
    git = shutil.which("git")
    if git is None:
        return frozenset()  # every subcommand is then unknown: a git line naming a protected file is refused
    done = subprocess.run([git, "--list-cmds=builtins"], capture_output=True, text=True, check=False)  # noqa: S603  fixed words
    return frozenset(done.stdout.split()) if done.returncode == 0 else frozenset()


GIT_BUILTINS = git_builtins()


def git_hidden(command: Command) -> bool:
    """Does git run something its words do not say: a config set on the line (`-c`, `--config-env`, an environment
    that moves its config), another repository's config (`-C` outside this one), a `git config` that sets or edits,
    or a subcommand that is not a built-in (an alias)?"""
    words = command.words
    rest = program(words)
    # GitHub's tokens (`TOKENS`): git never reads them; a credential helper that does (`gh auth git-credential`)
    # only hands one on, so `GH_TOKEN=... git push` runs nothing its words do not say
    if any(ASSIGNMENT.match(word) and word.split("=", 1)[0] not in TOKENS for word in words[: len(words) - len(rest)]):
        return True  # any other variable may move git's config, editor, pager or programs (GIT_*, HOME, EDITOR...)
    sub = git_command(rest)
    options = rest[1 : len(rest) - len(sub)]
    if any(word.split("=", 1)[0] in GIT_MOVERS for word in options) or elsewhere(options, command.cwd):
        return True
    return bool(sub) and (sub[0] not in GIT_BUILTINS or (sub[0] == "config" and not config_read(sub[1:])))


def repository_unread(commands: list[Command]) -> bool:
    """Does a git command that may write (any but a read, `shell_reads.GIT_READS`) run with its repository, work tree
    or index set to a value the hook cannot read: before it on the same command (`GIT_WORK_TREE=$(...) git checkout
    x`), or earlier on the line by an assignment, `export`, `declare` or `unset` (`export GIT_DIR=$X; git reset`)?
    The hook cannot tell which files it touches, whether or not the line names a protected one."""
    unread: set[str] = set()
    for command in commands:
        words = command.words
        rest = program(words)
        if rest[:1] == ["git"] and not GIT_READS & set(git_command(rest)[:1]):
            if unread or unread_names(words[: len(words) - len(rest)], set()) or unread_place(command, rest):
                return True
        elif not rest:
            unread = unread_names(words, unread)  # `GIT_DIR=$(...)` alone: the shell keeps it, exported or not
        elif rest[0] in SETTERS:
            unread = unread_names([word for word in rest[1:] if not word.startswith(("-", "+"))], unread)
        elif rest[0] == "unset":
            unread -= set(rest[1:])
    return False


def unread_place(command: Command, rest: list[str]) -> bool:
    """Does git run in a folder a `cd` reached through a value the hook cannot read (`cd $d && git stash pop`), or
    take one in its own options (`git -C $d apply x`, `--git-dir`, `--work-tree`; VK-63 point 30)? A `git config`
    that only reads writes nothing wherever it runs."""
    sub = git_command(rest)
    if sub[:1] == ["config"] and config_read(sub[1:]):
        return False
    options = rest[1 : len(rest) - len(sub)]
    return UNREAD_PART.search(str(command.cwd)) is not None or any(UNKNOWN.search(word) for word in options)


def unread_names(words: list[str], unread: set[str]) -> set[str]:
    """The repository names given a value the hook cannot read, after the words (`NAME=value`) are set."""
    values = [word.split("=", 1) for word in words if "=" in word]
    named = {name for name, _ in values if name in REPOSITORY}
    return (unread - named) | {name for name, value in values if name in REPOSITORY and UNKNOWN.search(value)}


def config_read(words: list[str]) -> bool:
    """Is it a `git config` that only reads (`--get`, `--get-regexp`, `--list`, `get`, `list`), with no option that
    writes and at most a name and a pattern after it?"""
    verb = words[:1] if words[:1] in (["get"], ["list"]) else []  # git 2.46's `git config get`, only as the first word
    flags = verb + [word for word in words if word.startswith("-")]
    names = [word for word in words[len(verb) :] if not word.startswith("-")]
    return (
        bool(CONFIG_READS & set(flags)) and set(flags) <= CONFIG_READS | CONFIG_OPTIONS and len(names) <= CONFIG_NAMES
    )


def elsewhere(options: list[str], cwd: Path) -> bool:
    """Does a `-C` move git out of this repository, where another repository's config may run anything?"""
    folders = [cwd / later for word, later in pairwise(options) if word == "-C"]
    return any(not folder.resolve().is_relative_to(ROOT) for folder in folders)
