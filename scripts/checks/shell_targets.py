"""What a simple shell command names and what it writes, for `shell_guard.py`.

`named` finds every path-like piece of the command's words, its redirects and its here-document, resolved in the
folder the command runs in (`guarded.relative`; a glob matched as text against the repository's files,
`shell_globs.py`, never walked on disk). `targets` says which of them the command writes, from what the program is:
a redirect, a writer, a copy's destination, an in-place edit, a formatter that rewrites, a git command that rewrites
the work tree (its paths read from every folder `-C` and `--work-tree` may point to), an output option's value
(`cp -t`, `curl -o`, `wget -O`, `tar -C`, `unzip -d`), or any path in an interpreter's inline code or in the words of
a command that runs them as shell (`eval`, `source`, `trap`, `mapfile -C`). A variable's value counts as a place
written too: every `X=v`, `X+=v`, `A[i]=v` standing alone or before `git` (one before another program is only that
program's environment), `for X in v` when `X` has a capital letter (an environment name; a `$x` written to is a write
the hook cannot read anyway), but not what `echo` and `printf` print; and what `printf -v`, `read`, `mapfile` and
`readarray` store, unknown when it comes from a pipe, a file or a format. `reads` says whether the command only reads.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

from guarded import PROTECTED, covers, expanded, matches, relative
from parsing import firsts
from shell_commands import Command
from shell_globs import GLOB, guessed, matched

PATHISH = re.compile(r"[^\s'\"`(){},;=<>|&:]+")
UNKNOWN = re.compile(r"[$`]|^(?=[^\s]*/)[^\s]*%[-#0-9.]*[a-zA-Z]")  # an expansion, or a path `printf` fills (`a/%s`)
DOTS = re.compile(r"\.+")  # dots only: in code fed to a non-shell interpreter a path only when quoted ('.')
PROSE = re.compile(r"^(?:python[\d.]*|pypy3?|node|deno|bun)$")  # where `.` alone is punctuation unless it runs a shell
LAUNCHES = re.compile(r"system|subprocess|popen|exec|spawn|shell|Command", re.IGNORECASE)
QUOTED_DOTS = re.compile(r"""['"](\.+)['"]""")
WRAPPERS = frozenset({"sudo", "env", "command", "exec", "nohup", "time", "nice", "builtin", "npx", "bunx"})
RUNNERS = {"uv": "run", "pnpm": "exec", "poetry": "run", "pipx": "run", "npm": "exec", "yarn": "exec"}
READERS = frozenset(
    {"cat", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "rg", "wc", "jq", "diff", "cmp", "ls", "stat"}
    | {"shasum", "sha256sum", "md5", "md5sum", "file", "bat", "sort", "uniq", "cut", "nl", "readlink", "realpath"}
    | {"basename", "dirname", "test", "[", "echo", "printf", "true", "find", "tree", "du", "awk", "sed", "column"}
)
ASSIGNMENT = re.compile(r"^\w+(?:\[[^]]*\])?\+?=(.*)$", re.DOTALL)  # X=v, X+=v, A[0]=v
PRINTERS = frozenset({"echo", "printf"})  # their `X=$Y` arguments are text, not assignments
WRITERS = frozenset(
    {"tee", "rm", "rmdir", "mv", "unlink", "truncate", "touch", "chmod", "chown", "chflags", "xattr", "shred", "srm"}
    | {"ed", "ex", "vi", "vim", "nvim", "nano", "emacs", "patch", "sponge", "mkfifo", "setfacl", "trash"}
)
DESTINATIONS = frozenset({"cp", "install", "ln", "rsync", "ditto", "scp", "gcp"})
INTERPRETERS = re.compile(r"^(?:python[\d.]*|pypy3?|node|deno|bun|perl|ruby|php|lua|(?:ba|z|da|k)?sh|fish|osascript)$")
SHELL_RUNNERS = frozenset({"eval", "source", ".", "trap", "watch", "script"})
SETTERS = frozenset({"read", "mapfile", "readarray"})  # set a variable without `=`, like `printf -v NAME`
TARGET_DIRECTORY = frozenset({"-t", "--target-directory"})
OUTPUTS = {
    "curl": frozenset({"-o", "--output"}),
    "wget": frozenset({"-O", "--output-document", "-P", "--directory-prefix"}),
    "tar": frozenset({"-C", "--directory"}),
    "unzip": frozenset({"-d"}),
    **dict.fromkeys(("cp", "mv", "ln", "install", "gcp"), TARGET_DIRECTORY),
}
GIT_VALUED = frozenset({"-C", "-c", "--git-dir", "--work-tree", "--namespace"})
INLINE = frozenset({"-c", "-e", "-E", "--eval", "-", "-p", "--print", "-r"})
IN_PLACE = re.compile(r"^(?:-[a-zA-Z]*i|--in-place|-i\S*|inplace)")
REWRITES = frozenset({"--write", "-w", "--fix", "--fix-only", "--apply", "--apply-unsafe"})
GIT_WRITES = frozenset({"checkout", "restore", "rm", "mv", "apply", "reset", "clean", "stash", "switch", "am"})
GIT_READS = frozenset({"show", "log", "diff", "status", "blame", "grep", "ls-files", "cat-file", "rev-parse"})
STAGE_PLAIN = frozenset({"-A", "--all", "-u", "--update", "--"})  # `git add` with only these stages files as they are


