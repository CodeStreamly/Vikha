# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One reader of an env file for every script (#683): `env_value` of scripts/backups.sh reads a line as Compose does.

The forms are those of Docker Compose's page on the `.env` file's syntax; a leading `export` and the last of two lines
winning are its parser's own.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from repo import ROOT

LIBRARY = ROOT / "scripts/backups.sh"


def value_of(path: Path) -> str:
    """What `env_value KEY` prints for the file, in the strict shell its callers run."""
    script = 'set -euo pipefail; source "$1"; env_value KEY "$2"'
    call = ["bash", "-c", script, "_", str(LIBRARY), str(path)]
    return subprocess.run(call, check=True, capture_output=True).stdout.decode().removesuffix("\n")


FORMS = {
    "KEY=value": "value",
    "KEY=": "",
    "KEY=/a folder/it's=here:1": "/a folder/it's=here:1",
    "  KEY=value": "value",
    "KEY = value  ": "value",
    "KEY: value": "value",
    "export KEY=value": "value",
    "KEY=value\r": "value",
    "KEY='value'\r": "value",
    'KEY="value"': "value",
    "KEY='value' ": "value",
    "KEY=value # comment": "value",
    "KEY=value# not a comment": "value# not a comment",
    'KEY="value" # comment': "value",
    'KEY="value # not a comment"': "value # not a comment",
    "KEY=old\nKEY=value": "value",
    "KEY=value\nOTHER=1\nMY_KEY=2\nKEY_TOO=3": "value",
    "# KEY=value": "",
    "OTHER=1": "",
}


@pytest.mark.parametrize(("text", "value"), FORMS.items(), ids=[repr(text) for text in FORMS])
def test_a_line_is_read_as_compose_reads_it(tmp_path: Path, text: str, value: str) -> None:
    (tmp_path / "env").write_bytes(f"{text}\n".encode())
    assert value_of(tmp_path / "env") == value


def test_a_comment_alone_after_the_sign_names_nothing_to_this_reader(tmp_path: Path) -> None:
    # Not checked against Compose, whose page does not say how it reads this one.
    (tmp_path / "env").write_text("KEY= # comment\n")
    assert value_of(tmp_path / "env") == ""


def test_a_file_that_is_not_there_holds_no_value(tmp_path: Path) -> None:
    assert value_of(tmp_path / "env") == ""
