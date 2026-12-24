# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""English only: no Cyrillic (Russian, Ukrainian or any other) anywhere in the repository.

Code, comments, docstrings, TSDoc, tests, task files, rules and docs are all written in English. Text the product
shows in other languages comes from the design system's own drop (apps/gantt/design-system/), which is the
designer's and is left out. `uv run python scripts/checks/english.py` reads every file git tracks or would track and
fails on any Cyrillic letter (the quality stage `english`).

Detection is by Unicode block, written as code points, so this file holds no Cyrillic itself.
"""

from __future__ import annotations

import sys
from pathlib import Path

from repo import ROOT, scan, text_of

# Cyrillic, Cyrillic Supplement, Cyrillic Extended-A/B/C/D.
BLOCKS: tuple[tuple[int, int], ...] = (
    (0x0400, 0x04FF),
    (0x0500, 0x052F),
    (0x2DE0, 0x2DFF),
    (0xA640, 0xA69F),
    (0x1C80, 0x1C8F),
    (0x1E030, 0x1E08F),
)
EXCLUDED: tuple[str, ...] = ("apps/gantt/design-system/",)


def is_cyrillic(ch: str) -> bool:
    code = ord(ch)
    return any(low <= code <= high for low, high in BLOCKS)


def excluded(relative: str) -> bool:
    return relative.startswith(EXCLUDED)


def findings(path: Path, root: Path = ROOT) -> list[str]:
    relative = path.relative_to(root).as_posix()
    if excluded(relative):
        return []
    text = text_of(path)
    if text is None:
        return []
    return [
        f"{relative}:{row}: {line.strip()[:120]}"
        for row, line in enumerate(text.splitlines(), 1)
        if any(is_cyrillic(ch) for ch in line)
    ]


def check() -> int:
    return scan(findings, "lines with Cyrillic (English only)")


if __name__ == "__main__":
    sys.exit(check())
