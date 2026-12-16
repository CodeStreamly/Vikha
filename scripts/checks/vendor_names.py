# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Telemetry vendors stay behind the telemetry adapters: their names and SDKs appear nowhere else.

Errors are reported through the ErrorReporter port; the adapters live in `*/infrastructure/telemetry/` and speak
OpenTelemetry (OTLP), so a vendor is only an endpoint in the configuration (`.claude/rules/errors.md`). The quality
stage `vendor-names` fails on, outside those folders:

- a vendor's name: Sentry, Datadog, Honeycomb, New Relic (as a word: `FsEntry` is not one);
- an import of a vendor SDK or of OpenTelemetry: Python `import` / `from` of `opentelemetry*` or `sentry_sdk`, and
  TypeScript or JavaScript imports of `@opentelemetry/*`, `@sentry/*`, `dd-trace`, `newrelic`.

Allowed anywhere else: `Docs/` and `.claude/rules/` (they explain the rule), the manifests and lock files that pin
the SDKs, this file and its test, and code that is not ours (`vendor/`, the design system's drop).

    uv run python scripts/checks/vendor_names.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from repo import ROOT, scan, text_of

NAME = re.compile(r"(?<![A-Za-z])(?:sentry|datadog|honeycomb|new[ _-]?relic)(?![a-z])", re.IGNORECASE)
IMPORT = re.compile(
    r"""^\s*(?:from|import)\s+(?:opentelemetry|sentry_sdk)\b"""
    r"""|(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)["'](?:@opentelemetry/|@sentry/|dd-trace|newrelic)""",
    re.MULTILINE,
)
ALLOWED_PREFIXES = ("Docs/", ".claude/rules/")
ALLOWED_FILES = frozenset(
    {
        "pyproject.toml",
        "package.json",
        "pnpm-workspace.yaml",
        "uv.lock",
        "pnpm-lock.yaml",
        "scripts/checks/vendor_names.py",
        "scripts/checks/tests/test_vendor_names.py",
    }
)
NOT_OURS = frozenset({"vendor", "design-system", "node_modules"})


def allowed(relative: str) -> bool:
    """May this file name the vendors and import their SDKs?"""
    parts = relative.split("/")
    if relative.startswith(ALLOWED_PREFIXES) or relative in ALLOWED_FILES or parts[-1] in ALLOWED_FILES:
        return True
    in_telemetry = any(parts[i : i + 2] == ["infrastructure", "telemetry"] for i in range(len(parts) - 1))
    return in_telemetry or bool(NOT_OURS & set(parts[:-1]))


def text_findings(relative: str, text: str) -> list[str]:
    """Each line of a file outside the telemetry adapters that names a vendor or imports a telemetry SDK."""
    if allowed(relative):
        return []
    found: list[str] = []
    for row, line in enumerate(text.splitlines(), 1):
        if NAME.search(line) or IMPORT.search(line):
            found.append(f"{relative}:{row}: {line.strip()[:120]}")
    return found


def findings(path: Path, root: Path = ROOT) -> list[str]:
    """The findings of one file of the repository."""
    text = text_of(path)
    return text_findings(path.relative_to(root).as_posix(), text) if text is not None else []


def main() -> int:
    return scan(findings, "lines naming a telemetry vendor or SDK outside */infrastructure/telemetry/")


if __name__ == "__main__":
    sys.exit(main())
