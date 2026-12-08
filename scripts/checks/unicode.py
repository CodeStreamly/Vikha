"""No invisible or direction-changing Unicode in the repository.

Bidirectional controls can make code read differently from how it runs ("Trojan Source"), and zero-width
characters hide differences a reviewer cannot see. The check reads every file git tracks or would track and
fails on any of them. Run from the repository root: `uv run python scripts/checks/unicode.py`.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from repo import ROOT, report

NAMED = {
    0x200B: "zero-width space",
    0x200C: "zero-width non-joiner",
    0x200D: "zero-width joiner",
    0x2060: "word joiner",
    0xFEFF: "byte order mark",
    0x00AD: "soft hyphen",
}
BIDI: tuple[int, ...] = (*range(0x202A, 0x202F), *range(0x2066, 0x206A), 0x200E, 0x200F, 0x061C)
# Written as code points, so this file itself holds none of the characters it looks for.
FORBIDDEN = {chr(c): "bidirectional control" for c in BIDI} | {chr(c): name for c, name in NAMED.items()}
MIN_FILES = 50  # fewer means the file list is wrong, not that the repository is clean


def repository_files() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "-co", "--exclude-standard", "-z"],  # noqa: S607 - git from PATH, fixed arguments
        cwd=ROOT,
        capture_output=True,
        check=True,
    ).stdout
    return [ROOT / name for name in out.decode().split("\0") if name]


def findings(path: Path) -> list[str]:
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
        return []  # binary files, submodules and files deleted since `git ls-files`
    return [
        f"{path.relative_to(ROOT)}:{row}:{col} U+{ord(ch):04X} {FORBIDDEN[ch]}"
        for row, line in enumerate(text.splitlines(), 1)
        for col, ch in enumerate(line, 1)
        if ch in FORBIDDEN
    ]


def main() -> int:
    files = repository_files()
    if len(files) < MIN_FILES:
        print(f"Only {len(files)} files listed: the check reads the wrong tree", file=sys.stderr)
        return 1
    found = [line for f in files for line in findings(f)]
    return report(found, f"{len(files)} files, {len(found)} invisible or direction-changing characters")


if __name__ == "__main__":
    sys.exit(main())
