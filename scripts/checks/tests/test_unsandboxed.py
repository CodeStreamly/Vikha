# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which scripts run outside the sandbox and which edits ask first, read from the shared and the local settings."""

from __future__ import annotations

from pathlib import Path

import pytest
from gitrepo import write_file
from unsandboxed import unsandboxed

SHARED = """{"permissions": {"ask": ["Edit(/a.py)"], "deny": ["Edit(/no.py)"]},
 "sandbox": {"excludedCommands": ["python scripts/checks/pull.py"]}}"""

# the local file's text (none: no such file), then the scripts and the rules that ask
CASES = {
    "only the shared file": (None, (["pull"], ["Edit(/a.py)"])),
    "both files": (
        '{"permissions": {"ask": ["Edit(/b.py)"]}, "sandbox": {"excludedCommands": ["python scripts/checks/try.py"]}}',
        (["pull", "try"], ["Edit(/a.py)", "Edit(/b.py)"]),
    ),
    "a local file with no sandbox key": (
        '{"permissions": {"ask": ["Edit(/b.py)"]}}',
        (["pull"], ["Edit(/a.py)", "Edit(/b.py)"]),
    ),
    "a local file with no permissions key": (
        '{"sandbox": {"excludedCommands": ["python scripts/checks/try.py"]}}',
        (["pull", "try"], ["Edit(/a.py)"]),
    ),
    "a local file with both keys empty": ('{"permissions": {}, "sandbox": {}}', (["pull"], ["Edit(/a.py)"])),
    "a local file with neither key": ('{"env": {"A": "1"}}', (["pull"], ["Edit(/a.py)"])),
    "a command that names no script of ours": (
        '{"sandbox": {"excludedCommands": ["git fetch", "bash scripts/quality.sh *", "python other/try.py"]}}',
        (["pull"], ["Edit(/a.py)"]),
    ),
    "a script with arguments after it": (
        '{"sandbox": {"excludedCommands": [".venv/bin/python scripts/checks/try_in_copy.py /some/folder *"]}}',
        (["pull", "try_in_copy"], ["Edit(/a.py)"]),
    ),
    "the same script and rule in both files": (SHARED, (["pull"], ["Edit(/a.py)"])),
}


@pytest.mark.parametrize(("local", "expected"), CASES.values(), ids=CASES.keys())
def test_what_the_two_files_say_together(
    local: str | None, expected: tuple[list[str], list[str]], tmp_path: Path
) -> None:
    shared = write_file(tmp_path, "settings.json", SHARED)
    if local is not None:
        write_file(tmp_path, "settings.local.json", local)
    found = unsandboxed(shared, tmp_path / "settings.local.json")
    assert (sorted(found.scripts), sorted(found.ask)) == expected


def test_a_missing_shared_file_is_an_error(tmp_path: Path) -> None:
    local = write_file(tmp_path, "settings.local.json", SHARED)
    with pytest.raises(FileNotFoundError, match=r"settings\.json"):
        unsandboxed(tmp_path / "settings.json", local)
