"""Commit messages: Conventional Commits with the task as scope, and `!` on a change a self-hoster must act on.

The shape (`.claude/rules/workflow.md`, `.claude/rules/versioning.md`):

    <type>(<scope>)!: <subject>

    <body>

    BREAKING CHANGE: <what someone who hosts Vikha must do>

`type` is one of TYPES; `scope` is optional, a task id (`VK-16`) or one lowercase word; `!` and the footer mark a
breaking change. The subject starts in lower case and ends without a full stop; the first line is at most 100
characters. Merges, reverts and fixups git writes itself pass as they are.

A change is breaking when the diff adds a name to an `.env.example`, adds a migration line that drops, renames or
changes the type of something, or removes an HTTP route or an MCP tool (a route string or a `registerTool` name that
the diff removes and does not add back). Such a change needs the `!` or the footer.

    python scripts/checks/commit_message.py hook            Claude Code's PreToolUse hook on `git commit`: the
                                                            message from the command, the diff of the working tree
    python scripts/checks/commit_message.py msg <file>      git's commit-msg hook (.githooks/commit-msg): the
                                                            message file, the staged diff
    python scripts/checks/commit_message.py range <a> <b>   every commit in a..b with its own diff (GitHub Actions)
    python scripts/checks/commit_message.py title <text>    a pull request's title (GitHub Actions)

Standard library only: git's hook and GitHub Actions run it on the system's python3.
"""

from __future__ import annotations

import re
import shlex
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

from commit_gate import ROOT, actions_in, bash_call, deny, git, worktree_tree

TYPES: tuple[str, ...] = ("feat", "fix", "perf", "refactor", "docs", "test", "build", "ci", "chore", "style", "revert")
HEADER = re.compile(r"^(?P<type>[a-z]+)(?:\((?P<scope>[^()]*)\))?(?P<bang>!)?:(?P<subject>(?: .*)?)$")
SCOPE = re.compile(r"^(?:VK-\d+|[a-z][a-z0-9-]*)$")
GIT_WROTE = ("Merge ", 'Revert "', "fixup! ", "squash! ", "amend! ")
FOOTER = re.compile(r"^BREAKING[ -]CHANGE: \S", re.MULTILINE)
MAX_HEADER = 100
SCISSORS = "# ------------------------ >8 ------------------------"
EXAMPLE = "feat(VK-16): the server answers its version"
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

ENV_NAME = re.compile(r"^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=")
DESTRUCTIVE = re.compile(r"\bDROP\b|\bRENAME\b|\bALTER\b.*\bTYPE\b", re.IGNORECASE)
ROUTE = re.compile(r"""["'](/(?:api|mcp|health|v\d+)(?:/[^"'\s]*)?)["']""")
TOOL = re.compile(r"""(?:registerTool|\.tool)\(\s*["']([\w.-]+)["']""")
SHORT_M = re.compile(r"-[a-zA-Z]*m")  # -m, or short flags ending in it: -am
SOURCE = (".py", ".ts", ".tsx", ".mts", ".js", ".mjs")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)(\w+)\1[^\n]*\n(.*?)\n[ \t]*\2(?!\w)", re.DOTALL)


def lines_of(message: str) -> list[str]:
    """The message as git keeps it: no comment lines, nothing under the scissors, no trailing blank lines."""
    kept: list[str] = []
    for line in message.splitlines():
        if line == SCISSORS:
            break
        if not line.startswith("#"):
            kept.append(line.rstrip())
    while kept and not kept[-1]:
        kept.pop()
    while kept and not kept[0]:
        kept.pop(0)
    return kept


