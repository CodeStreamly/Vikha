# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Only the tests that plant a file in the page's folders run with nothing beside them, for every scan beside them would
read it. All the others go beside the stages of the gate, and the floor of coverage is judged on them."""

from __future__ import annotations

import ast
import re
import subprocess
from pathlib import Path

import pytest
from parsing import firsts, groups
from test_gate_stages import SCRIPT, taken

TESTS = Path(__file__).parent
SHARED = TESTS.parent / "side_by_side.sh"  # which stages run alone
TELL = '\nfor stage in "${STAGES[@]}"; do echo "${stage}"; done; echo "${DOCS[*]}"\n'

OF_COVERAGE = re.compile(r"(--(?:no-)?cov\S*)")


def plants(source: str) -> bool:
    """Whether a test file takes `page_file`, the one way the tests have to write in the page's folders."""
    taken_names = [node for node in ast.walk(ast.parse(source)) if isinstance(node, ast.ImportFrom)]
    return any(name.name == "page_file" for node in taken_names for name in node.names)


def told() -> tuple[dict[str, str], list[str]]:
    """The gate's own words: each stage's command by its name, and the stages of a change of documents only."""
    script = SCRIPT.read_text(encoding="utf-8")
    part = script[script.index("STAGES=(\n") : script.index('\nif [[ -d "${HOME}/.cache/jscpd')]
    ran = subprocess.run(["/bin/bash", "-c", part + TELL], capture_output=True, text=True, check=True)
    *stages, documents = ran.stdout.splitlines()
    return {line.split("|")[0]: line.split("|", 2)[2] for line in stages}, documents.split()


def test_each_test_that_plants_a_file_in_the_page_runs_alone_and_no_other_test_does() -> None:
    planting = [f"tests/{path.name}" for path in sorted(TESTS.glob("test_*.py")) if plants(path.read_text("utf-8"))]
    commands, _ = told()
    alone = [word for word in commands["test:traps"].split() if word.startswith("tests/")]
    left_out = [word.removeprefix("--ignore=") for word in commands["test:scripts"].split() if "--ignore" in word]
    assert planting != []
    assert (alone, left_out) == (planting, planting)


def test_the_stage_of_the_traps_has_nothing_beside_it_and_that_of_the_other_tests_has() -> None:
    named = groups(re.compile(r'^ALONE="([^"]+)"$', re.MULTILINE), SHARED.read_text(encoding="utf-8"))
    alone = named[0][0].split()
    assert ("test:traps" in alone, "test:scripts" in alone) == (True, False)


def test_the_floor_of_coverage_is_judged_on_the_tests_that_go_beside_the_others() -> None:
    commands, _ = told()
    assert firsts(OF_COVERAGE, commands["test:scripts"]) == []
    assert firsts(OF_COVERAGE, commands["test:traps"]) == ["--no-cov"]


@pytest.mark.parametrize("stage", ["test:scripts", "test:traps"])
def test_both_are_in_a_run_of_every_stage_and_in_one_of_documents_only(stage: str) -> None:
    _, documents = told()
    assert (taken().count(stage), documents.count(stage)) == (1, 1)
