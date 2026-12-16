# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every source file we own names its licence in SPDX lines at its top, so a file read alone says what it is under.

The REUSE convention (reuse.software, spec 3.3): a comment header with an `SPDX-FileCopyrightText` line (a year, then
the holder) and an `SPDX-License-Identifier` line, in the file's own comment syntax, after a shebang if it has one.
The open core is `AGPL-3.0-only`; a file under `ee/` is `LicenseRef-Vikha-Commercial` (`ee/LICENSE.md`). Python,
shell (git's hooks in `.githooks/` too), SQL, TypeScript and JavaScript are read; the designer's drop and vendored
code are not ours and are left out. Ruff's CPY001 holds the Python files too.

    uv run python scripts/checks/licence_headers.py          the stage `licence-headers`
    uv run python scripts/checks/licence_headers.py write    add the lines to every file that lacks them
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from repo import ROOT, report, repository_files, text_of

HOLDER = "2026 Ievgen Chugunov, doing business as CodeStreamly"
OPEN_CORE, COMMERCIAL = "AGPL-3.0-only", "LicenseRef-Vikha-Commercial"
PREFIX = {".py": "#", ".sh": "#", ".sql": "--"} | dict.fromkeys(
    (".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"), "//"
)
NOT_OURS = ("apps/gantt/design-system/", "apps/gantt/web/vendor/", "plugins/vikha-time/vendor/")
COPYRIGHT = re.compile(r"SPDX-FileCopyrightText: \d{4}")
LICENCE = re.compile(r"SPDX-License-Identifier: (\S+)")


def licence_of(relative: str) -> str:
    """The licence a file is under: the commercial one in ee/, the open core's elsewhere."""
    return COMMERCIAL if relative.startswith("ee/") else OPEN_CORE


def header(lines: list[str], prefix: str) -> list[str]:
    """The comment lines a file opens with, after its shebang, without their comment marker."""
    body = lines[1:] if lines and lines[0].startswith("#!") else lines
    found = []
    for line in body:
        if not line.startswith(prefix):
            break
        found.append(line[len(prefix) :].strip())
    return found


def problem(relative: str, lines: list[str], prefix: str) -> str | None:
    """What is wrong with a file's licence lines, or None."""
    opening = header(lines, prefix)
    licences = [match.group(1) for line in opening if (match := LICENCE.match(line))]
    if not licences and not any(COPYRIGHT.match(line) for line in opening):
        return "no SPDX licence lines at its top"
    if not any(COPYRIGHT.match(line) for line in opening):
        return "no SPDX-FileCopyrightText line with a year at its top"
    expected = licence_of(relative)
    if licences != [expected]:
        return f"names {' and '.join(licences) or 'no licence'}, not {expected}"
    return None


def covered(relative: str) -> str | None:
    """The comment marker of a source file we own, or None for a file the stage leaves alone."""
    if relative.startswith(NOT_OURS):
        return None
    return "#" if relative.startswith(".githooks/") else PREFIX.get(Path(relative).suffix)


def findings(path: Path, root: Path = ROOT) -> list[str]:
    """The file's licence problem, as a finding, when it is ours and has one."""
    relative = path.relative_to(root).as_posix()
    prefix = covered(relative)
    text = text_of(path) if prefix else None
    if prefix is None or text is None:
        return []
    found = problem(relative, text.splitlines(), prefix)
    return [] if found is None else [f"{relative}: {found} (licence_headers.py write adds them)"]


def add(path: Path, root: Path = ROOT) -> bool:
    """Add the licence lines to a file that has none at its top; whether the file changed."""
    relative = path.relative_to(root).as_posix()
    prefix = covered(relative)
    text = text_of(path) if prefix else None
    if prefix is None or text is None or any("SPDX-" in line for line in header(text.splitlines(), prefix)):
        return False
    lines = text.splitlines(keepends=True)
    keep = 1 if lines and lines[0].startswith("#!") else 0
    block = f"{prefix} SPDX-FileCopyrightText: {HOLDER}\n{prefix} SPDX-License-Identifier: {licence_of(relative)}\n"
    path.write_text("".join(lines[:keep]) + block + "".join(lines[keep:]), encoding="utf-8")
    return True


def main(argv: list[str], root: Path = ROOT) -> int:
    """The stage, or `write`."""
    files = repository_files()
    if argv[1:] == ["write"]:
        changed = sum(add(path, root) for path in files)
        return report([], f"licence lines added to {changed} files")
    found = [line for path in files for line in findings(path, root)]
    return report(found, f"{len(files)} files, {len(found)} without their licence lines")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
