# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The jscpd dropout guard: which files a config covers, and a file jscpd leaves out failing the check."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import jscpd_files as guard
import pytest
from repo import ROOT


def config(path: list[str], ignore: list[str] | None = None) -> guard.Config:
    return {"path": path, "format": ["python", "typescript"], "ignore": ignore or []}


@pytest.mark.parametrize(
    ("glob", "path", "matches"),
    [
        ("**/tests/**", "apps/gantt/tests/unit/test_plan.py", True),
        ("**/tests/**", "tests/a.py", True),
        ("**/tests/**", "apps/gantt/gantt/plan.py", False),
        ("apps/gantt/design-system/**", "apps/gantt/design-system/index.js", True),
        ("apps/*/x.py", "apps/gantt/x.py", True),
        ("apps/*/x.py", "apps/gantt/deep/x.py", False),
        ("a?.py", "ab.py", True),
        ("a.py", "aXpy", False),
    ],
)
def test_ignore_globs(glob: str, path: str, matches: bool) -> None:
    assert (guard.glob_regex(glob).match(path) is not None) is matches


def test_a_file_belongs_to_a_format_by_its_extension() -> None:
    assert guard.format_of("a/b.mts", ["python", "typescript"]) == "typescript"
    assert guard.format_of("a/b.py", ["typescript"]) is None
    assert guard.format_of("a/b.md", ["python", "unknown-format"]) is None


def test_the_files_a_config_covers(tmp_path: Path) -> None:
    files = {
        "src/a.py": "x = 1\n",
        "src/tests/test_a.py": "x = 1\n",
        "src/empty.py": "  \n",
        "src/b.ts": "export const b = 1;\n",
        "src/notes.md": "# notes\n",
        "elsewhere/c.py": "x = 1\n",
    }
    for name, text in files.items():
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text(text)
    listed = [*files, "src/deleted.py"]  # git still lists a file deleted from the disk
    want = guard.expected(config(["src/"], ["**/tests/**"]), listed, tmp_path)
    assert want == {"python": ["src/a.py"], "typescript": ["src/b.ts"]}


def test_a_count_that_differs_names_the_files() -> None:
    want = {"python": ["a.py", "b.py"], "typescript": ["c.ts"]}
    assert guard.differences(want, Counter({"python": 2, "typescript": 1})) == []
    found = guard.differences(want, Counter({"python": 1, "typescript": 1, "javascript": 1}))
    assert found == [
        "javascript: jscpd analyzed 1 files, the config covers 0:",
        "python: jscpd analyzed 1 files, the config covers 2:\n    a.py\n    b.py",
    ]


def test_jscpd_leaves_out_a_file_over_its_size_limit_and_the_guard_sees_it(tmp_path: Path) -> None:
    src = tmp_path / "src"
    src.mkdir()
    (src / "small.py").write_text("x = 1\n")
    (src / "big.py").write_text("".join(f"def f{i}(a, b):\n    return a + b * {i}\n" for i in range(40000)))
    cfg = tmp_path / "jscpd.json"
    settings: dict[str, list[str]] = {"path": [str(src)], "format": ["python"], "ignore": []}
    cfg.write_text(json.dumps(settings))
    scanned = guard.scanned(cfg, ROOT)
    want = guard.expected(config(["src"]), ["src/big.py", "src/small.py"], tmp_path)
    assert scanned == Counter({"python": 1})
    assert len(guard.differences(want, scanned)) == 1


def test_the_repository_configs_lose_no_file(capsys: pytest.CaptureFixture[str]) -> None:
    assert guard.main([".jscpd.code.json"]) == 0
    assert guard.main([".jscpd.tests.json"]) == 0
    assert "as the config covers" in capsys.readouterr().out
    assert guard.main([]) == 2
