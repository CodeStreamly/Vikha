# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A feat or perf commit, and a fix whose scope is an issue (`fix(#7)`), names its issue on the board in a footer line.

    Refs #<n>       the work goes on
    Closes #<n>     the last commit of the issue (also `Fixes #<n>`, `Resolves #<n>`)

The `commits` workflow closes the issue when a commit with a closing word reaches `main` (`closed_issues.py`). A defect
fixed on the spot has no issue (`.claude/rules/agents/defects.md`), so any other fix needs no footer. Nor do the other
types; nor does a pull request's title, which `commit_message.py` judges without it. Standard library only: GitHub
Actions runs `commit_message.py`, which imports this, on the runner's python3.
"""

from __future__ import annotations

import re

NEEDS_ISSUE = re.compile(r"^(?:(?:feat|perf)(?:\([^()]*\))?|fix\(#\d+\))!?:")
ISSUE = re.compile(r"^(?:Refs|Closes|Fixes|Resolves) #\d+$", re.MULTILINE)
HINT = (
    "a feat or perf commit, or a fix of an issue (`fix(#<n>)`), names its board issue: add a footer line "
    "`Refs #<n>` (the work goes on) or `Closes #<n>` (the last commit of the issue)"
)


def issue_problems(lines: list[str]) -> list[str]:
    """The hint when the message, as the lines git keeps, needs an issue footer and has none."""
    if not lines or not NEEDS_ISSUE.match(lines[0]) or ISSUE.search("\n".join(lines[1:])):
        return []
    return [HINT]
