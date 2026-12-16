# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The issues a pushed range of commits closes, one `<issue> <commit>` a line, for the `commits` workflow to close.

GitHub reads a `Closes #<n>` footer on the default branch (the commit's page says "This commit closes issue #n") yet
leaves the issue open in this repository, with every setting it documents in place; so `.github/workflows/
commits.yml` closes them itself on every push to `main`, from this list. A footer is a whole line `Closes #<n>`,
`Fixes #<n>` or `Resolves #<n>` after the subject (`issue_footer.py`). Standard library only: the runner's python3.

    python3 scripts/checks/closed_issues.py <base> <head>
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

from commit_gate import git
from parsing import group

CLOSING = re.compile(r"^(?:Closes|Fixes|Resolves) #(\d+)$", re.MULTILINE)


def range_shas(base: str, head: str, repo: Path) -> list[str]:
    """Every commit but merges since base and head part (a forced push moves that back); all of head with none."""
    fork = subprocess.run(["git", "merge-base", base, head], cwd=repo, capture_output=True, text=True)  # noqa: S603, S607, PLW1510
    span = [f"{fork.stdout.strip()}..{head}"] if fork.returncode == 0 else [head]
    return git(repo, "rev-list", "--no-merges", "--reverse", *span).split()


def closed_by(message: str) -> list[int]:
    """The issues a commit message closes: its closing footer lines after the subject, in order."""
    body = message.partition("\n")[2]
    return [int(group(match)) for match in CLOSING.finditer(body)]


def closed_in(base: str, head: str, repo: Path) -> list[tuple[int, str]]:
    """Each issue a commit of the pushed range closes, with that commit, oldest commit first."""
    return [
        (issue, sha)
        for sha in range_shas(base, head, repo)
        for issue in closed_by(git(repo, "log", "-1", "--format=%B", sha))
    ]


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: python3 scripts/checks/closed_issues.py <base> <head>", file=sys.stderr)
        return 2
    for issue, sha in closed_in(argv[0], argv[1], Path.cwd()):
        print(f"{issue} {sha}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
