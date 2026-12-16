# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Did jscpd read every file its config covers? A clean duplicate scan proves nothing about a file it dropped.

jscpd leaves a file out of a scan without a word: one over its size limit, one whose format it does not detect, one
a path or ignore rule drops by mistake; the scan then reports zero clones over less code than it should. This check
runs jscpd once more with the same config and a minimum of one token and one line (the real scan skips, on purpose,
files too small to hold a clone), and compares the number of files it analyzed, per format, with the files the
config should cover: every file git tracks or would add (`git ls-files --cached --others --exclude-standard`, the
same .gitignore jscpd reads) under the config's `path`, of one of its `format`s, matching none of its `ignore`
globs, and not empty. Any difference fails, naming the expected files.

    uv run python scripts/checks/jscpd_files.py .jscpd.code.json      (from the repository root)
"""

from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path
from typing import TypedDict

from pydantic import TypeAdapter
from repo import ROOT, report

# The file extensions of each jscpd format this repository scans (jscpd --list names the formats).
EXTENSIONS: dict[str, tuple[str, ...]] = {
    "python": (".py", ".pyi", ".pyw"),
    "typescript": (".ts", ".mts", ".cts"),
    "tsx": (".tsx",),
    "javascript": (".js", ".mjs", ".cjs"),
    "jsx": (".jsx",),
}


class Config(TypedDict):
    path: list[str]
    format: list[str]
    ignore: list[str]


class FormatStats(TypedDict):
    sources: int


class Statistics(TypedDict):
    formats: dict[str, FormatStats]


class Report(TypedDict):
    statistics: Statistics


CONFIG = TypeAdapter(Config)
REPORT = TypeAdapter(Report)


def glob_regex(pattern: str) -> re.Pattern[str]:
    """A jscpd ignore glob as a regex over a path relative to the root: `**/` any folders, `*` within a name."""
    out = ""
    i = 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out += "(?:.*/)?"
            i += 3
        elif pattern.startswith("**", i):
            out += ".*"
            i += 2
        elif pattern[i] == "*":
            out += "[^/]*"
            i += 1
        elif pattern[i] == "?":
            out += "[^/]"
            i += 1
        else:
            out += re.escape(pattern[i])
            i += 1
    return re.compile(out + "$")


def format_of(path: str, formats: list[str]) -> str | None:
    """The config's format a file belongs to, by its extension; None when it is not scanned."""
    return next((f for f in formats if path.endswith(EXTENSIONS.get(f, ()))), None)


def expected(config: Config, files: list[str], root: Path) -> dict[str, list[str]]:
    """The files of each format the config covers, out of `files` (paths relative to `root`)."""
    roots = [p.rstrip("/") + "/" for p in config["path"]]
    out: dict[str, list[str]] = {}
    for path in sorted(files):
        if not any(path.startswith(r) for r in roots):
            continue
        if any(glob_regex(g).match(path) for g in config["ignore"]):
            continue
        fmt = format_of(path, config["format"])
        full = root / path
        if fmt is None or not full.is_file() or not full.read_text(errors="replace").strip():
            continue
        out.setdefault(fmt, []).append(path)
    return out


def differences(want: dict[str, list[str]], scanned: Counter[str]) -> list[str]:
    """One line per format whose count jscpd analyzed differs from the files the config covers."""
    out: list[str] = []
    for fmt in sorted(set(want) | set(scanned)):
        files = want.get(fmt, [])
        if scanned[fmt] != len(files):
            listed = "".join(f"\n    {f}" for f in files)
            out.append(f"{fmt}: jscpd analyzed {scanned[fmt]} files, the config covers {len(files)}:{listed}")
    return out


def git_files(root: Path) -> list[str]:
    """Every file git tracks or would add, as jscpd sees the tree with .gitignore applied."""
    done = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],  # noqa: S607 - git from PATH
        cwd=root,
        capture_output=True,
        check=True,
    )
    return sorted({p for p in done.stdout.decode().split("\0") if p})


def scanned(config_path: Path, root: Path) -> Counter[str]:
    """How many files jscpd analyzes per format with the config, every file however small."""
    with tempfile.TemporaryDirectory() as out:
        subprocess.run(  # noqa: S603 - pnpm with fixed arguments
            [  # noqa: S607 - pnpm from PATH
                "pnpm",
                "exec",
                "jscpd",
                "--config",
                str(config_path),
                "--min-tokens",
                "1",
                "--min-lines",
                "1",
                "--exit-code",
                "0",
                "--threshold",
                "100",
                "--reporters",
                "json",
                "--output",
                out,
                "--silent",
            ],
            cwd=root,
            capture_output=True,
            check=True,
        )
        stats = REPORT.validate_json((Path(out) / "jscpd-report.json").read_bytes())
    return Counter({fmt: s["sources"] for fmt, s in stats["statistics"]["formats"].items()})


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    config_path = ROOT / argv[0]
    config = CONFIG.validate_json(config_path.read_bytes())
    want = expected(config, git_files(ROOT), ROOT)
    found = differences(want, scanned(config_path, ROOT))
    total = sum(len(f) for f in want.values())
    summary = (
        f"{argv[0]}: {len(found)} formats differ"
        if found
        else f"{argv[0]}: jscpd analyzed {total} files, as the config covers"
    )
    return report(found, summary)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
