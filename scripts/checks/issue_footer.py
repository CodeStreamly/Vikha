# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A feat, fix or perf commit names its issue on the GitHub board in a footer line.

    Refs #<n>       the work goes on
    Closes #<n>     the last commit of the issue (also `Fixes #<n>`, `Resolves #<n>`)

The `commits` workflow closes the issue when a commit with a closing word reaches `main` (`closed_issues.py`). Other
types need no footer;
nor does a pull request's title, which `commit_message.py` judges without it. Standard library only: GitHub Actions
runs `commit_message.py`, which imports this, on the runner's python3.
"""

from __future__ import annotations

import re

NEEDS_ISSUE = re.compile(r"^(?:feat|fix|perf)(?:\([^()]*\))?!?:")
ISSUE = re.compile(r"^(?:Refs|Closes|Fixes|Resolves) #\d+$", re.MULTILINE)
HINT = (
    "a feat, fix or perf commit names its board issue: add a footer line `Refs #<n>` (the work goes on) or "
    "`Closes #<n>` (the last commit of the issue)"
)


def issue_problems(lines: list[str]) -> list[str]:
    """The hint when the message, as the lines git keeps, is a feat, fix or perf commit with no issue footer."""
    if not lines or not NEEDS_ISSUE.match(lines[0]) or ISSUE.search("\n".join(lines[1:])):
        return []
    return [HINT]
