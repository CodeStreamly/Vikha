"""The commit gate: an agent commits or pushes only the tree the last full green quality run checked.

`scripts/quality.sh`, run with no stage filter and every stage green, records the fingerprint of the working tree
in `.quality-reports/green` (`record`). The fingerprint is the git tree object the working tree would be if every
change, staged or not, and every untracked file git does not ignore were committed: it is built in a throwaway
index (`git add -A` over a copy of the real one), so it does not depend on what is staged, nor on HEAD. After a
commit of everything, the commit's tree is that same object; that is what lets one green run cover both the
commit and the push.

`.claude/settings.json` runs `hook` before every Bash call of an agent (PreToolUse). For a command that runs
`git commit`, the working tree must still be the green one; for `git push`, HEAD's tree must be (or, after a
`git commit` earlier in the same command, the commit's check stands for it: HEAD has not moved yet). Anything else
passes at once, so the hook costs one JSON parse on an ordinary command. A partial commit (some changes left out)
is not caught: the command's own `git add` has not run yet when the hook looks.

    python scripts/checks/commit_gate.py record    after a green full run (scripts/quality.sh does it)
    python scripts/checks/commit_gate.py check     is the working tree the green one? (exit 0 / 1)
    python scripts/checks/commit_gate.py hook      the PreToolUse hook: the tool call as JSON on stdin

Standard library only, Python 3.10 and up: the hook may run on the system's python3 when .venv is missing.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from guarded import folder_of
from parsing import deny, group, parse_json, shell_words, stdin_text

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

ROOT = Path(__file__).resolve().parents[2]
GREEN = Path(".quality-reports") / "green"
# `git`, its global options (`-C <dir>`, `-c <k=v>`, `--no-pager`, ...), then the subcommand.
WORD = r"""(?:'[^']*'|"[^"]*"|\$\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|`[^`]*`|[^\s;&|()'"`]+)+"""  # `$(a $(b))/x`
GIT_CALL = re.compile(rf"(?:^|[\s;&|(`'\"])git((?:\s+(?:-[Cc]\s+{WORD}|--?[\w-]+(?:=\S+)?))*)\s+(commit|push)(?![\w-])")
# `git`, a `$(` before any `commit`/`push` word, then one: WORD may not read it (nested deeper than three), so it
# counts as a call in this repository, which can only refuse, never let one through.
VERB = r"(?<![\w-])(commit|push)(?![\w-])"
OPAQUE = re.compile(rf"(?<![\w-])git\s(?:(?!{VERB})[^$]|\$(?!\())*+\$\(.*?{VERB}", re.DOTALL)
# Programs that only read their arguments: a quoted `git commit` they are given is text they search for, unless the
# line also hands text to something that runs it (`| sh`, `| xargs bash`, `eval`).
SEPARATORS = str.maketrans(";&|", "\n\n\n")
SEARCHERS = frozenset({"grep", "egrep", "fgrep", "rg", "jq", "cat", "wc", "head", "tail", "ls", "diff"})
QUOTED = re.compile(r"'[^']*'|\"[^\"]*\"")
HERE = "<this repository>"  # a git call whose folder the quotes hide: judged as one in the guarded repository
UNSURE = re.compile(r"[\\#$`]|<<")  # escapes, comments, substitutions, heredoc bodies: quotes that pair otherwise
RUNS_TEXT = re.compile(
    r"(?:^|[\s;&|(`])(?:sh|bash|zsh|dash|ksh|fish|eval|source|xargs|parallel|python[\d.]*|node|perl|ruby)(?![\w.-])"
)
CD = re.compile(rf"(?:^|[;&|(]\s*)cd\s+({WORD})")
UNCHAINED = re.compile(r"[;|()\n]|(?<!&)&(?!&)")  # what lets a call run though the cd before it failed


