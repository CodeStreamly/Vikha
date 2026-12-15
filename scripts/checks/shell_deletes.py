"""What a shell command deletes or moves away that git cannot bring back, for the shell guard (`shell_guard.py`).

A delete (`rm`, `rmdir`, `unlink`, `shred`, `trash`, `find -delete`, `git clean`) or a move (`mv`) is put to the
owner (`ask`) when it takes a file outside the repository, a file inside it that git does not track (ignored ones
too: an untracked file has no history), or a file a move would overwrite. He sees the targets and decides. Refused
(`deny`), even with his yes: a git repository's own folder (`.git`), the repository itself or a folder that holds
it (`rm -rf ~`), a target that holds a file the guards protect, an owner's file or a `.env` (`git clean -fdx` or
`git clean -e '!.env'` with `.claude/settings.local.json` or a `.env` in it; from a worktree, the main copy's too;
a `.env` anywhere; a dependency's own `package.json` under `node_modules` does not count), and a
target the hook cannot read (`rm "$f"`, `xargs rm`, `find -exec rm`, a brace range, git's pathspec magic `:/x`, a
folder git cannot answer for): what it cannot see it cannot show him. A file the guards protect is refused before this
(`shell_guard.py`). A delete of a tracked file inside the repository, or a move that stays inside it, passes: git
has the file. A glob is matched as text, never walked (`shell_globs.py`).
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path

from guarded import KEPT, SECRETS, exists, expanded, main_copy, matches
from parsing import ask, deny, firsts, groups
from shell_commands import Command
from shell_globs import GLOB, Unlisted, git_names, regex
from shell_hidden import spelled
from shell_targets import UNKNOWN, git_command, program

DELETERS = frozenset({"rm", "rmdir", "unlink", "shred", "trash", "srm"})
SPREADERS = frozenset({"xargs", "parallel", "-exec", "-execdir", "-ok", "-okdir", "-x", "-X", "--exec", "--exec-batch"})
DRY_RUN = frozenset({"-n", "--dry-run"})
FIND_OPTION = re.compile(r"^-(?=.)(?:([HLPEXsxd]*)(?:([fD])(.*))?|O\d)\Z", re.DOTALL)
# `find`'s own options, clustered as getopt reads them (`-sx`, `-HLf path`, `-fpath`), GNU's `-D opts` and `-O2`
FIND_EXPRESSION = re.compile(r"^-(?:[a-z][a-z0-9_-]+|[ao])\Z")  # `-name`, `-delete`, `-o`: the expression begins
GIT_IGNORED = re.compile(r"^-[a-zA-Z]*[xX]")  # `git clean -fdx`: ignored files go too
GIT_SECONDS = 5
SHOWN = 5  # untracked names shown per target: enough to see what would go
CLEANS = frozenset({"clean", "purge"})  # `git clean`, and `git clean -x` that takes ignored files too
EXCLUDE = re.compile(r"^(?:-[^-e][^e]*e|-e|--e(?:x(?:c(?:l(?:u(?:d(?:e)?)?)?)?)?)?=?)(.*)$", re.DOTALL)
# `git clean -e x`, `-ex`, `-fde x` (in a cluster, the rest or the next word is its value), `--excl=x`: git takes any
# unique prefix of a long option
INSTALLED = re.compile(r"(?:^|/)(?:node_modules|\.venv)/")  # a dependency's own `package.json` is no file of ours


@dataclass
class Verdict:
    """What a line deletes: the targets refused outright, and those put to the owner."""

    denied: list[str] = field(default_factory=list)
    asked: list[str] = field(default_factory=list)


def operands(words: list[str]) -> list[str]:
    """The words after the program that are no options; after `--`, every word."""
    rest = words[1:]
    cut = rest.index("--") if "--" in rest else len(rest)
    return [word for word in rest[:cut] if not word.startswith("-")] + rest[cut + 1 :]


def doomed(words: list[str]) -> list[tuple[str, str]]:
    """Each word the command deletes or moves, with its role: `delete`, `move` (a source) or `onto` (a destination);
    the whole command as `unread` when its targets cannot be told."""
    head = words[0] if words else ""
    if head in DELETERS:
        return [(word, "delete") for word in operands(words)]
    if head == "mv":
        found = operands(words)
        return [(word, "move") for word in found[:-1]] + [(word, "onto") for word in found[-1:]]
    if head == "find" and "-delete" in words:
        points = starts(words)
        return [(" ".join(words), "unread")] if points is None else [(word, "delete") for word in points]
    return []


def starts(words: list[str]) -> list[str] | None:
    """`find`'s starting points: every word after its options (`-H`, `-L`, `-P`, `-E`, `-X`, `-s`, `-x`, `-d`,
    clustered or not; BSD's `-f path` or `-fpath` names one; then `--`) up to the first expression (`-name`, `(`,
    `!`, `,`); `.` when there is none. None when a word before them is an option the hook does not know: what
    follows it may be a starting point it never reads."""
    rest = words[1:]
    found: list[str] = []
    while rest[:1] and (option := groups(FIND_OPTION, rest[0])):
        _, takes, attached = option[0]
        found += ([attached] if attached else rest[1:2]) if takes == "f" else []
        rest = rest[1 + (bool(takes) and not attached) :]  # `-f path`, GNU's `-D debugopts`: the next word is its value
    rest = rest[1:] if rest[:1] == ["--"] else rest
    if rest[:1] and rest[0].startswith("-") and not FIND_EXPRESSION.match(rest[0]):
        return None
    for word in rest:
        if word[:1] in {"-", "(", "!", ","}:
            break
        found.append(word)
    return found or ["."]


def place(raw: str, cwd: Path) -> str:
    """The path a word reaches: absolute, `..` taken out, its folder's links resolved (a link itself is deleted)."""
    path = Path(os.path.normpath(cwd / (expanded(raw, cwd) or raw)))
    return str(path.parent.resolve() / path.name if path.name and not GLOB.search(str(path.parent)) else path)


