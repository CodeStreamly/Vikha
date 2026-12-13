"""Whether a simple shell command only reads, for the shell guard (`shell_guard.py`, `shell_hidden.py`).

A reader (`cat`, `grep`, `jq`, `diff`...) with no redirect but to `/dev/null` or another of its own outputs, `sed`
without `-i` whose scripts only print (no `w`, `W`, `e`, no `-f` file), a git command that reads (`show`, `log`,
`diff`...) without `--output`, or a plain `git add`; what it writes is read by `shell_targets.py`.
"""

from __future__ import annotations

import re
from itertools import pairwise

from shell_commands import Command
from shell_targets import git_command, program, written_words

READERS = frozenset(
    {"cat", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg", "wc", "jq", "diff", "cmp", "ls", "stat"}
    | {"shasum", "sha256sum", "md5", "md5sum", "file", "bat", "sort", "uniq", "cut", "nl", "readlink", "realpath"}
    | {"basename", "dirname", "test", "[", "echo", "printf", "true", "find", "tree", "du", "sed", "column"}
)
# options by which a reader writes or runs: `less -o`, `find -fprint` and `-exec`; `awk` is no reader at all (its
# `print > file` and `system()` write and run)
LESS_WRITES = re.compile(r"-[^-]*[oO].*")  # `-o file`, `-O file`, `-So file`: less copies its input there
SED_LONG_SAFE = frozenset({"--quiet", "--silent", "--regexp-extended", "--posix", "--debug", "--sandbox", "--"})
FIND_WRITES = frozenset({"-exec", "-execdir", "-ok", "-okdir", "-delete", "-fls", "-fprint", "-fprint0", "-fprintf"})
GIT_READS = frozenset({"show", "log", "diff", "status", "blame", "grep", "ls-files", "cat-file", "rev-parse"})
SED_ADDRESS = r"(?:\d+(?:~\d+)?|\$|/(?:[^/\\\n]|\\.)*/[IM]*)"
SED_PART = r"(?:[^/\\\n]|\\.)*"
SED_RANGE = rf"(?:{SED_ADDRESS}\s*(?:,\s*{SED_ADDRESS})?)?\s*!?"
SED_ACTION = rf"(?:[pPl=dDnNqQgGhHx]|s/{SED_PART}/{SED_PART}/[gpiI\d]*)"
SED_SAFE = re.compile(rf"(?:\s*{SED_RANGE}\s*{SED_ACTION}\s*;?)*\s*")  # printing only: no `w`, `W`, `e`, `r`, braces
STAGE_PLAIN = frozenset({"-A", "--all", "-u", "--update", "--"})  # `git add` with only these stages files as they are


def reads(command: Command) -> bool:
    """Does the command only read: a reader with no redirect but to `/dev/null` or another of its own outputs (`2>&1`),
    `sed` without `-i`, or a git command that reads?"""
    words = program(command.words)
    writes = [target for target in command.redirects if target != "/dev/null" and not target.isdigit()]
    if writes or not words or written_words(words):
        return False
    git_reads = words[0] == "git" and bool(GIT_READS & set(git_command(words)[:1]))
    if git_reads and any(git_output(word) for word in words):
        return False  # `git diff --output=<file>` writes it
    if words[0] == "sed" and not sed_reads(words[1:]):
        return False
    if option_writes(words):
        return False
    return words[0] in READERS or git_reads or staged(command.words)


def option_writes(words: list[str]) -> bool:
    """Does an option make the reader write or run: `less -o`/`-O`/`--log-file`, `find -fprint` or `-exec`? A long
    option of `less` the hook does not know counts as writing. `sort -o`, `tree -o`, `file -C`, `rg --pre` and
    uniq's output are `shell_targets.reader_writes`."""
    name, rest = words[0], words[1:]
    if name == "less":
        return any(word.startswith("--") or LESS_WRITES.fullmatch(word) for word in rest)
    return name == "find" and bool(FIND_WRITES & set(rest))


def git_output(word: str) -> bool:
    """Does the word make git write a file: `-o`, `--output`, `--output-directory`, or a prefix of them git takes
    (`--out=x`)? `--o` alone is ambiguous (`--oneline`), so a prefix counts from four characters."""
    name = word.split("=", 1)[0]
    long = len(name) >= 4 and ("--output-directory".startswith(name) or "--output".startswith(name))
    return word == "-o" or long


def sed_reads(words: list[str]) -> bool:
    """Is every script of a `sed` one the hook can read and only prints (`1,5p`, `/a/,/b/p`, `s/a/b/g`)? A `w` or
    `W` command or flag writes a file, `e` runs one, and a script file (`-f`) is unread."""
    if any(word.startswith("--") and not expression(word) and word not in SED_LONG_SAFE for word in words):
        return False  # a long option the hook does not know may be a shortened `--file` or `--in-place`
    scripts = [value for flag, value in pairwise(words) if flag == "-e" or expression(flag) or clustered_e(flag)]
    scripts += [word.split("=", 1)[1] for word in words if expression(word) and "=" in word]
    scripts += [word[2:] for word in words if word.startswith("-e") and len(word) > 2]  # `-e1p`, `-e'w x'`
    if any(word in ("-f", "--file") or word.startswith(("--file=", "-f")) for word in words):
        return False
    if not scripts:
        scripts = [word for word in words if not word.startswith("-")][:1]
    return all(SED_SAFE.fullmatch(script) for script in scripts)


def expression(word: str) -> bool:
    """Is it sed's `--expression`, whole or shortened as sed takes it (`--e`, `--expr=x`)?"""
    name = word.split("=", 1)[0]
    return len(name) >= 3 and "--expression".startswith(name)


def clustered_e(flag: str) -> bool:
    """Is it a cluster of short flags that ends in `e` (`-ne`), so the next word is a script?"""
    return flag.startswith("-") and not flag.startswith("--") and len(flag) > 2 and flag.endswith("e")


def staged(words: list[str]) -> bool:
    """Is it a plain `git add` that puts files into the index as they are? No git option before it (`-c core.editor`),
    no option of its own but `-A`, `-u` and `--` (`-e`, `-p`, `-i` would let an editor choose what is staged), and no
    environment set for it (`GIT_EDITOR=...`)."""
    plain = all(word in STAGE_PLAIN or not word.startswith("-") for word in words[2:])
    return words[:2] == ["git", "add"] and plain
