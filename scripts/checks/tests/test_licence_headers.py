# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every source file names its licence: the SPDX lines open it, in its own comment syntax, after a shebang."""

from __future__ import annotations

from pathlib import Path

import licence_headers
import pytest
from gitrepo import write_file

HOLDER = "SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly"
AGPL, COMMERCIAL = "SPDX-License-Identifier: AGPL-3.0-only", "SPDX-License-Identifier: LicenseRef-Vikha-Commercial"

PASSING = [
    ("scripts/a.py", f'# {HOLDER}\n# {AGPL}\n"""Doc."""\n'),
    ("scripts/a.sh", f"#!/usr/bin/env bash\n# {HOLDER}\n# {AGPL}\nset -eu\n"),
    ("apps/x/0001_a.sql", f"-- {HOLDER}\n-- {AGPL}\nSELECT 1;\n"),
    ("apps/x/a.ts", f"// SPDX-FileCopyrightText: 2026 Dana Lee\n// {HOLDER}\n// {AGPL}\n"),
    ("bin/run.mjs", f"#!/usr/bin/env node\n// {HOLDER}\n// {AGPL}\nconsole.log(1);\n"),
    ("ee/billing/seats.ts", f"// {HOLDER}\n// {COMMERCIAL}\n"),
    ("apps/gantt/design-system/bundle.js", "var a = 1;\n"),
    ("apps/gantt/web/vendor/echarts.mjs", "var a = 1;\n"),
    ("README.md", "# Vikha\n"),
]

FAILING = [
    ("apps/x/a.ts", "/** Doc. */\nexport const a = 1;\n", "no SPDX licence lines at its top"),
    ("scripts/a.sh", f"#!/usr/bin/env bash\nset -eu\n# {AGPL}\n", "no SPDX licence lines at its top"),
    ("apps/x/a.sql", f"-- {AGPL}\nSELECT 1;\n", "no SPDX-FileCopyrightText line with a year at its top"),
    ("apps/x/b.ts", f"// {HOLDER}\n// SPDX-License-Identifier: MIT\n", "names MIT, not AGPL-3.0-only"),
    ("ee/a.py", f"# {HOLDER}\n# {AGPL}\n", "names AGPL-3.0-only, not LicenseRef-Vikha-Commercial"),
]

ADDED = [
    ("a.py", '"""Doc."""\n', f'# {HOLDER}\n# {AGPL}\n"""Doc."""\n'),
    ("a.sh", "#!/bin/sh\nexit 0\n", f"#!/bin/sh\n# {HOLDER}\n# {AGPL}\nexit 0\n"),
    ("b.sh", "#!/bin/sh\n# Runs.\n", f"#!/bin/sh\n# {HOLDER}\n# {AGPL}\n# Runs.\n"),
    (".githooks/pre-push", "#!/bin/sh\nexit 0\n", f"#!/bin/sh\n# {HOLDER}\n# {AGPL}\nexit 0\n"),
    ("a.sql", "SELECT 1;\n", f"-- {HOLDER}\n-- {AGPL}\nSELECT 1;\n"),
    ("ee/a.ts", "export {};\n", f"// {HOLDER}\n// {COMMERCIAL}\nexport {{}};\n"),
]


def test_a_file_that_names_its_licence_or_is_not_ours_passes(tmp_path: Path) -> None:
    files = [write_file(tmp_path, name, text) for name, text in PASSING]
    assert [line for path in files for line in licence_headers.findings(path, tmp_path)] == []


@pytest.mark.parametrize("case", FAILING)
def test_a_file_without_its_licence_lines_fails(tmp_path: Path, case: tuple[str, str, str]) -> None:
    name, text, why = case
    found = licence_headers.findings(write_file(tmp_path, name, text), tmp_path)
    assert found == [f"{name}: {why} (licence_headers.py write adds them)"]


@pytest.mark.parametrize("case", ADDED)
def test_write_adds_the_lines_once(tmp_path: Path, case: tuple[str, str, str]) -> None:
    name, text, expected = case
    path = write_file(tmp_path, name, text)
    assert licence_headers.add(path, tmp_path) is True
    assert path.read_text() == expected
    assert licence_headers.add(path, tmp_path) is False
    assert path.read_text() == expected


def test_the_repository_names_its_licences() -> None:
    assert licence_headers.main([]) == 0
