"""The commit gate: an agent commits or pushes only the tree the last full green quality run checked.

`scripts/quality.sh`, run with no stage filter and every stage green, records the fingerprint of the working tree
in `.quality-reports/green` (`record`). The fingerprint is the git tree object the working tree would be if every
change, staged or not, and every untracked file git does not ignore were committed: it is built in a throwaway
index (`git add -A` over a copy of the real one), so it does not depend on what is staged, nor on HEAD. After a
commit of everything, the commit's tree is that same object; that is what lets one green run cover both the
commit and the push. The same tree is added to `quality-green` in the git folder every copy shares (the main
copy's `.git`, which no shell command may write: `guarded.PROTECTED`): a worktree's green run, merged by a fast
forward, lets the main copy push that very tree. A commit is judged only against its own copy's record: the files
it takes are that copy's.

`.claude/settings.json` runs `hook` before every Bash call of an agent (PreToolUse). Each `git commit` / `git push`
is judged in the copy it runs in, the main copy or any of its worktrees (`git_calls.py` reads the folders a call
may run in; another repository is not this gate's). For `git commit`, the working tree must still be the green
one; for `git push`, HEAD's tree must be (or, after a `git commit` in the same copy earlier in the same command, the
commit's check stands for it: HEAD has not moved yet). Anything else passes at once, so the hook costs one JSON
parse on an ordinary command. A partial commit (some changes left out) is not caught: the command's own `git add`
has not run yet when the hook looks.

@knownIssue: the words `git commit` inside a heredoc's body (a script fed to `python3 - <<'EOF'`) are read as a
call and the command is refused; write such a script to a file and run the file until heredoc bodies are skipped.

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

import git_calls
from git_calls import FALLBACK, HERE, OPAQUE, VERB, Places, args_blanked, calls, messages_blanked, searched_text_blanked
from guarded import folder_of
from parsing import deny, group, parse_json, stdin_text

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

ROOT = Path(__file__).resolve().parents[2]
GREEN = Path(".quality-reports") / "green"
SHARED = "quality-green"  # in the git folder every copy shares: the trees full green runs checked, newest first
SHARED_KEPT = 50  # enough for every worktree's latest runs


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


def shared_trees(repo: Path) -> tuple[Path, list[str]]:
    """The shared record of green trees, in the git folder every copy shares, and the trees full green runs in any
    copy of the repository checked, newest first."""
    path = Path(git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir")) / SHARED
    return path, path.read_text().split() if path.exists() else []


def record(repo: Path, expected: str | None = None) -> int:
    """Write the working tree's fingerprint as green, in the copy and in the shared record. With `expected` (the
    tree when the run began), only if the tree did not change while the run went on: a change made meanwhile was not
    checked."""
    tree = worktree_tree(repo)
    if expected is not None and tree != expected:
        print("commit gate: the files changed during the run; nothing recorded, run it again", file=sys.stderr)
        return 1
    path = repo / GREEN
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(tree + "\n")
    shared, trees = shared_trees(repo)
    shared.write_text("\n".join([tree, *(old for old in trees if old != tree)][:SHARED_KEPT]) + "\n")
    return 0


def verdict(repo: Path, action: str) -> str | None:
    """Why `action` (commit or push) must wait, or None when the tree it takes is the green one."""
    green = green_tree(repo)
    if action == "push":
        pushed = head_tree(repo) in {green, *shared_trees(repo)[1]}
        return None if pushed else "the pushed commit is no tree a full green run checked in any copy; run it first"
    if green is None:
        return "no full green run of `bash scripts/quality.sh` is recorded; run it (every stage, no filter) first"
    if worktree_tree(repo) != green:
        return (
            "the files changed since the last full green run of `bash scripts/quality.sh` (or it never covered "
            "them); run it again, every stage, then commit"
        )
    return None


def actions(command: str) -> list[tuple[str, Places]]:
    """Each `git commit` / `git push` in a command, with the folders it may run in (`git_calls.py`)."""
    command = messages_blanked(command)
    blanked = searched_text_blanked(command)
    kept = [i for i, char in enumerate(blanked) if char not in "'\""]  # read once more without quotes: `'git' commit`
    plain, text = "".join(blanked[i] for i in kept), args_blanked(command)  # text: where each cd leaves a call
    found = calls(blanked, text, list(range(len(blanked))))
    read = calls(plain, "".join(text[i] for i in kept), kept)
    last = max((verb.end() for verb in re.finditer(VERB, blanked)), default=0)  # past it nothing can match: linear
    both = {m.start(2): (group(m, 2), (HERE,)) for m in OPAQUE.finditer(blanked, 0, last)} | found | read
    # Where the two readings differ, only OPAQUE saw the call, or it stands in quotes, it counts as one in here.
    inside, stored = git_calls.quoted_verbs(blanked)  # a verb in the commit's first plain message is no call
    sure = {at for at in found if found[at] == read.get(at)} - inside
    return [found[at] if at in sure else (both[at][0], (HERE,)) for at in sorted(both) if at not in stored]


def repo_of(folder: Path) -> Path | None:
    """The top folder of the git repository `folder` is in, if any."""
    if not folder.is_dir():
        return None
    call = ["git", "rev-parse", "--show-toplevel"]  # git from PATH with fixed arguments
    done = subprocess.run(call, cwd=folder, capture_output=True, check=False, text=True)  # noqa: S603
    return Path(done.stdout.strip()).resolve() if done.returncode == 0 else None


def copies(root: Path) -> set[Path]:
    """The repository's copies: `root` and every working tree git lists for it, the main one included."""
    call = ["git", "worktree", "list", "--porcelain"]  # git from PATH with fixed arguments
    done = subprocess.run(call, cwd=root, capture_output=True, check=False, text=True)  # noqa: S603
    lines = done.stdout.splitlines() if done.returncode == 0 else []
    return {root.resolve()} | {Path(line.split(" ", 1)[1]).resolve() for line in lines if line.startswith("worktree ")}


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