def problems(message: str) -> list[str]:
    """What is wrong with the message's shape; empty when it is a Conventional Commit we accept."""
    lines = lines_of(message)
    if not lines:
        return ["the message is empty"]
    header = lines[0]
    if header.startswith(GIT_WROTE):
        return []
    match = HEADER.match(header)
    if match is None:
        return [f"the first line `{header}` is not `<type>(<scope>): <subject>`"]
    found = header_problems(match)
    if len(header) > MAX_HEADER:
        found.append(f"the first line is {len(header)} characters; keep it to {MAX_HEADER}")
    if len(lines) > 1 and lines[1]:
        found.append("the first line must be followed by an empty line")
    return found


def header_problems(match: re.Match[str]) -> list[str]:
    """What is wrong with the type, the scope and the subject of a first line of the right shape."""
    found = []
    if match.group("type") not in TYPES:
        found.append(f"`{match.group('type')}` is not a type; use one of {', '.join(TYPES)}")
    scope = match.group("scope")
    if scope is not None and not SCOPE.match(scope):
        found.append(f"the scope `{scope}` is neither a task id (VK-16) nor one lowercase word")
    subject = match.group("subject")[1:]
    if not subject.strip():
        found.append("the subject is empty")
    elif subject[0].isupper():
        found.append("the subject starts with a capital letter; start it in lower case")
    if subject.endswith("."):
        found.append("the subject ends with a full stop; drop it")
    return found


def marked_breaking(message: str) -> bool:
    """Does the message say it is breaking: `!` before the colon, or a `BREAKING CHANGE:` footer."""
    lines = lines_of(message)
    match = HEADER.match(lines[0]) if lines else None
    return bool(match and match.group("bang")) or bool(FOOTER.search("\n".join(lines)))


@dataclass
class FileChange:
    """The lines one file gains and loses in a diff."""

    added: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)


def files_of(diff: str) -> dict[str, FileChange]:
    """A unified diff (`git diff`), file by file: each file's path in the new tree (the old one when deleted)."""
    files: dict[str, FileChange] = {}
    current: FileChange | None = None
    in_hunk = False
    old_path = ""
    for line in diff.splitlines():
        if line.startswith("diff --git "):
            current, in_hunk = None, False
        elif not in_hunk and line.startswith("--- "):
            old_path = line[4:].removeprefix("a/")
        elif not in_hunk and line.startswith("+++ "):
            new_path = line[4:].removeprefix("b/")
            current = files.setdefault(old_path if new_path == "/dev/null" else new_path, FileChange())
        elif line.startswith("@@"):
            in_hunk = True
        elif current is not None and in_hunk and line.startswith("+"):
            current.added.append(line[1:])
        elif current is not None and in_hunk and line.startswith("-"):
            current.removed.append(line[1:])
    return files


def is_source(path: str) -> bool:
    """Code that serves routes or tools: not a test."""
    parts = path.split("/")
    return path.endswith(SOURCE) and "tests" not in parts and "test" not in parts and ".test." not in path


def breaking_reasons(diff: str) -> list[str]:
    """Why the diff is a change a self-hoster must act on; empty when it is not."""
    reasons: list[str] = []
    gone: set[str] = set()
    back: set[str] = set()
    for path, change in files_of(diff).items():
        if path.endswith(".env.example"):
            added = {m.group(1) for line in change.added if (m := ENV_NAME.match(line))}
            removed = {m.group(1) for line in change.removed if (m := ENV_NAME.match(line))}
            reasons += [f"{path} adds the setting {name}" for name in sorted(added - removed)]
        if "/migrations/" in f"/{path}" and path.endswith(".sql"):
            statements = [line.split("--")[0] for line in change.added]
            reasons += [f"{path}: `{s.strip()}`" for s in statements if DESTRUCTIVE.search(s)]
        if is_source(path):
            for pattern in (ROUTE, TOOL):
                gone |= {m for line in change.removed for m in pattern.findall(line)}
                back |= {m for line in change.added for m in pattern.findall(line)}
    reasons += [f"the route or MCP tool `{name}` is removed" for name in sorted(gone - back)]
    return reasons


