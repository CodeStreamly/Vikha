# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Security hole: file it as a private draft repository security advisory, the one advisory call an agent makes.

Vikha's repository is public, so a hole not fixed yet is never told in a public issue (`SECURITY.md`): its details go
into a draft advisory, private to the repository's administrators, and the board's issue says only where it is. This
creates the draft and nothing else: it cannot publish, edit, close or delete an advisory, and it fails when GitHub
answers with anything but a draft. The owner publishes it once the fix is released. Runs outside Claude Code's
sandbox (`.claude/settings.json` → `sandbox.excludedCommands`), in this exact form, from the repository's root:

    .venv/bin/python scripts/checks/advisory_draft.py <file>

The file: `# <summary>` on the first line, `severity: low|medium|high|critical` on the second, the description after.
"""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

from parsing import Unparsed, parse_json

type Sender = Callable[[list[str], str], subprocess.CompletedProcess[str]]

ENDPOINT = "repos/CodeStreamly/Vikha/security-advisories"
USAGE = "usage: .venv/bin/python scripts/checks/advisory_draft.py <file>"
SEVERITIES = ("low", "medium", "high", "critical")


def request(text: str) -> dict[str, object] | str:
    """The draft's body read from the file's text, or why the text is out of shape."""
    lines = text.split("\n")
    summary = lines[0].removeprefix("# ").strip() if lines[0].startswith("# ") else ""
    if not summary:
        return "its first line is `# <summary>`"
    severity = lines[1].removeprefix("severity:").strip() if len(lines) > 1 else ""
    if not lines[1:] or not lines[1].startswith("severity:") or severity not in SEVERITIES:
        return "its second line is `severity: low|medium|high|critical`"
    description = "\n".join(lines[2:]).strip()
    if not description:
        return "a description follows the severity"
    return {
        "summary": summary,
        "description": description,
        "severity": severity,
        "vulnerabilities": [{"package": {"ecosystem": "other", "name": "vikha"}}],
    }


def drafted(out: str) -> tuple[str, str, object] | None:
    """The advisory GitHub answered with: its id, its address and its state; None when the answer names none."""
    answer = parse_json(out)
    if isinstance(answer, Unparsed) or not isinstance(answer, dict):
        return None
    ghsa, url = answer.get("ghsa_id"), answer.get("html_url")
    if not isinstance(ghsa, str) or not isinstance(url, str):
        return None
    return ghsa, url, answer.get("state")


def draft(path: Path, gh: Sender) -> int:
    """Create the draft advisory the file describes; exit 1 when the file, GitHub or its answer says no."""
    if not path.is_file():
        print(f"advisory: no file at {path}", file=sys.stderr)
        return 1
    body = request(path.read_text(encoding="utf-8"))
    if isinstance(body, str):
        print(f"advisory: {body}", file=sys.stderr)
        return 1
    sent = gh(["api", "--method", "POST", ENDPOINT, "--input", "-"], json.dumps(body))
    if sent.returncode != 0:
        print(f"advisory: GitHub refused the draft: {sent.stderr.strip()}", file=sys.stderr)
        return 1
    made = drafted(sent.stdout)
    if made is None:
        print("advisory: GitHub's answer names no draft advisory", file=sys.stderr)
        return 1
    ghsa, url, state = made
    if state != "draft":
        print(f"advisory: GitHub made {ghsa} {state}, not a draft: {url}", file=sys.stderr)
        return 1
    print(f"Draft advisory {ghsa}, private until the owner publishes it: {url}")
    return 0


def send(args: list[str], given: str) -> subprocess.CompletedProcess[str]:
    """`gh` run with the body on its standard input."""
    return subprocess.run(["gh", *args], input=given, capture_output=True, check=False, text=True, timeout=60)  # noqa: S603, S607


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(USAGE, file=sys.stderr)
        return 2
    return draft(Path(argv[0]), send)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
