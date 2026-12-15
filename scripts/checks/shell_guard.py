"""No shell command writes a protected file; a delete git cannot undo is put to the owner, never done unseen.

A Claude Code PreToolUse hook on Bash (`.claude/settings.json`). The protected paths are `guarded.PROTECTED`: the
owner's approvals, the hooks' settings, the guard scripts and git's hooks, `scripts/quality.sh`, the lint configs,
the manifests and release-please's files. Each simple command of the line (`shell_commands.py`) is judged in the
folder it runs in; a path it names is matched as the file it reaches (case ignored, `..` and symlinks resolved, a
glob matched as text against the repository's files, `shell_globs.py`). A delete or move of a file outside the
repository or one git does not track asks the owner, naming each target; a `.git` folder, a folder that holds the
repository and a target the hook cannot read are refused (`shell_deletes.py`). Refused, with the reason:

- a redirect into a protected file (`>`, `>>`, `>|`, `&>`);
- a writer on it: `tee`, `rm`, `mv`, `touch`, `truncate`, `chmod`, an editor, `patch`, `dd of=`; the destination of
  `cp`, `install`, `ln`, `rsync`; `sed -i`, `perl -i`; a formatter that rewrites (`ruff format`, `--fix`,
  `prettier --write`); `git checkout`, `restore`, `rm`, `mv` naming it. A folder that holds protected files counts;
- an interpreter (`python`, `node`, `bash`, `perl`...) whose inline code (`-c`, `-e`) or here-document names one;
- a protected path kept in a variable, handed to `xargs` or `find -exec`, or a write whose target the hook cannot
  read (`$f`, `` `...` ``) in a command that names a protected path anywhere;
- a git command that may write, with `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` or `GIT_COMMON_DIR` set to a value
  the hook cannot read before it or earlier on the line (an assignment, `export`, `declare -x`; `shell_git.py`),
  wherever it points;
- anything but a reader (`cat`, `grep`, `jq`, `diff`, `git diff`...) on the owner's files (`guarded.OWNER_ONLY`,
  also by their bare names; what `echo` and `printf` print is text, where they print to counts; a reader's redirect
  that lands outside the repository, in no owner file, is a copy, `cat .claude/settings.json > /tmp/s.json`), and
  recording the guards' hashes by the shared core's `guard_manifest.py record` (the owner's alone, in his terminal;
  after his yes in AskUserQuestion the agent runs `record-asked`, which the core's own_config.py lets through once).

Running a protected script (`bash scripts/quality.sh`, `uv run python scripts/checks/roadmap.py write`) passes. A
shell is too rich to judge completely. A word the file system cannot take as a path (too long, a NUL byte) is
judged as text; where the disk's answer decides a write or a delete, no answer counts as the worse one, and a
file-system error the hook did not foresee refuses the command, never crashes the hook. The stage `guards` (the
core's `guard_manifest.py check`) is what catches a guard changed by any other route.

    python scripts/checks/shell_guard.py hook
"""

from __future__ import annotations

import os
import re
import sys
from dataclasses import replace
from pathlib import Path

from calls import bash_command, main_of
from guarded import OWNER_ONLY, same
from parsing import Json, deny
from repo import ROOT
from shell_assignments import home_spelled, project_dir_dropped
from shell_commands import Command, commands
from shell_deletes import DELETERS, Verdict, delete_answer, verdict
from shell_git import repository_unread
from shell_globs import spared
from shell_hidden import hidden_reason
from shell_reads import READERS, reads
from shell_targets import INTERPRETERS, UNKNOWN, Named, assigned, named, program, resolve, targets, written_words

LEVEL = "deny a protected write; ask a delete"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

OWNER_NAMES = ("approved-weakenings", "settings.local")
SPREADERS = frozenset({"xargs", "parallel", "-exec", "-execdir", "-ok", "-okdir", "--exec", "--exec-batch"})
SPREADS_IN_TEXT = re.compile(r"(?<![\w-])(?:xargs|parallel|-exec(?:dir)?|-ok(?:dir)?|--exec(?:-batch)?)(?![\w-])")
# readers whose words run nothing: find runs -exec, awk system(), sed its w command, less and more a shell, rg --pre
PLAIN_READERS = READERS - {"find", "awk", "sed", "less", "more", "rg", "bat"}
# an option with a value; -I, -J and -i are left out: their replace string makes the program unknown (fails closed)
XARGS_VALUED = frozenset({"-n", "-L", "-P", "-s", "-d", "-E", "-a", "-R", "-S"})
XARGS_FLAGS = frozenset({"-0", "-r", "-t", "-x", "-o"})  # options without a value
ASSIGNED_NAME = re.compile(r"([A-Za-z_]\w*)\+?=")
# names a reader takes from its environment to find a config or a program, whether or not the shell exports them yet
EXPORTED_NAMES = re.compile(
    r"(?:HOME|PATH|DIR|ENV|PAGER|EDITOR|VISUAL|IFS|SHELL)$|CONFIG|OPEN"
    r"|^(?:XDG_|GIT_|LESS|BAT_|LD_|DYLD_|PYTHON|NODE_|NPM_|BASH|ZSH|PROMPT|PS\d)"
)
# readers that an option turns into writers (`sort -o`), with the options of theirs that take no value: under xargs
# only these may stand before the closing `--`, so that `--` cannot be an option's value (`sort -o --`)
OPTION_WRITERS = {
    "sort": frozenset({"-b", "-d", "-f", "-g", "-i", "-M", "-h", "-n", "-R", "-r", "-V", "-c", "-C", "-m", "-s", "-u"}),
    "tree": frozenset({"-a", "-d", "-f", "-i", "-l", "-x", "-p", "-s", "-h", "-u", "-g", "-D", "-F", "-q", "-N", "-r"}),
    "file": frozenset({"-b", "-i", "-L", "-h", "-z", "-k", "-s", "-N", "-n", "-r", "-E", "-0", "-p"}),
}