def verdict(message: str, diff: str) -> str | None:
    """Everything wrong with the message for this diff, with exactly what to write instead; None when it passes."""
    found = problems(message)
    reasons = breaking_reasons(diff)
    if reasons and not marked_breaking(message):
        found.append(
            "this change is breaking (" + "; ".join(reasons) + "): write `<type>(<scope>)!: <subject>` and add a "
            "footer line `BREAKING CHANGE: <what someone who hosts Vikha must do>`"
        )
    if not found:
        return None
    return (
        "commit message: "
        + "; ".join(found)
        + f". Write `<type>(<scope>): <subject>`, for example `{EXAMPLE}` (types: {', '.join(TYPES)}; the scope is "
        "the task id). See .claude/rules/versioning.md."
    )


def message_in(command: str) -> str | None:
    """The message a `git commit` command gives (a here-document, or its -m / --message values); None when it
    gives none (an editor, -F): git's commit-msg hook checks those."""
    start = command.find("commit")
    if heredoc := HEREDOC.search(command, start):
        return heredoc.group(3)
    try:
        words = shlex.split(command[start:])
    except ValueError:
        return None
    parts: list[str] = []
    for i, word in enumerate(words):
        if word in {"&&", "||", ";", "|"}:
            break
        if (word == "--message" or SHORT_M.fullmatch(word)) and i + 1 < len(words):
            parts.append(words[i + 1])
        elif word.startswith("--message="):
            parts.append(word.removeprefix("--message="))
        elif word.startswith("-m") and len(word) > 2 and not word.startswith("--"):
            parts.append(word[2:])
    return "\n\n".join(parts) if parts else None


def worktree_diff(repo: Path) -> str:
    """What a commit of everything would change: HEAD against the working tree, new files included."""
    try:
        base = git(repo, "rev-parse", "--verify", "-q", "HEAD^{tree}")
    except subprocess.CalledProcessError:
        base = EMPTY_TREE
    return git(repo, "diff", "--no-color", "--no-ext-diff", "-U0", base, worktree_tree(repo))


def hook(payload: str, root: Path = ROOT) -> str | None:
    """The PreToolUse hook's decision for one Bash call: the reason to deny it, or None to let it run."""
    call = bash_call(payload)
    if call is None or "commit" not in actions_in(*call, root):
        return None
    message = message_in(call[0])
    return None if message is None else verdict(message, worktree_diff(root))


def commit_msg(message_file: Path, repo: Path) -> int:
    """git's commit-msg hook: the message file against the staged diff."""
    message = message_file.read_text(encoding="utf-8")
    diff = git(repo, "diff", "--cached", "--no-color", "--no-ext-diff", "-U0")
    return fail_on(verdict(message, diff))


def commit_range(base: str, head: str, repo: Path) -> int:
    """Every commit in base..head (merges left out), each message against its own diff."""
    shas = git(repo, "rev-list", "--no-merges", "--reverse", f"{base}..{head}").split()
    failed = 0
    for sha in shas:
        message = git(repo, "log", "-1", "--format=%B", sha)
        diff = git(repo, "show", "--no-color", "--no-ext-diff", "--format=", "-U0", sha)
        reason = verdict(message, diff)
        if reason is not None:
            print(f"{sha[:12]}: {reason}", file=sys.stderr)
            failed += 1
    print(f"{len(shas)} commits, {failed} with a message to fix")
    return 1 if failed else 0


def fail_on(reason: str | None) -> int:
    """Print the reason on stderr; exit 1 when there is one."""
    if reason is None:
        return 0
    print(reason, file=sys.stderr)
    return 1


def main(argv: list[str]) -> int:
    match argv:
        case ["hook"]:
            if (reason := hook(sys.stdin.read())) is not None:
                print(deny(reason))
            return 0
        case ["msg", message_file]:
            return commit_msg(Path(message_file), Path.cwd())
        case ["range", base, head]:
            return commit_range(base, head, Path.cwd())
        case ["title", text]:
            return fail_on(verdict(text, ""))
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
