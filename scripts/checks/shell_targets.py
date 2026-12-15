"""What a simple shell command names and what it writes, for `shell_guard.py`.

`named` finds every path-like piece of a command's words, redirects and here-document, resolved where it runs
(`guarded.relative`; a glob matched as text against the repository's files, `shell_globs.py`, never walked on disk).
`targets` says which of them it writes, from what the program is: a redirect, a writer, a copy's destination, an
in-place edit, a formatter that rewrites, a git command that rewrites the work tree (its paths read from every folder
`-C` and `--work-tree` may point to), an output option's value (`cp -t`, `curl -o`, `wget -O`, `tar -C`, `unzip -d`,
`patch -d`), or any path in an interpreter's inline code or in the words of a command that runs them as shell
(`eval`, `source`, `trap`, `mapfile -C`). A variable's value is a place written too (`assigned`): `X=v`, `X+=v`,
`A[i]=v`, `for X in v` when `X` has a capital letter, not what `echo` and `printf` print; and what `printf -v`,
`read`, `mapfile` and `readarray` store, unknown from a pipe, a file or a format. Reads only: `shell_reads.py`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from guarded import PROTECTED, covers, expanded, is_folder, matches, relative
from parsing import firsts
from shell_commands import Command, option_values
from shell_copies import copied_to
from shell_globs import GLOB, guessed, matched, unread_folder

PATHISH = re.compile(r"[^\s'\"`(){},;=<>|&:]+")
UNKNOWN = re.compile(r"[$`\0]|^(?=[^\s]*/)[^\s]*%[-#0-9.]*[a-zA-Z]")  # an expansion, a NUL, or what `printf` fills
DOTS = re.compile(r"\.+")  # dots only: in code fed to a non-shell interpreter a path only when quoted ('.')
PROSE = re.compile(r"^(?:python[\d.]*|pypy3?|node|deno|bun)$")  # where `.` alone is punctuation unless it runs a shell
LAUNCHES = re.compile(r"system|subprocess|popen|exec|spawn|shell|Command", re.IGNORECASE)
QUOTED_DOTS = re.compile(r"""['"](\.+)['"]""")
WRAPPERS = frozenset({"sudo", "env", "command", "exec", "nohup", "time", "nice", "builtin", "npx", "bunx"})
RUNNERS = {"uv": "run", "pnpm": "exec", "poetry": "run", "pipx": "run", "npm": "exec", "yarn": "exec"}
ASSIGNMENT = re.compile(r"^(\w+)(?:\[[^]]*\])?\+?=(.*)$", re.DOTALL)  # X=v, X+=v, A[0]=v
TOKENS = frozenset({"GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"})  # GitHub's tokens
NO_PLACE = TOKENS | {"TEST_DATABASE_URL", "DATABASE_URL", "CI", "NODE_ENV", "LANG", "LC_ALL", "TZ"}  # never a path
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
    "patch": frozenset({"-d", "--directory"}),  # the folder it patches files in
    **dict.fromkeys(("cp", "mv", "ln", "install", "gcp"), TARGET_DIRECTORY),
}
GIT_VALUED = frozenset({"-C", "-c", "--git-dir", "--work-tree", "--namespace"})
INLINE = frozenset({"-c", "-e", "-E", "--eval", "-", "-p", "--print", "-r"})
IN_PLACE = re.compile(r"^(?:-[a-zA-Z]*i|--in-place|-i\S*|inplace)")
REWRITES = frozenset({"--write", "-w", "--fix", "--fix-only", "--apply", "--apply-unsafe"})
GIT_WRITES = frozenset({"checkout", "restore", "rm", "mv", "apply", "reset", "clean", "stash", "switch", "am"})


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
    raw = unread_folder(raw, cwd)  # a relative word after a `cd` to a value the hook cannot read
    tilde = expanded(raw, cwd) is None  # `~-`, `~nobody`: may be any folder, the repository's too
    spelled = matched(raw, cwd, root) if GLOB.search(raw) and not UNKNOWN.search(raw) and not tilde else []
    if UNKNOWN.search(raw) or tilde or spelled is None:  # a glob git cannot list files for may name any of them
        guess = spelled is None or tilde or "\0" in raw or guessed(raw, cwd, root)  # a NUL is no path: fails closed
        return [Named(raw, None, protected=guess, unknown=True)]
    found: list[Named] = []
    for piece in spelled or [raw]:
        inside = relative(piece, root, cwd)  # a folder the file system cannot read may hold protected files
        folder = inside is not None and is_folder(root / inside) is not False and covers(inside, PROTECTED)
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
    any of them may later say where a program writes (`COVERAGE_FILE=path pytest`); `for X in v` when `X` has a
    capital letter (an environment name; a `$x` written to is a write the hook cannot read anyway). Only what `echo`
    and `printf` print is no assignment. A value the hook cannot read counts too, unless the variable never names a
    place (`NO_PLACE`) or is a shell variable set with no program after it (`f=$(...)`: written through only by a
    later word, itself a write the hook cannot read)."""
    rest = program(command.words)
    if rest[:1] and rest[0] in PRINTERS:
        return []
    name = command.words[1] if command.words[:1] == ["for"] and command.words[2:3] == ["in"] else ""
    looped = command.words[3:] if name != name.lower() else []
    found = [match for match in (ASSIGNMENT.match(word) for word in command.words) if match]
    return looped + [match.group(2) for match in found if counted(match.group(1), match.group(2), alone=not rest)]


def counted(name: str, value: str, *, alone: bool) -> bool:
    """Does an assignment's value count as a place written? A plain value always; one the hook cannot read unless
    the variable never names a place, or is a shell variable (no capital letter) set with no program after it."""
    if not UNKNOWN.search(value):
        return True
    return name not in NO_PLACE and not (alone and name == name.lower())


def set_values(words: list[str], fed: str) -> list[str]:
    """What `printf -v`, `read`, `mapfile` and `readarray` put into a variable, read as an assignment's value; `$?`
    (a word the hook cannot read) when it comes from a pipe, a file or a format."""
    printf = words[:1] == ["printf"] and any(word.startswith("-v") for word in words[1:])
    if not printf and not (words and words[0] in SETTERS):
        return []
    args = arguments(words)
    formatted = printf and any("%" in word or "\\" in word for word in args)
    return [*args, *fed.split()] + (["$?"] if formatted or (not printf and not fed) else [])


def git_command(words: list[str]) -> list[str]:
    """A git command's words from its subcommand on, git's own options (`-C dir`, `--work-tree=dir`) taken off."""
    rest = words[1:]
    while rest and rest[0].startswith("-"):
        rest = rest[2:] if rest[0] in GIT_VALUED else rest[1:]
    return rest


def written_words(words: list[str]) -> list[str]:
    """The words a program writes: the values of its output options and what the program itself changes."""
    head = words[0] if words else ""
    outputs = option_values(words, OUTPUTS.get(head, frozenset()))
    return outputs + changed_words(head, words) + reader_writes(head, words)


def reader_writes(head: str, words: list[str]) -> list[str]:
    """The words a reader writes (`sort -o`, `tree -o`, `less -o`/`-O`/`--log-file` and any long option of less,
    `uniq`'s second file, `file -C`). An output option in any
    spelling (`-uo f`, `-of`, `--out=f`) counts every word after the program, so a value glued or clustered is not
    missed (fails closed); every word of `uniq` after its first file may be its output."""
    options = [word for word in words[1:] if word.startswith("-")]
    short = any(not word.startswith("--") and "o" in word for word in options)
    names = [word.split("=")[0] for word in options]  # sort's --o*, and --compress-program (any prefix) runs a program
    long = any(name.startswith("--o") or (len(name) > 3 and "--compress-program".startswith(name)) for name in names)
    compiles = head == "file" and any(not word.startswith("--") and "C" in word for word in options)
    preprocess = head == "rg" and any(word.startswith("--pre") for word in options)  # runs a program on each file
    logs = head == "less" and any(word.startswith("--") or "o" in word.lower() for word in options)
    if (head == "sort" and (short or long)) or (head == "tree" and short) or logs or compiles or preprocess:
        # a glued value may start after any letter (`-uo.claude/x`) or after `=`: every tail of every word counts
        return [word[i:] for word in words[1:] for i in range(len(word))] + [w.split("=", 1)[-1] for w in words[1:]]
    return arguments(words)[1:] if head == "uniq" else []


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
        return copied_to(head, args, options)
    if head == "dd":
        return [word.removeprefix("of=") for word in words if word.startswith("of=")]
    git = git_command(words) if head == "git" else []
    return arguments(["git", *git])[1:] if git[:1] and git[0] in GIT_WRITES else []


def targets(command: Command, found: list[Named], root: Path) -> list[Named]:
    """Every file the command writes, as far as the hook can tell. A variable holding the repository's top counts
    too, `CLAUDE_PROJECT_DIR` included: `declare -n` earlier on the line can make it another name (`HOME`)."""
    words = program(command.words)
    if words and INTERPRETERS.match(words[0]) and (INLINE & set(words) or command.fed):
        return found
    callback = words[:1] in (["mapfile"], ["readarray"])  # `-C code`, also clustered (`-tC`): taken as shell always
    if words and (words[0] in SHELL_RUNNERS or callback):  # their words run as shell code
        return found
    folders = git_folders(words, command.cwd) if words[:1] == ["git"] else [command.cwd]
    raws = [*command.redirects, *set_values(words, command.fed)]
    values = [item for raw in assigned(command) for item in resolve(raw, command.cwd, root)]
    values += [item for raw in raws for item in resolve(raw, command.cwd, root)]
    return values + [item for raw in written_words(words) for folder in folders for item in resolve(raw, folder, root)]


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