@dataclass(frozen=True)
class Named:
    """A path-like piece of a command: as written, relative to the repository (None outside it), and its standing."""

    raw: str
    relative: str | None
    protected: bool
    unknown: bool = False


def resolve(raw: str, cwd: Path, root: Path) -> list[Named]:
    """The files a piece names: its glob's matches as text (`shell_globs.py`; or the piece itself), protected or not."""
    if not raw:
        return []
    tilde = expanded(raw, cwd) is None  # `~-`, `~nobody`: may be any folder, the repository's too
    spelled = matched(raw, cwd, root) if GLOB.search(raw) and not UNKNOWN.search(raw) and not tilde else []
    if UNKNOWN.search(raw) or tilde or spelled is None:  # a glob git cannot list files for may name any of them
        return [Named(raw, None, protected=spelled is None or tilde or guessed(raw, cwd, root), unknown=True)]
    found: list[Named] = []
    for piece in spelled or [raw]:
        inside = relative(piece, root, cwd)
        folder = inside is not None and (root / inside).is_dir() and covers(inside, PROTECTED)
        found.append(Named(piece, inside, protected=inside is not None and (matches(inside, PROTECTED) or folder)))
    return found


def named(command: Command, root: Path) -> list[Named]:
    """Every path-like piece the command names, in its words, its redirects and its here-document."""
    words = program(command.words)
    code = bool(words) and bool(PROSE.match(words[0])) and not LAUNCHES.search(command.fed)
    said = "\n".join([*command.words, *command.redirects]) + ("" if code else "\n" + command.fed)
    fed = firsts(PATHISH, command.fed) if code else []  # in Python, Node...: a bare dot is punctuation, '.' a path
    quoted = set(firsts(QUOTED_DOTS, command.fed))
    pieces = {
        piece
        for piece in [*firsts(PATHISH, said), *(item for item in fed if not DOTS.fullmatch(item) or item in quoted)]
        if "/" in piece or "." in piece
    }
    pieces |= {word for word in [*command.words, *command.redirects] if UNKNOWN.search(word)}
    if words[:1] in (["cd"], ["pushd"]):  # `cd scripts`: a folder named bare, with no slash or dot, is still a path
        pieces |= set(arguments(words))
    if words[:1] == ["for"] and words[2:3] == ["in"]:  # `for d in scripts`: each value may be a folder written into
        pieces |= set(words[3:])
    return [item for piece in sorted(pieces) for item in resolve(piece, command.cwd, root)]


def program(words: list[str]) -> list[str]:
    """The words from the program on: leading assignments, `sudo`, `env`, `uv run` and the like taken off."""
    rest = list(words)
    while rest:
        head = rest[0].rsplit("/", 1)[-1]
        if head in WRAPPERS or rest[0].startswith("-") or ("=" in rest[0] and not rest[0].startswith("-")):
            rest = rest[1:]
        elif head in RUNNERS and rest[1:2] == [RUNNERS[head]]:
            rest = rest[2:]
        elif head == "script" and quiet_terminal(rest):
            rest = rest[rest.index("/dev/null") + 1 :]
        else:
            return [head, *rest[1:]]
    return []


def quiet_terminal(words: list[str]) -> bool:
    """Is it exactly `script [-q] /dev/null <command>`: a terminal for the command and no record kept? Any other
    option or file keeps `script` the program, so the file it records into counts."""
    rest = words[2:] if words[1:2] == ["-q"] else words[1:]
    return rest[:1] == ["/dev/null"] and len(rest) > 1


def arguments(words: list[str]) -> list[str]:
    """The words after the program that are no options."""
    return [word for word in words[1:] if not word.startswith("-")]


