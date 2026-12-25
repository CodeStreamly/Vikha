# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What a pull of the board names as lacking (`task_shape.py`): an open task out of the shape of its kind, or without
the label of its kind, a milestone or an epic. The bodies here are built from the forms' own headings."""

from __future__ import annotations

import re
from dataclasses import replace
from pathlib import Path

import pytest
import task_shape
import tasks_pull
from parsing import firsts
from tasks_board import Task
from test_tasks_pull import Board, issue, repo

FORMS = task_shape.forms()
SKILLS = Path(__file__).resolve().parents[3] / ".claude/skills"
HEADING = re.compile(r"(?m)^### (.+)$")
CREATE = re.compile(r"(?m)^ *(gh issue create .+)$")  # the command a skill files its issue with
NOTHING = ["every open task has its shape, label, milestone and epic"]
UNSAID = ['neither in the feature form nor with a "Done when": #7']


def body(labels: tuple[str, ...], criteria: int = 0) -> str:
    """An issue's body as a form writes it: each heading with a line under it, then `criteria` numbered criteria."""
    parts = [f"### {label}\n\nSome words." for label in labels]
    return "\n\n".join([*parts, *(f"- AC{n}. When it is asked, Vikha answers." for n in range(1, criteria + 1))])


FEATURE = body(FORMS.feature, criteria=3)
SHORT = "Why it is needed.\n\n**Done when.**\n\n- A test reproduces it."
SPRINT = Task(7, "Plan a sprint", FEATURE, "Backlog", "MVP", (), 2, ("product",), "2026-12-08", ())


def named(*tasks: Task) -> list[str]:
    return task_shape.named(list(tasks), FORMS)


def headings(skill: str) -> list[str]:
    return firsts(HEADING, (SKILLS / skill / "template.md").read_text("utf-8"))


def test_the_forms_require_the_headings_the_skills_templates_keep() -> None:
    assert list(FORMS.feature) == headings("create-business-requirements")
    assert FORMS.bug
    assert set(FORMS.bug) <= set(headings("create-bug-report"))


def test_ac1_a_product_task_in_the_feature_form_with_three_to_seven_criteria_is_not_named() -> None:
    assert named(SPRINT, replace(SPRINT, number=8, body=body(FORMS.feature, criteria=7))) == NOTHING


@pytest.mark.parametrize(
    "text",
    [
        body(FORMS.feature[1:], criteria=3),
        body(FORMS.feature, criteria=2),
        body(FORMS.feature, criteria=8),
        SHORT,
    ],
)
def test_ac1_a_product_task_out_of_the_feature_form_is_named(text: str) -> None:
    assert named(replace(SPRINT, body=text)) == ["not in the feature form (its headings and 3 to 7 criteria ACn.): #7"]


def test_ac1_a_bug_is_named_until_its_body_has_the_headings_the_bug_form_requires() -> None:
    bug = replace(SPRINT, is_bug=True, labels=("bug", "product"), body=body(FORMS.bug))
    assert named(bug) == NOTHING
    assert named(replace(bug, body=body(FORMS.bug[:-1])), replace(bug, number=8, body=FEATURE)) == [
        "not in the bug form (the headings it requires): #7, #8"
    ]


@pytest.mark.parametrize("label", ["guard", "infrastructure"])
def test_ac1_a_guard_or_infrastructure_task_is_in_the_feature_form_or_says_what_it_is_done_when(label: str) -> None:
    task = replace(SPRINT, labels=(label,))
    assert named(task, replace(task, number=8, body=SHORT)) == NOTHING


@pytest.mark.parametrize(
    ("text", "told"),
    [
        ("**Done when**:\n- Only its owner sees it.", NOTHING),
        ("### Done when\n\nThe test passes.", NOTHING),
        ("Done when: `pull` names it.", NOTHING),
        ("Why it is needed.", UNSAID),
        ("**Done when.**", UNSAID),
        ("**Done when.**\n\n### Notes\n\nNothing yet.", UNSAID),
        ("It is done when the test passes.", UNSAID),
    ],
)
def test_ac1_a_guard_task_is_named_until_it_says_what_it_is_done_when_however_that_is_marked_up(
    text: str, told: list[str]
) -> None:
    assert named(replace(SPRINT, labels=("guard",), body=text)) == told


def test_ac1_a_security_hole_needs_only_the_line_naming_its_advisory_and_its_epic() -> None:
    title = "Security hole, details in private advisory GHSA-aaaa-bbbb-cccc"
    hole = Task(7, title, f"{title}. Severity: medium.", "Backlog", "", (), 2, (), "2026-12-08", ())
    assert named(hole) == NOTHING
    assert named(replace(hole, body="Severity: medium.", epic=None)) == [
        "no line naming its advisory: #7",
        "no epic: #7",
    ]


def test_ac1_a_closed_task_is_not_named() -> None:
    assert named(replace(SPRINT, folder="Done", body="", labels=(), milestone="", epic=None)) == NOTHING


def test_ac1_a_pull_names_each_task_with_what_it_lacks_and_still_writes_its_copy(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    kept = issue(
        2,
        "Kept",
        body=SHORT,
        labels={"nodes": [{"name": "guard"}]},
        milestone={"title": "MVP"},
        parent={"number": 9},
    )
    root, board = repo(tmp_path), Board([issue(1, "Bare"), kept, issue(9, "Epic: Checks", issueType={"name": "Epic"})])
    assert tasks_pull.pull(root, run=board) == 0
    assert capsys.readouterr().out.splitlines()[2:] == [
        'tasks pull: neither in the feature form nor with a "Done when": #1',
        "tasks pull: no label of its kind (product, infrastructure, guard): #1",
        "tasks pull: no milestone: #1",
        "tasks pull: no epic: #1",
    ]
    assert (root / "Docs/Tasks/Backlog/1 Bare.md").is_file()


def test_ac2_a_task_is_named_for_each_of_the_label_of_its_kind_the_milestone_and_the_epic_it_lacks() -> None:
    bare = replace(SPRINT, number=9, labels=("frontend",), milestone="", epic=None)
    assert named(SPRINT, bare, replace(SPRINT, number=8, milestone="")) == [
        "no label of its kind (product, infrastructure, guard): #9",
        "no milestone: #8, #9",
        "no epic: #9",
    ]


def test_ac2_a_bug_needs_the_label_bug_beside_the_label_of_its_kind() -> None:
    bug = replace(SPRINT, is_bug=True, body=body(FORMS.bug))
    assert named(bug) == ["a bug without the label bug: #7"]
    assert named(replace(bug, labels=("bug",))) == ["no label of its kind (product, infrastructure, guard): #7"]


@pytest.mark.parametrize(
    ("skill", "options"),
    [
        (
            "create-business-requirements",
            ["--type Task", "--parent <epic>", "--label <product|infrastructure|guard>", '--milestone "<stage>"'],
        ),
        (
            "create-bug-report",
            [
                "--type Bug",
                "--parent <epic>",
                "--label bug",
                "--label <product|infrastructure|guard>",
                '--milestone "<stage>"',
            ],
        ),
    ],
)
def test_ac3_a_skill_s_command_sets_the_type_the_epic_the_label_and_the_milestone_at_once(
    skill: str, options: list[str]
) -> None:
    commands = firsts(CREATE, (SKILLS / skill / "SKILL.md").read_text("utf-8"))
    assert len(commands) == 1
    assert [option for option in options if option not in commands[0]] == []


def test_ac5_the_forms_are_the_repository_s_own_wherever_the_script_is_run_from(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.chdir(tmp_path)
    assert task_shape.forms() == FORMS