def owner_reason(command: Command, found: list[Named]) -> str | None:
    """Why a command other than a reader touches the owner's files, or None. What `echo` or `printf` print is text (a
    commit message may name a file); only where they print to counts."""
    if program(command.words)[:1] in (["echo"], ["printf"]) and "-v" not in command.words:
        target = replace(command, words=[], fed="")
        return owner_reason(target, named(target, ROOT))
    text = " ".join([*command.words, command.fed]).casefold()
    mentioned = any(name in text for name in OWNER_NAMES) or any(
        item.relative is not None and same(item.relative, owner) for item in found for owner in OWNER_ONLY
    )
    if mentioned and not reads(command) and not copied_out(command):
        return "only the owner changes his files (`.claude/approved-weakenings.json`, `.claude/settings*.json`)"
    return None


def copied_out(command: Command) -> bool:
    """Is it a reader whose every redirect lands outside the repository, in no owner file by path or by name
    (`cat .claude/settings.json > /tmp/s.json`)? A target the hook cannot read (`> "$f"`) may be any file."""
    writes = [target for target in command.redirects if target != "/dev/null" and not target.isdigit()]
    if not writes or not reads(replace(command, redirects=[])):
        return False
    by_name = any(name in target.casefold() for target in writes for name in OWNER_NAMES)
    # any .claude folder holds Claude Code's own settings, the user's global ones too (`> ~/.claude/settings.json`)
    by_name = by_name or any(".claude" in target.casefold().replace("\\", "/").split("/") for target in writes)
    found = [item for target in writes for item in resolve(target, command.cwd, ROOT)]
    return not by_name and all(item.relative is None and not item.unknown for item in found)


def only_reads(found: list[Command]) -> bool:
    """Does every command on the line but its bare assignments only read? git does not count: it takes its index
    and folders from variables the line may have set (`GIT_INDEX_FILE=x; git status` writes x)."""
    return all(program(c.words)[0] != "git" and reads(c) for c in found if program(c.words))


def private(command: Command) -> bool:
    """Does the command set only names no program sees: none the shell exports already (`HOME`, `PATH`) and none
    that tells a program where its config is (`XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL`, `BAT_CONFIG_PATH`)?"""
    matches = [ASSIGNED_NAME.match(word) for word in command.words]  # `HOME[0]=.` sets HOME: an odd left side fails
    names = [match.group(1) for match in matches if match]
    plain = all(matches)
    return plain and all(name not in os.environ and not EXPORTED_NAMES.search(name) for name in names)


def reading_targets(command: Command, found: list[Named], root: Path) -> list[Named]:
    """`targets` on a line whose every other command only reads: a private variable set alone
    (`C=dir; sed -n 1p $C/x`) is no place written there, since nothing on the line writes through it."""
    values = assigned(command)
    if not program(command.words) and private(command) and not any(UNKNOWN.search(value) for value in values):
        return [item for raw in command.redirects for item in resolve(raw, command.cwd, root)]
    return targets(command, found, root)


def command_reason(command: Command, *, anywhere: bool, quiet: bool = False) -> str | None:
    """Why one simple command writes a protected file, or None."""
    words = " ".join(command.words)
    if "guard_manifest" in words and "record" in command.words:
        return "recording the guards' hashes is the owner's step: his yes, then the core's record-asked"
    found = named(command, ROOT)
    owner = owner_reason(command, found) or hidden_reason(command, anywhere=anywhere)
    if owner is not None:
        return owner
    deletes = program(command.words)[:1] and program(command.words)[0] in DELETERS
    for target in (reading_targets if quiet else targets)(command, found, ROOT):
        if deletes and spared(target.raw, command.cwd, ROOT):
            continue  # a link behind a glob outside the repository: the delete is put to the owner (`shell_deletes`)
        if target.unknown and anywhere:
            return f"`{target.raw}` is a write the hook cannot read, in a command that names a protected file"
        if target.protected:
            return f"it writes `{target.relative}`"
    return None