def within(path: str, folder: str) -> bool:
    """Is the path the folder or inside it, case ignored as the disk does?"""
    return path.casefold() == folder.casefold() or path.casefold().startswith(folder.casefold().rstrip("/") + "/")


def never(path: str, root: str) -> str | None:
    """Why the path may never be deleted, even with a yes, or None."""
    if "/.git/" in f"{path}/":
        return f"`{path}` (a git repository's own folder)"
    if within(root, path):
        return f"`{path}` (holds the repository)"
    found = regex(path) if GLOB.search(path) else None
    reached = [str(folder) for folder in [Path(root), *Path(root).parents] if found and found.fullmatch(str(folder))]
    reached += [f"{root}/.git"] if found and found.fullmatch(f"{root}/.git") else []
    return f"`{path}` (matches `{reached[0]}`)" if reached else None


def untracked(path: str, root: str, options: tuple[str, ...] = ("--directory",)) -> list[str] | Unlisted:
    """What git does not track at the path (a glob too), the files it ignores included unless `--exclude-standard`
    is given; with `--directory` a folder it does not track at all is one name (`dir/`)."""
    relative = path[len(root) + 1 :] or "."
    spec = f":(glob){relative}" if GLOB.search(relative) else f":(literal){relative}"
    return git_names(root, ["ls-files", "--others", *options, "--", spec], GIT_SECONDS)


def judged(path: str, role: str, root: str) -> tuple[str, str] | None:
    """`deny` or `ask` with what the owner reads about one target, or None when git can bring it back."""
    why = never(path, root) if role not in CLEANS or not within(root, path) else None  # git clean keeps the repo
    if why is not None:
        return "deny", why
    found = GLOB.search(path) is not None or exists(Path(path)) is not False  # a path too long to read may be there
    if not within(path, root):
        return outside(path, role, root) if found or role != "delete" else None
    if role == "move" or (role == "onto" and not Path(path).is_file()):
        return None  # a move that stays inside the repository loses nothing
    return loose(path, root, ignored=role != "clean")


def outside(path: str, role: str, root: str) -> tuple[str, str]:
    """A target outside the repository: refused when it is a secret or, from a worktree, holds a file of the main
    copy that no agent deletes; else put to the owner."""
    main = str(main_copy(Path(root)))
    held = loose(path, main, ignored=True) if role == "delete" and main != root and within(path, main) else None
    if held is not None and held[0] == "deny":
        return held
    if role == "delete" and matches(path.lstrip("/"), SECRETS):
        return "deny", f"`{path}` (a secret)"
    return "ask", f"`{path}` (outside the repository)"


