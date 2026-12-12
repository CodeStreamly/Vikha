"""Whether a simple shell command only reads, for the shell guard (`shell_guard.py`, `shell_hidden.py`).

A reader (`cat`, `grep`, `jq`, `diff`...) with no redirect but to `/dev/null` or another of its own outputs, `sed`
without `-i`, a git command that reads (`show`, `log`, `diff`...) or a plain `git add`; what it writes is read by
`shell_targets.py`.
"""

from __future__ import annotations

from shell_commands import Command
from shell_targets import git_command, program, written_words

READERS = frozenset(
    {"cat", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg", "wc", "jq", "diff", "cmp", "ls", "stat"}
    | {"shasum", "sha256sum", "md5", "md5sum", "file", "bat", "sort", "uniq", "cut", "nl", "readlink", "realpath"}
    | {"basename", "dirname", "test", "[", "echo", "printf", "true", "find", "tree", "du", "awk", "sed", "column"}
)
GIT_READS = frozenset({"show", "log", "diff", "status", "blame", "grep", "ls-files", "cat-file", "rev-parse"})
STAGE_PLAIN = frozenset({"-A", "--all", "-u", "--update", "--"})  # `git add` with only these stages files as they are


def reads(command: Command) -> bool:
    """Does the command only read: a reader with no redirect but to `/dev/null` or another of its own outputs (`2>&1`),
    `sed` without `-i`, or a git command that reads?"""
    words = program(command.words)
    writes = [target for target in command.redirects if target != "/dev/null" and not target.isdigit()]
    if writes or not words or written_words(words):
        return False
    git_reads = words[0] == "git" and bool(GIT_READS & set(git_command(words)[:1]))
    return words[0] in READERS or git_reads or staged(command.words)


def staged(words: list[str]) -> bool:
    """Is it a plain `git add` that puts files into the index as they are? No git option before it (`-c core.editor`),
    no option of its own but `-A`, `-u` and `--` (`-e`, `-p`, `-i` would let an editor choose what is staged), and no
    environment set for it (`GIT_EDITOR=...`)."""
    plain = all(word in STAGE_PLAIN or not word.startswith("-") for word in words[2:])
    return words[:2] == ["git", "add"] and plain