def to_root(command: Command, item: Named) -> bool:
    """Is it a `cd` or `pushd` to the repository's top? A command runs there anyway, so naming it says nothing; a
    move into any folder below it still counts."""
    return program(command.words)[:1] in (["cd"], ["pushd"]) and item.relative == "."


def xargs_reads(words: list[str]) -> bool:
    """Does `xargs` hand its paths to a plain reader (`xargs -n1 basename`, `xargs wc -l`)? Its options and their
    values are skipped; the first other word is the program it runs. Only options it knows are skipped: a long option
    or an unknown one may take the next word as its value, so the program is not known (fails closed)."""
    rest = words[[word.rsplit("/", 1)[-1] for word in words].index("xargs") + 1 :]
    while rest and rest[0].startswith("-") and rest[0] != "--":
        if rest[0] in XARGS_VALUED:
            rest = rest[2:]
        elif rest[0] in XARGS_FLAGS or (rest[0][:2] in XARGS_VALUED and len(rest[0]) > 2):
            rest = rest[1:]
        else:
            return False
    rest = rest[1:] if rest[:1] == ["--"] else rest
    # a reader that writes (`sort -o`), or `uniq`, whose output file xargs may append, runs no plain read; nor one
    # that can write when a piped word is an option (`-o x`) unless `--` closes its options after flags only
    if not rest or rest[0] == "uniq" or (rest[0] in OPTION_WRITERS and not closed_options(rest)):
        return False
    return rest[0] in PLAIN_READERS and not written_words(rest)


def closed_options(rest: list[str]) -> bool:
    """Does `sort`, `tree` or `file` end in a `--` that closes its options, with only its value-less flags before it
    (`sort -u --`)? A word before `--` that may take a value (`sort -o --`, `tree -L --`) could make `--` that value."""
    flags = OPTION_WRITERS[rest[0]]
    return rest[-1] == "--" and all(word in flags for word in rest[1:-1])


def spreads(command: Command) -> bool:
    """Does the command run another on paths it is handed (`xargs rm`, `find -exec`, `fd -x`)? A whole word counts
    wherever it stands (`nice -n 5 xargs`); inside a longer word only where an interpreter runs that text
    (`sh -c '... | xargs rm'`), so a quoted pattern or commit message that names one runs nothing."""
    if program(command.words)[:1] and program(command.words)[0] in PLAIN_READERS:
        return False  # `grep xargs file`: a plain reader's words are text it reads
    words = {word.rsplit("/", 1)[-1] for word in command.words}
    if words & SPREADERS == {"xargs"} and xargs_reads(command.words):
        words = words - {"xargs"}
    if words & SPREADERS or (words & {"fd", "fdfind"} and words & {"-x", "-X"}):
        return True
    runs_text = any(INTERPRETERS.match(word) or word in {"eval", "source"} for word in words)
    return runs_text and SPREADS_IN_TEXT.search(" ".join(command.words) + command.fed) is not None


def reason(command_line: str, cwd: Path) -> str | None:
    """Why the command line writes a protected file, or None."""
    found = [project_dir_dropped(c, command_line, ROOT) for c in commands(home_spelled(command_line), cwd)]
    anywhere = any(item.protected for command in found for item in named(command, ROOT) if not to_root(command, item))
    if anywhere and any(spreads(command) for command in found):
        return "a protected path is handed on (`xargs`, `find -exec`): the hook cannot see what is done to it"
    quiet = only_reads(found) and "<(" not in command_line and ">(" not in command_line  # what runs inside is unseen
    for command in found:
        why = command_reason(command, anywhere=anywhere, quiet=quiet)
        if why is not None:
            return why
    if repository_unread(found):
        return "git's repository, work tree or index is a value the hook cannot read: which repository git touches"
    return None


def decide(event: dict[str, Json]) -> str | None:
    """The answer for a Bash call: deny a write to a protected file or a delete that may never happen, ask the
    person about a delete git cannot undo, else None."""
    command, cwd = bash_command(event), event.get("cwd")
    if command is None:
        return None
    folder, found = Path(cwd) if isinstance(cwd, str) else ROOT, Verdict()
    try:
        why = reason(command, folder)
        found = verdict(commands(command, folder), ROOT) if why is None else found
    except (OSError, ValueError, RuntimeError) as error:  # a name the file system cannot take (too long, a NUL)
        why = f"a path the file system cannot read, so the hook fails closed ({type(error).__name__}: {error!s:.80})"
    if why is not None:
        return deny(
            f"This command writes a protected file: {why}. The guards, their settings and the owner's approvals "
            "change only through Edit and Write, where the hooks see the change and the person is asked "
            "(Docs/Quality.md -> Hooks); the owner's approvals and the guards' hashes only by his hand. Code fed to "
            "an interpreter (`python3 - <<EOF`, `-c`) counts as writing every path it names: to read, use Read, cat "
            "or jq."
        )
    return delete_answer(found)


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
