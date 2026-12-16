# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Put each closed issue's card where its close says: Done, Released with its version once a release carries it, or
Cancelled when it was closed as not planned or as a duplicate (the board's default view hides Cancelled).

The `commits` workflow closes an issue with the repository's own token (`closed_issues.py`), and the board's
automation _Item closed_ does not answer a close made that way, so the card would stay where it was. Each pull settles
the cards instead (`.claude/rules/workflow.md` → Tasks); a closed issue with no card stays off the board.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from parsing import Unparsed
from tasks_board import DROPPED, Node

Update = Callable[[int, dict[str, str]], Unparsed | None]  # set fields of issue n's card, by field name


def wanted(found: Node, versions: dict[int, str]) -> dict[str, str]:
    """The fields a closed task's card should hold: its Status and, once released, the version."""
    if found["stateReason"] in DROPPED:
        return {"Status": "Cancelled"}
    version = versions.get(found["number"])
    return {"Status": "Released", "Release": version} if version else {"Status": "Done"}


@dataclass(frozen=True)
class Known:
    """What the pull knows besides the issues: each card's Status by issue, and each released issue's version."""

    status: dict[int, str]
    versions: dict[int, str]


def settle(found: list[Node], known: Known, update: Update) -> Unparsed | None:
    """Move every closed task's card where it belongs; None when all are there, else why one is not."""
    for issue in found:
        epic = issue["issueType"] is not None and issue["issueType"]["name"] == "Epic"
        number = issue["number"]
        if epic or issue["state"] != "CLOSED" or number not in known.status:
            continue
        values = wanted(issue, known.versions)
        if known.status[number] == values["Status"]:
            continue
        refused = update(number, values)
        if refused is not None:
            return Unparsed(f"#{number} is not {values['Status']}: {refused.reason}")
    return None
