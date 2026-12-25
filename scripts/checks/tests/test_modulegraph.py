# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which modules of a folder run when a script of it is started: itself and all it imports, at any depth."""

from __future__ import annotations

from pathlib import Path

import pytest
from gitrepo import write_file
from modulegraph import modules_run

CASES = {
    "a script alone": ({"start": "print('hello')\n"}, "start"),
    "a chain": ({"start": "import a\n", "a": "import b\n", "b": "import c\n", "c": ""}, "a b c start"),
    "a cycle": ({"start": "import one\n", "one": "import start\n"}, "one start"),
    "a module that imports itself": ({"start": "import start\n"}, "start"),
    "an import inside a function": ({"start": "def late():\n    import one\n    one.go()\n", "one": ""}, "one start"),
    "an import inside a condition": ({"start": "if True:\n    from one import a\n", "one": "a = 1\n"}, "one start"),
    "from x import y": ({"start": "from one import two\n", "one": "two = 2\n", "two": ""}, "one start"),
    "import x, y": ({"start": "import one, two\n", "one": "", "two": ""}, "one start two"),
    "import x as y": ({"start": "import one as two\n", "one": "", "two": ""}, "one start"),
    "a dotted name": ({"start": "import one.part\n", "one": ""}, "one start"),
    "a name that is no file there": ({"start": "import json\nfrom pathlib import Path\n"}, "start"),
    "a relative import of no module": ({"start": "from . import one\n", "one": ""}, "start"),
    "an import only in text": ({"start": '"""\nimport one\n"""\n# import one\n', "one": ""}, "start"),
    "a module nobody imports": ({"start": "import one\n", "one": "", "apart": "import one\n"}, "one start"),
}


def folder_of(where: Path, modules: dict[str, str]) -> Path:
    for name, text in modules.items():
        write_file(where, f"{name}.py", text)
    return where


@pytest.mark.parametrize(("modules", "expected"), CASES.values(), ids=CASES.keys())
def test_the_modules_a_script_runs(modules: dict[str, str], expected: str, tmp_path: Path) -> None:
    assert " ".join(modules_run(folder_of(tmp_path, modules), ["start"])) == expected


def test_several_scripts_give_one_sorted_list_without_repeats(tmp_path: Path) -> None:
    folder = folder_of(tmp_path, {"b": "import shared\n", "a": "import shared\n", "shared": "", "apart": ""})
    assert modules_run(folder, ["b", "a", "b"]) == ["a", "b", "shared"]


def test_a_start_that_is_no_file_there_is_left_out(tmp_path: Path) -> None:
    folder = folder_of(tmp_path, {"start": ""})
    assert modules_run(folder, ["gone", "start"]) == ["start"]
    assert modules_run(folder, ["gone"]) == []