def loose(path: str, root: str, *, ignored: bool) -> tuple[str, str] | None:
    """`ask` with what git does not track at the path (what it ignores too, unless `ignored` is off), `deny` when git
    cannot say, or None when git tracks it all."""
    standard = () if ignored else ("--exclude-standard",)
    found = untracked(path, root, (*standard, "--directory"))
    files = untracked(path, root, standard)  # every file, to see what it holds
    if isinstance(found, Unlisted) or isinstance(files, Unlisted):
        why = found.why if isinstance(found, Unlisted) else files.why if isinstance(files, Unlisted) else ""
        return "deny", f"`{path}` (git cannot say what it holds: {why.strip()})"
    kept = [name for name in files if matches(name, KEPT) and not INSTALLED.search(name)]
    if kept:
        return "deny", f"`{path}` (holds what no agent deletes: {', '.join(kept)})"
    hidden = [f"and {len(found) - SHOWN} more"] if len(found) > SHOWN else []
    return ("ask", f"`{path}` (not tracked by git: {', '.join([*found[:SHOWN], *hidden])})") if found else None


def targets(command: Command) -> list[tuple[str, str]]:
    """Each target of the command with its role; a word the hook cannot read is its own role, `unread`."""
    words = program(command.words)
    if set(words) & SPREADERS and {word.rsplit("/", 1)[-1] for word in words} & (DELETERS | {"mv"}):
        return [(" ".join(words), "unread")]  # paths handed on to a deleter: the hook never sees them
    git = git_command(words) if words[:1] == ["git"] else []
    if git[:1] == ["clean"] and not DRY_RUN & set(git):
        return cleaned(words, git)
    found: list[tuple[str, str]] = []
    for raw, role in doomed(words):
        each = spelled(raw)
        unread = each is None or UNKNOWN.search(raw) is not None or expanded(raw, command.cwd) is None
        found += [(raw, "unread")] if unread else [(word, role) for word in each or []]
    return found


def cleaned(words: list[str], git: list[str]) -> list[tuple[str, str]]:
    """What `git clean` takes: its paths, as `purge` when ignored files go too (`-x`, `-X`, or `-e '!x'`, which puts
    an ignored name back among what is removed)."""
    moved = len(words) - len(git) > 1  # `git -C dir clean`: the folder it cleans is git's to pick
    rest, back = excluded(git)
    magic = any(word.startswith(":") for word in operands(rest))  # `:/x`, `:(top)x`: git's pathspec magic
    role = "purge" if back or any(GIT_IGNORED.match(word) for word in git) else "clean"  # `-fdxe x`: in an -e cluster
    return [(" ".join(words), "unread")] if moved or magic else [(word, role) for word in operands(rest) or ["."]]


def excluded(git: list[str]) -> tuple[list[str], bool]:
    """`git clean`'s words without its `-e` / `--exclude` patterns, and whether one starts with `!`."""
    rest: list[str] = []
    back, value = False, False
    for word in git:
        option = firsts(EXCLUDE, word)
        if value or option:
            pattern = word if value else option[0]
            back = back or pattern.startswith("!")
            value = not value and not pattern
        else:
            rest.append(word)
    return rest, back


def verdict(commands: list[Command], root: Path) -> Verdict:
    """What the line's commands delete or move away that git cannot bring back."""
    base = str(root.resolve())
    found = Verdict()
    for command in commands:
        for raw, role in targets(command):
            answer = ("deny", f"`{raw}` (the hook cannot read what it names)") if role == "unread" else None
            answer = answer or judged(place(raw, command.cwd), role, base)
            if answer is not None:
                (found.denied if answer[0] == "deny" else found.asked).append(answer[1])
    return found


def delete_answer(found: Verdict) -> str | None:
    """Deny a delete that may never happen; ask the person about one git cannot bring back; else None."""
    if found.denied:
        return deny(
            f"This command deletes what may never go, even with a yes: {'; '.join(found.denied)}. Write each path "
            "out (no `$var`, no `xargs rm`), and never at a `.git` folder or a folder that holds the repository."
        )
    if found.asked:
        return ask(f"Delete or move what git cannot bring back? {'; '.join(found.asked)}.")
    return None
