# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Whether the documents' stages are enough: every file changed since the last full green run is a document.

The base is the newest tree in the commit gate's shared record of green trees (`.git/quality-green`), which neither
a shell command nor a stage can write. A green run also leaves `.quality-reports/green-run`, which names it:
`full <tree>` after every stage, `docs <tree> <base>` after the documents' stages; it is read by people, not trusted.
When every path that differs between that base and the working tree is a document (`changed`), the gate runs only
the stages that read text (`DOCS` in `scripts/quality.sh`) and the commit gate takes the tree as green. A document is
a Markdown file of the rules (`.claude/rules/`), of `Docs/`, at the root, or an app's or package's README; never one
a test names (the test reads it as data), and never a skill, a hook's settings, `scripts/` or `.github/`, which are
read as code or configuration. Anything else changed, or no full run to start from, and every stage runs.

    python scripts/checks/docs_run.py changed                     how many documents changed (exit 1: every stage)
    python scripts/checks/docs_run.py record <tree> [docs <n>]    after a green run (scripts/quality.sh does it)
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path, PurePosixPath

from commit_gate import ROOT, git, shared_trees, worktree_tree
from commit_gate import record as gate_record
from git_copies import CopyError

RUN = Path(".quality-reports") / "green-run"
DOCUMENT_FOLDERS = (".claude/rules/", "Docs/")
README_FOLDERS = ("apps/", "packages/")
NOT_DOCUMENTS = ("apps/gantt/design-system/",)  # the designer's drop: its every byte is pinned by a test
TESTS = (":(glob)**/test/**", ":(glob)**/tests/**")


def base(repo: Path) -> str | None:
    """The newest tree a green run checked in any copy, from the shared record no shell command and no stage writes.

    @invariant Every tree there passed every stage, or is one that did with documents alone changed, so a tree that
    differs from it by documents alone is such a tree too. `green-run` only names the run; nothing trusts it.
    """
    return next(iter(shared_trees(repo)[1]), None)


def is_document(path: str) -> bool:
    """A Markdown file no stage reads as code or configuration, by where it lies."""
    if not path.endswith(".md") or path.startswith(NOT_DOCUMENTS):
        return False
    readme = path.endswith("/README.md") and path.startswith(README_FOLDERS)
    return path.startswith(DOCUMENT_FOLDERS) or "/" not in path or readme


def named_by_tests(repo: Path, paths: list[str]) -> bool:
    """Does a test file name one of the paths, whole or by its file name alone? Yes when git cannot tell.

    A test that reads a document takes it as data; one that globs every `*.md` is in `test:scripts`, a stage of DOCS.
    """
    names = {*paths, *(PurePosixPath(path).name for path in paths)}
    patterns = [arg for name in sorted(names) for arg in ("-e", name)]
    call = ["git", "grep", "--untracked", "-F", "-q", *patterns, "--", *TESTS]
    done = subprocess.run(call, cwd=repo, capture_output=True, text=True, check=False)  # noqa: S603  git, fixed words
    return done.returncode != 1


def changed(repo: Path, tree: str | None = None) -> list[str] | None:
    """The documents changed since the newest green tree up to `tree` (the working tree when none), or None when
    anything else changed or no green tree is known."""
    start = base(repo)
    if start is None:
        return None
    try:
        listed = git(repo, "diff-tree", "-r", "--name-only", "--no-renames", start, tree or worktree_tree(repo))
    except (CopyError, subprocess.CalledProcessError) as error:  # or git pruned the base tree: no run to start from
        print(f"docs run: git cannot compare with the last green tree, so every stage runs ({error})", file=sys.stderr)
        return None
    paths = [path for path in listed.split("\n") if path]
    documents = [path for path in paths if is_document(path)]
    if len(documents) < len(paths) or (documents and named_by_tests(repo, documents)):
        return None
    return documents


def record(repo: Path, tree: str, documents: str | None) -> int:
    """After a green run: the commit gate's record of `tree`, the name of the run, then the gate's last line.

    A documents' run is judged again on the very tree it records, so a change made between the choice of stages and
    the record cannot ride on it.
    """
    start = base(repo)
    if documents is not None and changed(repo, tree) is None:
        print("docs run: more than documents changed since the last green tree; nothing recorded", file=sys.stderr)
        return 1
    if gate_record(repo, tree) != 0:
        return 1
    (repo / RUN).write_text(f"full {tree}\n" if documents is None else f"docs {tree} {start}\n")
    if documents is None:
        print("Green: the commit gate (.claude/settings.json) now lets this tree be committed and pushed.")
    else:
        print(
            f"Green on the documents stages ({documents} documents changed since the last full run, nothing else): "
            "the commit gate lets this tree be committed and pushed."
        )
    return 0


def main(argv: list[str]) -> int:
    match argv:
        case ["changed"]:
            documents = changed(ROOT)
            if documents is None:
                return 1
            print(len(documents))
            return 0
        case ["record", tree]:
            return record(ROOT, tree, None)
        case ["record", tree, "docs", documents]:
            return record(ROOT, tree, documents)
        case _:
            print(__doc__, file=sys.stderr)
            return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
