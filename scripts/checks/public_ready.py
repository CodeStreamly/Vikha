# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Is the repository ready to be made public? Run it before switching the repository's visibility on GitHub.

It reads every commit git holds (`git log -p --all`) and every file git tracks or would track, and fails on:
- a word from the private list: company, client and people names, ids of one company's setup. The list lives
  OUTSIDE the repository (it would name what it hides), in the file VIKHA_PRIVATE_WORDS points at, one word per
  line, `#` starts a comment; matched as a whole word, case-insensitive;
- a secret by its shape: private keys, Atlassian, GitHub, Slack, OpenAI, Google and AWS tokens;
- a tracked .env or .secrets file.
A history that holds a finding is not fixed by a new commit: the repository goes public as one fresh commit
(Docs/Going-public.md). Run from the repository root:
    VIKHA_PRIVATE_WORDS=/path/to/private-words.txt uv run python scripts/checks/public_ready.py
Not a stage of every quality run: until the design system drops the old names it fails by design
(scripts/quality.sh public-ready runs it on demand).
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

from repo import ROOT, report

SECRET_SHAPES = {
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    "Atlassian API token": r"\bATATT[A-Za-z0-9_\-=]{20,}",
    "GitHub token": r"\bgh[pousr]_[A-Za-z0-9]{30,}",
    "Slack token": r"\bxox[abprs]-[A-Za-z0-9-]{10,}",
    "OpenAI key": r"\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}",
    "Google API key": r"\bAIza[0-9A-Za-z_\-]{35}",
    "AWS access key": r"\bAKIA[0-9A-Z]{16}\b",
}
SECRET_FILES = re.compile(r"(^|/)(\.env|\.secrets/.*)$")


def private_words() -> list[str]:
    path = os.environ.get("VIKHA_PRIVATE_WORDS")
    if not path:
        msg = "Set VIKHA_PRIVATE_WORDS to the private list of words (kept outside the repository)"
        raise SystemExit(msg)
    lines = Path(path).read_text(encoding="utf-8").splitlines()
    return [w.strip() for w in lines if w.strip() and not w.strip().startswith("#")]


def git(*args: str) -> str:
    return subprocess.run(  # noqa: S603 - git, fixed arguments
        ["git", *args],  # noqa: S607 - git from PATH
        cwd=ROOT,
        capture_output=True,
        check=True,
        text=True,
        errors="replace",
    ).stdout


def patterns(words: list[str]) -> dict[str, re.Pattern[str]]:
    found = {f"private word «{w}»": re.compile(rf"(?<!\w){re.escape(w)}(?!\w)", re.IGNORECASE) for w in words}
    return found | {name: re.compile(shape) for name, shape in SECRET_SHAPES.items()}


def scan(where: str, text: str, checks: dict[str, re.Pattern[str]]) -> list[str]:
    counts = {name: sum(1 for _ in rx.finditer(text)) for name, rx in checks.items()}
    return [f"{where}: {name} ({n}x)" for name, n in counts.items() if n]


def main() -> int:
    checks = patterns(private_words())
    found: list[str] = []
    files = [f for f in git("ls-files", "-co", "--exclude-standard").splitlines() if f]
    found += [f"tracked secret file: {f}" for f in git("ls-files").splitlines() if SECRET_FILES.search(f)]
    for name in files:
        path = ROOT / name
        if path.is_file():
            found += scan(name, path.read_text(encoding="utf-8", errors="replace"), checks)
    for commit in git("rev-list", "--all").split():
        found += scan(f"commit {commit[:9]}", git("show", "--format=%B", commit), checks)
    commits = len(git("rev-list", "--all").split())
    return report(found, f"{len(files)} files, {commits} commits: {len(found)} findings before going public")


if __name__ == "__main__":
    sys.exit(main())
