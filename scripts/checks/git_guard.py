"""git's own hooks always run: no `--no-verify`, no other hooks folder, no skip switch.

A Claude Code PreToolUse hook on Bash (`.claude/settings.json`), the port of a hook from another CodeStreamly
repository. git's `commit-msg` hook (`.githooks/`, set by `bash scripts/setup.sh`) checks every commit message; a
command that would skip it is refused, with the reason:

- `--no-verify` on any git command, and `git commit -n` (its short form, alone or in a cluster such as `-nm`);
- another hooks folder: `git -c core.hooksPath=...`, or `git config core.hooksPath` set to anything but `.githooks`
  (or unset);
- a skip switch in the environment: `HUSKY=0`, `HUSKY_SKIP_HOOKS`, `SKIP_HOOKS`, `GIT_HOOKS_SKIP`, `--no-hooks`.

A command that writes a protected file, the owner's approvals among them, is refused by `shell_guard.py`.

The command is split into shell words and into its commands at `&&`, `||`, `;` and `|`; a commit message that merely
mentions `-n` is a value, not a flag.

    python scripts/checks/git_guard.py hook
"""

from __future__ import annotations

import re
import sys

from calls import main_of
from parsing import Json, deny, shell_words

SEPARATORS = frozenset({"&&", "||", ";", "|"})
SKIP_ENV = re.compile(r"(?:^|[\s;&|(])(?:export\s+)?(HUSKY=0|HUSKY_SKIP_HOOKS=\S*|SKIP_HOOKS=\S*|GIT_HOOKS_SKIP=\S*)")
VALUED = frozenset("mFCct")  # commit's short options that take a value: the rest of the cluster, or the next word
VALUED_LONG = frozenset({"--message", "--file", "--reuse-message", "--reedit-message", "--author", "--date"})


def commands(command: str) -> list[list[str]]:
    """The command's shell words, split into its commands; the raw words when it does not split."""
    words = shell_words(command)
    if not isinstance(words, list):
        words = command.split()
    found: list[list[str]] = [[]]
    for word in words:
        if word in SEPARATORS:
            found.append([])
        else:
            found[-1].append(word)
    return [c for c in found if c]


def commit_skips(words: list[str]) -> bool:
    """Does `git commit` get `-n`, alone or in a cluster, before a short option that takes a value?"""
    skip_next = False
    for word in words:
        if skip_next or word in VALUED_LONG:
            skip_next = not skip_next and word in VALUED_LONG
            continue
        if word.startswith("-") and not word.startswith("--"):
            flags = word[1:]
            cut = next((i for i, ch in enumerate(flags) if ch in VALUED), len(flags))
            if "n" in flags[:cut]:
                return True
            skip_next = cut == len(flags) - 1
    return False


def hooks_path(words: list[str]) -> str | None:
    """Why a git command points git at another hooks folder, or None."""
    joined = " ".join(words)
    if re.search(r"(?:^|\s)-c\s*core\.hookspath=", joined, re.IGNORECASE):
        return "`-c core.hooksPath=` runs git without the repository's hooks"
    lowered = [word.lower() for word in words]
    if "config" not in lowered or "core.hookspath" not in lowered:
        return None
    value = words[lowered.index("core.hookspath") + 1 :]
    if "--unset" in lowered or value[:1] not in ([], [".githooks"]):
        return "`git config core.hooksPath` may only be `.githooks` (bash scripts/setup.sh)"
    return None


def git_reason(words: list[str]) -> str | None:
    """Why one git command skips the hooks, or None."""
    if "--no-verify" in words or "--no-hooks" in words:
        return "`--no-verify` skips git's hooks"
    if "commit" in words and commit_skips(words[words.index("commit") + 1 :]):
        return "`git commit -n` is `--no-verify`"
    return hooks_path(words)


def reason(command: str) -> str | None:
    """Why the command skips git's hooks, or None."""
    if found := SKIP_ENV.search(command):
        return f"`{found.group(1)}` switches the hooks off"
    for words in commands(command):
        git = next((i for i, word in enumerate(words) if word == "git"), None)
        why = git_reason(words[git:]) if git is not None else None
        if why is not None:
            return why
    return None


def decide(event: dict[str, Json]) -> str | None:
    """The deny answer for a Bash call that skips git's hooks, else None."""
    tool_input = event.get("tool_input")
    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    if event.get("tool_name") != "Bash" or not isinstance(command, str):
        return None
    why = reason(command)
    if why is None:
        return None
    return deny(
        f"{why}. git's hooks check every commit (.githooks/commit-msg, the commit message rules); they always run. "
        "Fix what the hook refuses instead (.claude/rules/workflow.md)."
    )


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