def assigned(command: Command) -> list[str]:
    """The values of the command's variable assignments (`f=path`, `export f=path`, `env GIT_WORK_TREE=dir git ...`):
    any of them may later say where a program writes (`COVERAGE_FILE=path pytest`). Only what `echo` and `printf`
    print is no assignment; a value set for one program that the hook cannot read is that program's own."""
    rest = program(command.words)
    if rest[:1] and rest[0] in PRINTERS:
        return []
    lead = [word for word in command.words[: len(command.words) - len(rest)] if not UNKNOWN.search(word)]
    words = command.words if rest[:1] in ([], ["git"]) else lead + rest
    name = command.words[1] if command.words[:1] == ["for"] and command.words[2:3] == ["in"] else ""
    looped = command.words[3:] if name != name.lower() else []
    found = (ASSIGNMENT.match(word) for word in words)
    return looped + [match.group(1) for match in found if match]


def set_values(words: list[str], fed: str) -> list[str]:
    """What `printf -v`, `read`, `mapfile` and `readarray` put into a variable, read as an assignment's value; `$?`
    (a word the hook cannot read) when it comes from a pipe, a file or a format."""
    printf = words[:1] == ["printf"] and any(word.startswith("-v") for word in words[1:])
    if not printf and not (words and words[0] in SETTERS):
        return []
    args = arguments(words)
    formatted = printf and any("%" in word or "\\" in word for word in args)
    return [*args, *fed.split()] + (["$?"] if formatted or (not printf and not fed) else [])


def option_values(words: list[str], names: frozenset[str]) -> list[str]:
    """The values given to the named options, as `-o value` or `--name=value`."""
    found = [value for option, value in pairwise(words) if option in names]
    return found + [word.split("=", 1)[1] for word in words if word.split("=", 1)[0] in names and "=" in word]


def git_command(words: list[str]) -> list[str]:
    """A git command's words from its subcommand on, git's own options (`-C dir`, `--work-tree=dir`) taken off."""
    rest = words[1:]
    while rest and rest[0].startswith("-"):
        rest = rest[2:] if rest[0] in GIT_VALUED else rest[1:]
    return rest


def written_words(words: list[str]) -> list[str]:
    """The words a program writes: the values of its output options and what the program itself changes."""
    head = words[0] if words else ""
    return option_values(words, OUTPUTS.get(head, frozenset())) + changed_words(head, words)


def changed_words(head: str, words: list[str]) -> list[str]:
    """The words a program writes, from what the program is."""
    args = arguments(words)
    options = [word for word in words[1:] if word.startswith("-")]
    formats = head == "ruff" and args[:1] == ["format"] and not {"--check", "--diff"} & set(options)
    rewrites = bool(REWRITES & set(options)) or formats
    in_place = any(IN_PLACE.match(word) for word in words[1:]) and head in {"sed", "gsed", "perl", "awk", "gawk"}
    if head in WRITERS or in_place or rewrites or (head == "find" and "-delete" in options):
        return args
    if head in DESTINATIONS:
        return args[-1:]
    if head == "dd":
        return [word.removeprefix("of=") for word in words if word.startswith("of=")]
    git = git_command(words) if head == "git" else []
    return arguments(["git", *git])[1:] if git[:1] and git[0] in GIT_WRITES else []


def targets(command: Command, found: list[Named], root: Path) -> list[Named]:
    """Every file the command writes, as far as the hook can tell."""
    words = program(command.words)
    if words and INTERPRETERS.match(words[0]) and (INLINE & set(words) or command.fed):
        return found
    callback = words[:1] in (["mapfile"], ["readarray"])  # `-C code`, also clustered (`-tC`): taken as shell always
    if words and (words[0] in SHELL_RUNNERS or callback):  # their words run as shell code
        return found
    folders = git_folders(words, command.cwd) if words[:1] == ["git"] else [command.cwd]
    raws = [*command.redirects, *assigned(command), *set_values(words, command.fed)]
    return [item for raw in raws for item in resolve(raw, command.cwd, root)] + [
        item for raw in written_words(words) for folder in folders for item in resolve(raw, folder, root)
    ]


def git_folders(words: list[str], cwd: Path) -> list[Path]:
    """Every folder a git command's paths may be read from: where it runs, where each `-C` moves it, and the
    `--work-tree` read from there. Git picks one by rules the hook does not model, so a path is checked from each."""
    rest, folder, tree = words[1:], cwd, "."
    while rest and rest[0].startswith("-"):
        option, _, value = rest[0].partition("=")
        given = value or (rest[1] if rest[0] in GIT_VALUED and len(rest) > 1 else "")
        folder = folder / given if option == "-C" else folder
        tree = given if option == "--work-tree" else tree
        rest = rest[2:] if rest[0] in GIT_VALUED else rest[1:]
    found = [cwd, folder, folder / tree]
    return [path for index, path in enumerate(found) if path not in found[:index]]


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
