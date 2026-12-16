# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Release: merge release-please's open pull request, the one pull request an agent merges.

release-please keeps one release pull request open on the branch `release-please--branches--main`, labelled
`autorelease: pending`; merging it makes the `release` workflow tag the release, publish it and build its image
(`.github/workflows/release.yml`). This merges that pull request and nothing else: the branch, the label and the bot as
author must all match, a squash merge as release-please advises, at the head commit that was read
(`--match-head-commit`), so a commit pushed onto it meanwhile stops the merge. Runs outside Claude Code's sandbox
(`.claude/settings.json` → `sandbox.excludedCommands`), in this exact form, from the repository's root:

    .venv/bin/python scripts/checks/release_merge.py
"""

from __future__ import annotations

import sys

from parsing import Json, Unparsed, parse_json
from tasks_board import Runner, command

BRANCH = "release-please--branches--main"
LABEL = "autorelease: pending"
BOT = "app/github-actions"
LIST = ["pr", "list", "--state", "open", "--head", BRANCH, "--json", "number,headRefName,headRefOid,author,labels"]


def is_release(pull: Json) -> bool:
    """Whether an open pull request is release-please's: its branch, its pending label, the bot as its author."""
    if not isinstance(pull, dict):
        return False
    author, labels = pull.get("author"), pull.get("labels")
    names = [label.get("name") for label in labels if isinstance(label, dict)] if isinstance(labels, list) else []
    return (
        pull.get("headRefName") == BRANCH
        and isinstance(author, dict)
        and author.get("login") == BOT
        and LABEL in names
        and isinstance(pull.get("number"), int)
        and isinstance(pull.get("headRefOid"), str)
        and bool(pull.get("headRefOid"))
    )


def release(gh: Runner) -> int:
    """Merge the one release pull request, if one waits; exit 1 when the list cannot be read or the merge fails."""
    listed = parse_json(gh(LIST).stdout)
    if isinstance(listed, Unparsed) or not isinstance(listed, list):
        print("release: could not read the open pull requests from gh", file=sys.stderr)
        return 1
    found = [pull for pull in listed if is_release(pull) and isinstance(pull, dict)]
    if not found:
        print("No release is waiting: release-please has no open release pull request.")
        return 0
    if len(found) > 1:
        print(f"release: {len(found)} release pull requests are open; merge the right one by hand", file=sys.stderr)
        return 1
    pull = found[0]
    number, head = str(pull["number"]), str(pull["headRefOid"])
    merged = gh(["pr", "merge", number, "--squash", "--delete-branch", "--match-head-commit", head])
    if merged.returncode != 0:
        print(f"release: gh refused to merge #{number}: {merged.stderr.strip()}", file=sys.stderr)
        return 1
    print(f"Merged release pull request #{number}; the release workflow now tags, publishes and builds it.")
    return 0


def main() -> int:
    return release(lambda args: command(["gh", *args]))


if __name__ == "__main__":
    sys.exit(main())
