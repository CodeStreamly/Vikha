# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The skills that file a card of Vikha: each template has the headings its issue form requires, so a card and an
outside person's report read alike, and the call that creates the card gives its type, epic and labels at once."""

from __future__ import annotations

import re

import pytest
from parsing import firsts
from repo import ROOT

FORMS = ROOT / ".github/ISSUE_TEMPLATE"
SKILLS = ROOT / ".claude/skills"
FIELD = "\n  - type: "  # how each field of a form starts
LABEL = re.compile(r"(?m)^ +label: (.+)$")
REQUIRED = re.compile(r"(?m)^ +required: true$")
HEADING = re.compile(r"(?m)^### (.+)$")
CREATE = re.compile(r"(?m)^ *(create_task .+)$")  # the call of Vikha's tool a skill files its card with


def required(form: str) -> list[str]:
    """The labels of the fields a form requires, in its order: GitHub writes each into the issue as a heading."""
    fields = (FORMS / form).read_text("utf-8").split(FIELD)[1:]
    return [label for field in fields if REQUIRED.search(field) for label in firsts(LABEL, field)[:1]]


def headings(skill: str) -> list[str]:
    return firsts(HEADING, (SKILLS / skill / "template.md").read_text("utf-8"))


def test_a_feature_s_template_has_the_headings_the_feature_form_requires_in_their_order() -> None:
    form = required("feature.yml")
    assert len(form) == 7
    assert headings("create-business-requirements") == form


def test_a_bug_s_template_has_every_heading_the_bug_form_requires() -> None:
    form = required("bug.yml")
    assert len(form) == 6
    assert [heading for heading in form if heading not in headings("create-bug-report")] == []


@pytest.mark.parametrize(("skill", "kind"), [("create-business-requirements", "task"), ("create-bug-report", "bug")])
def test_a_skill_files_its_card_with_the_type_the_epic_and_the_labels_at_once(skill: str, kind: str) -> None:
    text = (SKILLS / skill / "SKILL.md").read_text("utf-8")
    [call] = firsts(CREATE, text)
    fields = [f"type: {kind}", "parent: <epic>", "labels: [<product|infrastructure|guard>, <stage>]", "by:", "comment:"]
    assert [field for field in fields if field not in call] == []
    assert "gh issue create" not in text
