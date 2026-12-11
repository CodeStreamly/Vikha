"""A pull request an agent opened is reviewed by Claude only when the owner says yes, never by itself.

A Claude Code PostToolUse hook (`.claude/settings.json`, Bash). After a `gh pr create` that printed the new pull
request's link, it tells the agent to ask the owner through AskUserQuestion whether Claude should review it. A review
is `/code-review ultra <PR#> --post`, which only the owner types: an agent never starts one, since each run after the
account's three free ones bills usage credits (code.claude.com/docs/en/ultrareview). A no leaves the pull request
unreviewed and spends nothing. Why this route and not another: `Docs/Tasks` VK-42.

    python scripts/checks/pr_review.py hook       the call on stdin, the note on stdout
"""

from __future__ import annotations

import re
import sys

from calls import bash_command, main_of
from parsing import Json, context

LEVEL = "nudge"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent
CREATE = re.compile(r"\bgh\s+pr\s+create\b")
OPENED = re.compile(r"https://github\.com/[\w.-]+/[\w.-]+/pull/(\d+)")
NOTE = (
    "Pull request #{number} is open. Ask the owner now through AskUserQuestion whether Claude should review it "
    "(options: no review (spends nothing); a review: he types `/code-review ultra {number} --post`, which runs in "
    "the cloud for 5 to 15 minutes and, after the account's three free runs, costs about $5 to $25 in usage "
    "credits). Never start a review yourself."
)


def output_of(event: dict[str, Json]) -> str:
    """What the Bash call printed: its stdout, or the response itself when it is a plain string."""
    response = event.get("tool_response")
    if isinstance(response, dict):
        stdout = response.get("stdout")
        return stdout if isinstance(stdout, str) else ""
    return response if isinstance(response, str) else ""


def decide(event: dict[str, Json]) -> str | None:
    """The note after a `gh pr create` that opened a pull request; None for any other call."""
    command = bash_command(event)
    opened = OPENED.search(output_of(event))
    if command is None or not CREATE.search(command) or opened is None:
        return None
    return context("PostToolUse", NOTE.format(number=opened.group(1)))


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
