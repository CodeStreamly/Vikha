# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""No command rewrites git history or throws away uncommitted work: refused at the moment it is typed, with the reason.

A Claude Code PreToolUse hook on Bash (`.claude/settings.json`). It refuses a command line holding

- a force push: `git push --force`, `-f` (alone or in a cluster), `--force-with-lease`, `--force-if-includes`,
  `--mirror`, or a refspec that starts with `+` (`.claude/rules/workflow.md`: never force-push);
- a history rewrite: `git commit --amend`, `git rebase` (only `--abort` and `--quit` pass), `git filter-branch`,
  `git filter-repo`, `git replace`, `git reset --hard` (workflow.md: never rewrite history), `git reflog expire` and
  `git reflog delete` (a commit HEAD was moved away from stays in a reflog, which keeps it reachable);
- `git checkout ... -- <path>` or `git restore <path>` (not only `--staged`) over a file with changes git has not
  committed: they are lost (`.claude/rules/tests.md`: copy the file first and write the copy back).

A command that destroys a database is `database_guard.py`'s.

The line is split into its simple commands (`shell_commands.py`), each run in the
folder the `cd`s before it lead to.

    python scripts/checks/history_guard.py hook
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from calls import bash_command, denying, main_of
from parsing import Json
from repo import ROOT
from shell_commands import commands

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

GLOBAL_VALUED = frozenset({"-C", "-c", "--git-dir", "--work-tree", "--namespace"})
FORCE = frozenset({"--force", "--force-with-lease", "--force-if-includes", "--mirror"})
REWRITES = frozenset({"filter-branch", "filter-repo", "replace"})
SOURCE = frozenset({"-s", "--source"})


def subcommand(words: list[str]) -> tuple[str, list[str]]:
    """A git command's subcommand and the words after it (`git -C x push -f` gives `push`, `[-f]`)."""
    skip = False
    for index, word in enumerate(words):
        if skip or word in GLOBAL_VALUED:
            skip = not skip and word in GLOBAL_VALUED
        elif not word.startswith("-"):
            return word, words[index + 1 :]
    return "", []


def forced(args: list[str]) -> bool:
    """Does `git push` get a force switch or a `+` refspec?"""
    short = [word[1:] for word in args if word.startswith("-") and not word.startswith("--")]
    return (
        any(word.split("=")[0] in FORCE for word in args)
        or any("f" in flags for flags in short)
        or any(word.startswith("+") for word in args)
    )


def overwritten(sub: str, args: list[str]) -> list[str]:
    """The paths a `git checkout -- <path>` or a `git restore <path>` writes over in the working tree."""
    if sub == "checkout":
        return args[args.index("--") + 1 :] if "--" in args else []
    if sub != "restore" or ({"--staged", "-S"} & set(args) and not {"--worktree", "-W"} & set(args)):
        return []
    paths, skip = [], False
    for word in args:
        if skip or word in SOURCE:
            skip = not skip and word in SOURCE
        elif not word.startswith("-"):
            paths.append(word)
    return paths


def changed(paths: list[str], cwd: Path) -> bool:
    """Do any of the paths hold changes git has not committed? A folder that does not exist cannot tell: yes."""
    if not cwd.is_dir():
        return True
    done = subprocess.run(  # noqa: S603 - git with fixed arguments and the command's own paths
        ["git", "status", "--porcelain", "--", *paths],  # noqa: S607 - git from PATH
        cwd=cwd,
        capture_output=True,
        check=False,
        text=True,
    )
    return bool(done.stdout.strip())


def git_reason(words: list[str], cwd: Path) -> str | None:
    """Why one git command rewrites history or destroys uncommitted work, or None."""
    sub, args = subcommand(words)
    if sub == "push" and forced(args):
        return "a force push rewrites the remote's history; never force-push (.claude/rules/workflow.md)"
    rebase = sub == "rebase" and not {"--abort", "--quit"} & set(args)
    dropped = (sub == "reflog" and args[:1] in (["expire"], ["delete"])) or (sub == "reset" and "--hard" in args)
    if rebase or sub in REWRITES or (sub == "commit" and "--amend" in args) or dropped:
        return f"`git {sub}` rewrites history or throws work away; never rewrite history: add a new commit instead"
    paths = overwritten(sub, args)
    if paths and changed(paths, cwd):
        return (
            f"`git {sub}` would overwrite uncommitted changes in {' '.join(paths)}; copy the file first and write "
            "the copy back (.claude/rules/tests.md)"
        )
    return None


def reason(line: str, cwd: Path) -> str | None:
    """Why the command line rewrites history or throws work away, or None."""
    for command in commands(line, cwd):
        words = command.words
        why = git_reason(words[words.index("git") + 1 :], command.cwd) if "git" in words else None
        if why is not None:
            return why
    return None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The reason to refuse a Bash call that rewrites history or throws work away, else None."""
    command, cwd = bash_command(event), event.get("cwd")
    if command is None:
        return None
    return reason(command, Path(cwd) if isinstance(cwd, str) else root)


main = main_of(denying(decide), __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
