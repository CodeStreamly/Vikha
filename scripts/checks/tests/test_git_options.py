# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every git call of the checks, the scripts and the settings stays in its own repository: a `status` or a `diff` says
`--ignore-submodules=all`, a `fetch` or a `pull` `--no-recurse-submodules`. Only the command line holds: a
`.gitmodules` in the copy overrides git's config."""

from __future__ import annotations

import ast
import re
from collections.abc import Iterator

import pytest
from parsing import group, parse_json
from repo import ROOT

NEEDED = {
    "status": "--ignore-submodules=all",
    "diff": "--ignore-submodules=all",
    "fetch": "--no-recurse-submodules",
    "pull": "--no-recurse-submodules",
}
RUNNERS = {"git", "called"}  # the checks' functions that take git's words
IN_SHELL = re.compile(r"^[^#\n]*\bgit(?:_in\[@\]\}\")?\s[^#\n]*?\b(?:status|diff|fetch|pull)\s.*$", re.MULTILINE)


def words(nodes: list[ast.expr]) -> list[str]:
    """The words written out in a call or a list, in order."""
    return [node.value for node in nodes if isinstance(node, ast.Constant) and isinstance(node.value, str)]


def calls_of_git(source: str) -> Iterator[list[str]]:
    """git's words in every call a Python source writes out: `git(root, "status", ...)`, or a list of the words."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Call):
            name = node.func.attr if isinstance(node.func, ast.Attribute) else ast.unparse(node.func)
            yield words(node.args) if name in RUNNERS else []
        elif isinstance(node, ast.List):
            written = words(node.elts)
            yield written[written[:1] == ["git"] :]


def reaches_others(call: list[str]) -> bool:
    """Whether a call may look into another repository: its verb needs an option it does not say. A diff of the index
    with a commit (`--cached`) reads no working tree."""
    verb = next((word for word in call if word in NEEDED), None)
    return verb is not None and NEEDED[verb] not in call and not (verb == "diff" and "--cached" in call)


@pytest.mark.parametrize(
    ("source", "found"),
    [
        ('git(root, "status", "--porcelain")', True),
        ('called(root, "fetch", "origin")', True),
        ('shell.read(["git", "status", "--porcelain"], root)', True),
        ('steps = [["pull", "--ff-only"]]', True),
        ('git(root, "diff", "--ignore-submodules=all", *shape)', False),
        ('git(root, "diff", "--cached")', False),
        ('git(root, "log", "-1")', False),
    ],
)
def test_a_call_without_the_option_is_found(source: str, found: bool) -> None:
    assert any(reaches_others(call) for call in calls_of_git(source)) == found


def test_every_check_that_runs_git_says_the_option() -> None:
    sources = {path.name: path.read_text(encoding="utf-8") for path in (ROOT / "scripts/checks").glob("*.py")}
    found = {name: [call for call in calls_of_git(source) if reaches_others(call)] for name, source in sources.items()}
    assert {name: calls for name, calls in found.items() if calls} == {}


def test_every_script_that_runs_git_says_the_option() -> None:
    scripts = [*(ROOT / "scripts").rglob("*.sh"), *(ROOT / ".githooks").iterdir()]
    texts = [path.read_text(encoding="utf-8") for path in scripts]
    lines = [group(found, 0).split() for text in texts for found in IN_SHELL.finditer(text)]
    assert lines != []
    assert [line for line in lines if reaches_others([word.strip(')"') for word in line])] == []


def test_every_git_command_that_leaves_the_sandbox_says_the_option() -> None:
    settings = parse_json((ROOT / ".claude/settings.json").read_text(encoding="utf-8"))
    assert isinstance(settings, dict)
    sandbox = settings["sandbox"]
    assert isinstance(sandbox, dict)
    listed = sandbox["excludedCommands"]
    assert isinstance(listed, list)
    commands = [str(command).split() for command in listed if str(command).startswith("git ")]
    assert commands != []
    assert [" ".join(command) for command in commands if reaches_others(command)] == []
