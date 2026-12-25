# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a pull of the board names as lacking: an open task whose text is not in the shape of its kind, or that has no
label of its kind, no milestone or no epic (#474).

The shapes: a bug has the headings the bug form requires; a task labelled `product` has the feature form's headings
and its numbered criteria (`ACn.`, from `FEWEST` to `MOST` of them); any other task has that, or a "Done when" that
says something. The headings are read from the repository's own issue forms, so nothing here names one. A security
hole is told nowhere in public: its issue is asked only for its epic and the line naming its advisory, never for a
label or a milestone, which would say where it is. An epic is no task, and a closed task is not looked at.

Nothing here reaches GitHub: the pull (`tasks_pull.py`) hands over the tasks it read and says the lines.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import TYPE_CHECKING

from parsing import count, firsts
from pull_news import by_number
from repo import ROOT

if TYPE_CHECKING:
    from tasks_board import Task

TEMPLATES = ROOT / ".github/ISSUE_TEMPLATE"
FIELD = "\n  - type: "  # how each field of a form starts
LABEL = re.compile(r"(?m)^ +label: (.+)$")
REQUIRED = re.compile(r"(?m)^ +required: true$")
FEWEST, MOST = 3, 7  # the criteria a feature carries
CRITERION = re.compile(r"(?m)^[ \t]*(?:[-*][ \t]+)?AC\d+\.")
# the words at a line's start, whatever marks them up, then something said before the next heading
DONE_WHEN = re.compile(r"(?m)^[#*_ \t>-]*Done when\b[\s.:*_-]*+[^\s#]")
HOLE = "Security hole, details in private advisory"  # how a security hole's issue is titled
ADVISORY = re.compile(r"GHSA(?:-[0-9a-z]{4}){3}")
PRODUCT, BUG = "product", "bug"
# the labels that say a task's kind, and with it the task's place in the order of work
KINDS = (PRODUCT, "infrastructure", "guard")
CLOSED = "Done"  # the folder of a closed task

NO_FEATURE_FORM = f"not in the feature form (its headings and {FEWEST} to {MOST} criteria ACn.)"
NO_BUG_FORM = "not in the bug form (the headings it requires)"
NO_DONE_WHEN = 'neither in the feature form nor with a "Done when"'
NO_ADVISORY = "no line naming its advisory"
NO_KIND = f"no label of its kind ({', '.join(KINDS)})"
NO_BUG_LABEL = "a bug without the label bug"
NO_MILESTONE = "no milestone"
NO_EPIC = "no epic"
# every reason a task is named for, in the order a pull says them
REASONS = (NO_FEATURE_FORM, NO_BUG_FORM, NO_DONE_WHEN, NO_ADVISORY, NO_KIND, NO_BUG_LABEL, NO_MILESTONE, NO_EPIC)
COMPLETE = "every open task has its shape, label, milestone and epic"


@dataclass(frozen=True)
class Forms:
    """The headings each issue form requires."""

    feature: tuple[str, ...]
    bug: tuple[str, ...]


def required(form: str) -> tuple[str, ...]:
    """The labels of the fields a form requires, in its order: GitHub writes each into the issue's text as a heading.
    A form is read as the text it is, field by field (`FIELD`); `tests/test_task_shape.py` holds the answer against
    the skills' templates."""
    fields = form.split(FIELD)[1:]
    return tuple(label for field in fields if REQUIRED.search(field) for label in firsts(LABEL, field)[:1])


def forms() -> Forms:
    """The repository's own forms, found from this script's place and not from where it is run: whoever runs the pull
    from this repository, the design session too, is answered by the same forms."""
    feature, bug = (required((TEMPLATES / name).read_text("utf-8")) for name in ("feature.yml", "bug.yml"))
    return Forms(feature, bug)


def headed(text: str, headings: tuple[str, ...]) -> bool:
    """Does the text carry every one of the headings, each on a line of its own?"""
    return all(re.search(rf"(?m)^#+[ \t]+{re.escape(heading)}[ \t]*$", text) for heading in headings)


def unshaped(task: Task, known: Forms) -> list[str]:
    """Why the task's text is not in the shape of its kind, as one reason, or nothing."""
    if task.is_bug:
        return [] if headed(task.body, known.bug) else [NO_BUG_FORM]
    if headed(task.body, known.feature) and FEWEST <= count(CRITERION, task.body) <= MOST:
        return []
    if PRODUCT in task.labels:
        return [NO_FEATURE_FORM]
    return [] if DONE_WHEN.search(task.body) else [NO_DONE_WHEN]


def unmarked(task: Task) -> list[str]:
    """What the task's fields lack: the label of its kind, a bug's own label, its milestone."""
    kind = [] if set(KINDS) & set(task.labels) else [NO_KIND]
    bug = [NO_BUG_LABEL] if task.is_bug and BUG not in task.labels else []
    return [*kind, *bug, *([] if task.milestone else [NO_MILESTONE])]


def lacks(task: Task, known: Forms) -> list[str]:
    """Every reason a pull names the task for."""
    epic = [] if task.epic is not None else [NO_EPIC]
    if task.title.startswith(HOLE):
        return [*([] if ADVISORY.search(task.body) else [NO_ADVISORY]), *epic]
    return [*unshaped(task, known), *unmarked(task), *epic]


def lacking(tasks: list[Task], known: Forms) -> dict[int, list[str]]:
    """The open tasks that lack something, by issue number in its order, each with its reasons."""
    board = sorted((task for task in tasks if task.folder != CLOSED), key=by_number)
    return {task.number: why for task in board for why in [lacks(task, known)] if why}


def named(tasks: list[Task], known: Forms) -> list[str]:
    """The lines a pull says: each reason with the open tasks it holds for, in the order of `REASONS` and of the
    issues' numbers; one line when no open task lacks anything."""
    found = lacking(tasks, known)
    numbers = {reason: [f"#{number}" for number, why in found.items() if reason in why] for reason in REASONS}
    return [f"{reason}: {', '.join(held)}" for reason, held in numbers.items() if held] or [COMPLETE]