def git(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    """Run git in `repo` and return its output without the trailing newline; raise when it fails."""
    call = ["git", *args]  # git from PATH with fixed arguments
    return subprocess.run(call, cwd=repo, capture_output=True, check=True, text=True, env=env).stdout.strip()  # noqa: S603


def worktree_tree(repo: Path) -> str:
    """The tree object of the working tree as it is: tracked changes, staged or not, and untracked files."""
    real_index = Path(git(repo, "rev-parse", "--path-format=absolute", "--git-path", "index"))
    with tempfile.TemporaryDirectory() as scratch:
        index = Path(scratch) / "index"
        if real_index.exists():
            # Keeps git's stat cache, so only changed files are hashed again. copy2 keeps the index's own mtime too:
            # git trusts an entry's stat only when the file is older than the index ("racy git"), and a fresh
            # mtime would make it trust a file changed within the same second at the same size.
            shutil.copy2(real_index, index)
        env = {**os.environ, "GIT_INDEX_FILE": str(index)}
        # The green file itself is no part of what was checked (git ignores the folder; this holds even if not).
        git(repo, "add", "--all", env=env)
        git(repo, "rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", str(GREEN.parent), env=env)
        return git(repo, "write-tree", env=env)


def head_tree(repo: Path) -> str:
    """The tree object HEAD points at: what a push sends."""
    return git(repo, "rev-parse", "HEAD^{tree}")


def green_tree(repo: Path) -> str | None:
    """The tree the last full green run checked, if one did."""
    path = repo / GREEN
    tree = path.read_text().strip() if path.exists() else ""
    return tree or None  # scripts/quality.sh empties the file when a full run starts


def record(repo: Path, expected: str | None = None) -> int:
    """Write the working tree's fingerprint as green. With `expected` (the tree when the run began), only if the
    tree did not change while the run went on: a change made meanwhile was not checked."""
    tree = worktree_tree(repo)
    if expected is not None and tree != expected:
        print("commit gate: the files changed during the run; nothing recorded, run it again", file=sys.stderr)
        return 1
    path = repo / GREEN
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(tree + "\n")
    return 0


def verdict(repo: Path, action: str) -> str | None:
    """Why `action` (commit or push) must wait, or None when the tree it takes is the green one."""
    green = green_tree(repo)
    if green is None:
        return "no full green run of `bash scripts/quality.sh` is recorded; run it (every stage, no filter) first"
    if action == "push":
        pushed = head_tree(repo) == green
        return None if pushed else "the pushed commit is not the tree the last full green run checked; run it first"
    if worktree_tree(repo) != green:
        return (
            "the files changed since the last full green run of `bash scripts/quality.sh` (or it never covered "
            "them); run it again, every stage, then commit"
        )
    return None


def actions(command: str) -> list[tuple[str, str | None]]:
    """Each `git commit` / `git push` in a command, with its folder (`git -C <dir>`, else the last `cd <dir>`)."""
    blanked = searched_text_blanked(command)
    kept = [i for i, char in enumerate(blanked) if char not in "'\""]  # read once more without quotes: `'git' commit`
    plain = "".join(blanked[i] for i in kept)
    found, read = calls(blanked, command, list(range(len(blanked)))), calls(plain, plain, kept)
    last = max((verb.end() for verb in re.finditer(VERB, blanked)), default=0)  # past it nothing can match: linear
    both = {m.start(2): (group(m, 2), HERE) for m in OPAQUE.finditer(blanked, 0, last)} | found | read
    # Where the two readings differ, or only OPAQUE saw the call, it counts as one in here.
    return [found[at] if at in found and found[at] == read.get(at) else (both[at][0], HERE) for at in sorted(both)]


def calls(text: str, source: str, offsets: list[int]) -> dict[int, tuple[str, str | None]]:
    """Each `git commit` / `git push` in `text` by where its verb stands, with the folder named for it."""
    found: dict[int, tuple[str, str | None]] = {}
    for match in GIT_CALL.finditer(text):
        c = re.search(rf"-C\s+({WORD})", match.group(1))
        where = unquote(c.group(1)) if c else cd_target(source[: match.start()])
        found[offsets[match.start(2)]] = (match.group(2), where)
    return found


def cd_target(before: str) -> str | None:
    """The folder the last `cd` before a call moves it to; HERE when the call may run without that cd (after `;`,
    `||`, `|`, a lone `&` or a subshell: a failed or contained cd leaves it where the command started)."""
    cds = list(CD.finditer(before))
    if not cds:
        return None
    return HERE if UNCHAINED.search(before[cds[-1].end() :]) else unquote(group(cds[-1], 1))


def searched_text_blanked(command: str) -> str:
    """The command with every literal quoted argument of a searcher (`grep 'git commit' f`) blanked to spaces where
    it stands. Untouched when anything runs text, or when the shell may read the quotes otherwise than this pairing
    does (UNSURE): then a quoted `git commit` counts, which can only refuse, never let one through."""
    quotes = list(QUOTED.finditer(command))
    if RUNS_TEXT.search(command) or UNSURE.search(command) or any(re.search(r"[;&|\n]", q.group(0)) for q in quotes):
        return command  # a separator inside quotes would mislead the head read from the raw text
    blanked = command
    for quoted in quotes:
        start, end = quoted.span()
        head = command[:start].translate(SEPARATORS).rsplit("\n", 1)[-1].split()
        if head[:1] and head[0] in SEARCHERS:
            blanked = blanked[:start] + " " * (end - start) + blanked[end:]
    return blanked


def unquote(word: str) -> str:
    """A shell word as the shell would pass it (quotes removed); the word itself when it does not parse."""
    parts = shell_words(word)
    return parts[0] if isinstance(parts, list) and parts else word


def repo_of(folder: Path) -> Path | None:
    """The top folder of the git repository `folder` is in, if any."""
    if not folder.is_dir():
        return None
    call = ["git", "rev-parse", "--show-toplevel"]  # git from PATH with fixed arguments
    done = subprocess.run(call, cwd=folder, capture_output=True, check=False, text=True)  # noqa: S603
    return Path(done.stdout.strip()).resolve() if done.returncode == 0 else None


def bash_call(payload: str) -> tuple[str, Path] | None:
    """A Bash tool call's command and the folder it runs in; None when the payload is not one."""
    call = parse_json(payload)
    if not isinstance(call, dict):
        return None
    tool_input = call.get("tool_input")
    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    if not isinstance(command, str):
        return None
    cwd_value = call.get("cwd")
    return command, Path(cwd_value) if isinstance(cwd_value, str) else Path.cwd()


def actions_in(command: str, cwd: Path, root: Path) -> list[str]:
    """The `git commit` / `git push` actions of the command that run in `root`'s repository, in order."""
    found: list[str] = []
    for action, where in actions(command):
        folder = folder_of(where, cwd)
        if where == HERE or folder is None or repo_of(folder) == root.resolve():
            found.append(action)
    return found


def hook(payload: str, root: Path | None = None) -> str | None:
    """The PreToolUse hook's decision for one tool call: the reason to deny it, or None to let it run."""
    root = root or ROOT
    call = bash_call(payload)
    if call is None or "git" not in call[0]:
        return None
    committed = False
    for action in actions_in(*call, root):
        # A push after a commit in the same command sends that commit, whose tree the commit's check just judged.
        if action == "push" and committed:
            continue
        if (reason := verdict(root, action)) is not None:
            return f"commit gate ({action}): {reason}."
        committed = committed or action == "commit"
    return None


def main(argv: list[str]) -> int:
    match argv:
        case ["record"]:
            return record(ROOT)
        case ["record", expected]:
            return record(ROOT, expected)
        case ["tree"]:
            print(worktree_tree(ROOT))
            return 0
        case ["check"]:
            reason = verdict(ROOT, "commit")
            print(reason or "the working tree is the green one")
            return 0 if reason is None else 1
        case ["hook"]:
            if (reason := hook(stdin_text())) is not None:
                print(deny(reason))
            return 0
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