def placed(command: str, cwd: Path, root: Path) -> list[tuple[str, list[Path]]]:
    """Each `git commit` / `git push` of the command with the copies of `root`'s repository it may run in: the one its
    folder is in; for a folder the gate cannot read, `root` and the starting folder's copy."""
    family = copies(root)
    found: list[tuple[str, list[Path]]] = []
    for action, places in actions(command):
        repos: set[Path | None] = set()
        for where in settled(places):
            folder = None if where == HERE else folder_of(where, cwd)
            repos |= {repo_of(folder)} if folder is not None else {root.resolve(), repo_of(cwd)}
        found.append((action, sorted(repo for repo in repos if repo is not None and repo in family)))
    return found


def settled(places: Places) -> Places:
    """The places once FALLBACK is read: after `;` or a newline a cd may fail when the call runs (a folder that exists
    now may be gone or closed by then), so the call is judged where it started and in every cd's folder."""
    return places[1:] if places[:1] == (FALLBACK,) else places


UNCHAINED_HINT = (
    " A `cd` before it is followed by `;` or a newline, so the starting folder counts too: write the message to a"
    " file first and chain the cd with `&&` right before the call."
)


def unchained(command: str) -> bool:
    """Whether a `git commit` / `git push` of the command follows a cd only through `;` or a newline."""
    return any(places[:1] == (FALLBACK,) for _, places in actions(command))


def actions_in(command: str, cwd: Path, root: Path) -> list[str]:
    """The `git commit` / `git push` actions of the command that may run in `root`'s own copy, in order."""
    return [action for action, repos in placed(command, cwd, root) if root.resolve() in repos]


def hook(payload: str, root: Path | None = None) -> str | None:
    """The PreToolUse hook's decision for one tool call: the reason to deny it, or None to let it run."""
    root = root or ROOT
    call = bash_call(payload)
    if call is None or "git" not in call[0]:
        return None
    committed: set[Path] = set()
    for action, repos in placed(*call, root):
        # A push after a commit in the same copy and command sends that commit, whose tree the commit's check judged.
        for repo in [repo for repo in repos if action == "commit" or repo not in committed]:
            if (reason := verdict(repo, action)) is not None:
                return f"commit gate ({action}): {reason}.{UNCHAINED_HINT if unchained(call[0]) else ''}"
            committed |= {repo} if action == "commit" else set()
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
