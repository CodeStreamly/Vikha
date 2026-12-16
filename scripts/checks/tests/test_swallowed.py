# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Swallowed errors in Python: every `except` raises, reports, or carries the error into what it produces."""

from __future__ import annotations

from pathlib import Path

import pytest
import swallowed

SWALLOWING = [
    ("an empty handler", "try:\n    run()\nexcept ValueError:\n    pass\n"),
    ("an ellipsis", "try:\n    run()\nexcept Exception:\n    ...\n"),
    ("a bare except that continues", "for x in y:\n    try:\n        run()\n    except:\n        continue\n"),
    (
        "a parse fallback to None",
        "def f(t):\n    try:\n        return int(t)\n    except ValueError:\n        return None\n",
    ),
    ("a bound error never read", "try:\n    run()\nexcept OSError as error:\n    log('failed')\n"),
    ("a bound error only assigned", "try:\n    run()\nexcept OSError as error:\n    last = error\n"),
    ("contextlib.suppress", "with contextlib.suppress(OSError):\n    run()\n"),
    ("suppress imported by name", "with suppress(OSError):\n    run()\n"),
]
HANDING_ON = [
    ("a bare raise", "try:\n    run()\nexcept ValueError:\n    cleanup()\n    raise\n"),
    ("a new error from it", "try:\n    run()\nexcept KeyError as error:\n    raise Missing(str(error)) from error\n"),
    ("a report", "try:\n    run()\nexcept Exception as error:\n    reporter.report(error, {'where': 'x'})\n"),
    (
        "a failure result",
        "def f():\n    try:\n        run()\n    except OSError as error:\n        return Failed(error)\n",
    ),
    ("an answer that carries it", "try:\n    run()\nexcept ValueError as error:\n    answer(400, str(error))\n"),
    ("a keyword argument", "try:\n    run()\nexcept ValueError as error:\n    answer(reason=error)\n"),
    ("a yield", "def f():\n    try:\n        run()\n    except OSError as error:\n        yield error\n"),
]


@pytest.mark.parametrize(("what", "code"), SWALLOWING, ids=[w for w, _ in SWALLOWING])
def test_a_handler_that_drops_the_error_is_found(what: str, code: str) -> None:
    found = swallowed.source_findings("a.py", code)
    assert len(found) == 1, what
    assert "swallows the error" in found[0]


@pytest.mark.parametrize(("what", "code"), HANDING_ON, ids=[w for w, _ in HANDING_ON])
def test_a_handler_that_hands_the_error_on_passes(what: str, code: str) -> None:
    assert swallowed.source_findings("a.py", code) == [], what


def test_the_finding_names_the_line_and_what_was_caught() -> None:
    found = swallowed.source_findings("a.py", "x = 1\ntry:\n    run()\nexcept (A, B):\n    pass\n")
    assert found[0].startswith("a.py:4: `except (A, B)` swallows the error")
    assert swallowed.source_findings("b.py", "try:\n    run()\nexcept:\n    pass\n")[0].startswith(
        "b.py:3: `except everything`"
    )


def test_a_file_that_does_not_parse_is_a_finding_and_other_files_are_skipped(tmp_path: Path) -> None:
    assert swallowed.source_findings("a.py", "def (:\n") == ["a.py:1: does not parse: invalid syntax"]
    (tmp_path / "a.ts").write_text("catch {}", encoding="utf-8")
    assert swallowed.file_findings(tmp_path / "a.ts", "a.ts") == []
    assert swallowed.file_findings(tmp_path / "a.py", "vendor/a.py") == []


def test_main_runs_on_paths_and_on_the_repository(tmp_path: Path) -> None:
    (tmp_path / "bad.py").write_text("try:\n    run()\nexcept E:\n    pass\n", encoding="utf-8")
    assert swallowed.main(["swallowed.py", str(tmp_path / "bad.py")]) == 1
    assert swallowed.main(["swallowed.py"]) == 0
