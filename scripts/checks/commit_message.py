# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Commit messages: Conventional Commits with the task as scope, and `!` on a change a self-hoster must act on.

The shape (`.claude/rules/workflow/`, `.claude/rules/versioning/`), its parts each after an empty line:
`<type>(<scope>)!: <subject>`, the body, then the footers `Refs #<n>` and
`BREAKING CHANGE: <what someone who hosts Vikha must do>`.

`type` is one of TYPES; `scope` is optional, the task's issue (`#52`) or one lowercase word; `!` and the footer mark a
breaking change. A feat or perf commit, or a `fix(#52)`, names its board issue in a footer (`issue_footer.py`); a pull
request's title needs none. The subject starts in lower case and ends without a full stop; the first line is at most 100
characters. Merges, reverts and fixups git writes itself pass as they are.

A change is breaking when the diff adds a name to an `.env.example`, adds a migration line that drops, renames or
changes the type of something, or removes an HTTP route or an MCP tool (a route string or a `registerTool` name that
the diff removes and does not add back). Such a change needs the `!` or the footer; any breaking one its upgrade file.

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
import subprocess
import sys
from pathlib import Path

from breaking import UPGRADE_HINT, adds_upgrade_file, breaking_reasons
from closed_issues import range_shas
from commit_gate import ROOT, UNCHAINED_HINT, actions_in, bash_call, git, unchained, worktree_tree
from git_calls import unquoted
from issue_footer import issue_problems
from parsing import deny, group, shell_words, stdin_text

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

TYPES: tuple[str, ...] = ("feat", "fix", "perf", "refactor", "docs", "test", "build", "ci", "chore", "style", "revert")
HEADER = re.compile(r"^(?P<type>[a-z]+)(?:\((?P<scope>[^()]*)\))?(?P<bang>!)?:(?P<subject>(?: .*)?)$")
SCOPE = re.compile(r"^(?:#\d+|VK-\d+|[a-z][a-z0-9-]*)$")  # VK-<n>: a task's id while tasks lived in files
GIT_WROTE = ("Merge ", 'Revert "', "fixup! ", "squash! ", "amend! ")
FOOTER = re.compile(r"^BREAKING[ -]CHANGE: \S", re.MULTILINE)
MAX_HEADER = 100
SCISSORS = "# ------------------------ >8 ------------------------"
EXAMPLE = "feat(#52): the tasks come from the board"
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

SHORT_M = re.compile(r"-[a-zA-Z]*m")  # -m, or short flags ending in it: -am
# what ends a simple command: `;`, a newline, a pipe, `&&`, a lone `&`; never the `&` of `2>&1`, `>&2` or `&>`
ENDS = re.compile(r"[;\n|]|&&|(?<![<>&])&(?![>&])")
SUBSTITUTES = re.compile(r"\$[({]|`")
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
    kind = group(match, "type")
    if kind not in TYPES:
        found.append(f"`{kind}` is not a type; use one of {', '.join(TYPES)}")
    scope = group(match, "scope")
    if scope and not SCOPE.match(scope):
        found.append(f"the scope `{scope}` is neither a task's issue (#52) nor one lowercase word")
    subject = group(match, "subject")[1:]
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


def verdict(message: str, diff: str | None, *, needs_issue: bool = True) -> str | None:
    """Everything wrong with the message for this diff (None: no diff to judge), with what to write; None if none."""
    found = problems(message) + (issue_problems(lines_of(message)) if needs_issue else [])
    reasons, marked = breaking_reasons(diff or ""), marked_breaking(message)
    if diff is not None and (reasons or marked) and not adds_upgrade_file(diff):
        found.append(UPGRADE_HINT)
    if reasons and not marked:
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
        "the task's issue). See .claude/rules/versioning/."
    )


def message_in(command: str) -> str | None:
    """The message a `git commit` command gives (a here-document, or its -m / --message values); None when it
    gives none (an editor, -F): git's commit-msg hook checks those."""
    verb = re.search(r"(?<![\w-])commit(?![\w-])", command)  # the word, not a folder or file named after it
    start = verb.start() if verb else -1
    heredoc = HEREDOC.search(command, start)
    if heredoc and command_end(command[start : heredoc.start()]) is None:  # else it feeds another program
        return heredoc.group(3)
    end = command_end(command[start:])  # `git commit -m 'x'; y` gives no `x;`
    words = shell_words(command[start : start + end.start()] if end else command[start:])
    if not isinstance(words, list):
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


def command_end(text: str) -> re.Match[str] | None:
    """The first separator outside quotes that ends the commit's own command (`git commit -m x && cat <<EOF`: the
    heredoc feeds `cat`; VK-63 point 20); None when there is none, a quote is left open (`-m "$(cat <<EOF`), or a
    `$(`, `${` or backquote stands before it (`git commit $(:;) -m x`: the `;` may be inside it)."""
    plain = unquoted(text)
    end = ENDS.search(plain) if plain is not None else None
    return None if end is None or SUBSTITUTES.search(text, 0, end.start()) else end


def worktree_diff(repo: Path) -> str:
    """What a commit of everything would change: HEAD against the working tree, new files included."""
    head = subprocess.run(
        ["git", "rev-parse", "--verify", "-q", "HEAD^{tree}"],  # noqa: S607 - git from PATH, fixed arguments
        cwd=repo,
        capture_output=True,
        check=False,
        text=True,
    )
    base = head.stdout.strip() if head.returncode == 0 else EMPTY_TREE
    shape = ["--no-color", "--no-ext-diff", "-U0"]
    return git(repo, "diff", "--ignore-submodules=all", *shape, base, worktree_tree(repo))


def hook(payload: str, root: Path = ROOT) -> str | None:
    """The PreToolUse hook's decision for one Bash call: the reason to deny it, or None to let it run."""
    call = bash_call(payload)
    if call is None or "commit" not in actions_in(*call, root):
        return None
    message = message_in(call[0])
    reason = None if message is None else verdict(message, worktree_diff(root))
    return reason + UNCHAINED_HINT if reason and unchained(call[0]) else reason


def commit_msg(message_file: Path, repo: Path) -> int:
    """git's commit-msg hook: the message file against the staged diff."""
    message = message_file.read_text(encoding="utf-8")
    diff = git(repo, "diff", "--cached", "--no-color", "--no-ext-diff", "-U0")
    return fail_on(verdict(message, diff))


def commit_range(base: str, head: str, repo: Path) -> int:
    """Judge each commit of the range `range_shas` gives; exit 1 when any message needs fixing."""
    shas = range_shas(base, head, repo)
    failed = 0
    for sha in shas:
        message = git(repo, "log", "-1", "--format=%B", sha)
        # A commit with no parent starts the history again (Docs/Going-public.md): only its message is judged.
        root = not git(repo, "rev-list", "--parents", "-n", "1", sha).split()[1:]
        diff = None if root else git(repo, "show", "--no-color", "--no-ext-diff", "--format=", "-U0", sha)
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
            if (reason := hook(stdin_text())) is not None:
                print(deny(reason))
            return 0
        case ["msg", message_file]:
            return commit_msg(Path(message_file), Path.cwd())
        case ["range", base, head]:
            return commit_range(base, head, Path.cwd())
        case ["title", text]:
            return fail_on(verdict(text, None, needs_issue=False))
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
