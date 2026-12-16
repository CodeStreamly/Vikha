# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every package the catalogs pin has a research record in Docs/Stack.md, so a new dependency waits for its research.

`AGENTS.md` → "A technical decision is researched, then recorded". The catalogs are the only place a version lives
(`scripts/checks/catalog.py`): pnpm-workspace.yaml `catalog:` and the root pyproject.toml `[tool.uv]
constraint-dependencies`. Each pinned package needs one row in `Docs/Stack.md` → `## Dependencies (read YYYY-MM-DD)`:
the package in a code span, what it does for us, what it was weighed against, whether it is alive (its latest
release and date, how often it releases, open issues, advisories at the pinned version), and its licence. A row of a
package nothing pins is stale and refused too. The quality stage `dependencies` runs it; an agent's `pnpm add` or
`uv add` is refused at the gate, and so is a person's.
Run from the repository root: `uv run python scripts/checks/dependencies.py`.
"""

from __future__ import annotations

import re
import sys

from parsing import group
from repo import ROOT, report

CATALOG_LINE = re.compile(r'^  "?([@\w./-]+)"?: \S+$')
PIN = re.compile(r'^\s*"([A-Za-z0-9][A-Za-z0-9._-]*)==[^"]+",?$')
SECTION = re.compile(r"^## Dependencies \(read \d{4}-\d{2}-\d{2}\)$", re.MULTILINE)
RECORD = re.compile(r"^\|\s*`([^`]+)`\s*\|(.*)$")  # a table row, however Prettier aligns its columns
PARTS = ("what it does for us", "what it was weighed against", "whether it is alive", "its licence")
WHERE = "Docs/Stack.md → Dependencies"
ALIVE, HELD = 2, 4  # the cells after the name: the alive one, and the one that says what holds an older pin
BEHIND = "latest "  # how the alive cell names a newer release than the pinned one


def pinned(workspace: str, pyproject: str) -> list[str]:
    """The packages both catalogs pin, Python names normalised as PyPI does, sorted."""
    lines = workspace.splitlines()
    start = lines.index("catalog:") + 1
    end = lines.index("", start)
    node = [group(m) for line in lines[start:end] if (m := CATALOG_LINE.match(line))]
    python = [re.sub(r"[-_.]+", "-", group(m)).lower() for line in pyproject.splitlines() if (m := PIN.match(line))]
    return sorted(node + python)


def recorded(stack: str) -> dict[str, list[list[str]]]:
    """Each package's rows in the Dependencies section, each row as its cells after the name."""
    found = re.search(r"^## Dependencies\b.*$", stack, re.MULTILINE)
    if found is None:
        return {}
    body = stack[found.end() :].split("\n## ", 1)[0]
    out: dict[str, list[list[str]]] = {}
    for line in body.splitlines():
        if match := RECORD.match(line):
            cells = [cell.strip() for cell in group(match, 2).rstrip().removesuffix("|").split("|")]
            out.setdefault(group(match), []).append(cells)
    return out


def problems(names: list[str], records: dict[str, list[list[str]]]) -> list[str]:
    """A pinned package with no record, a record pinned by nothing, a double record, or a record with an empty part."""
    out: list[str] = []
    for name in names:
        rows = records.get(name, [])
        if not rows:
            out.append(f"{name}: no research record in {WHERE} ({', '.join(PARTS)}, read on a date)")
        elif len(rows) > 1:
            out.append(f"{name}: recorded {len(rows)} times in {WHERE}")
        else:
            cells = rows[0] + [""] * (len(PARTS) + 1)
            out += [
                f"{name}: the record in {WHERE} does not say {part}"
                for part, cell in zip(PARTS, cells, strict=False)
                if not cell
            ]
            if BEHIND in cells[ALIVE] and not cells[HELD]:
                out.append(f"{name}: pinned below its latest, and the record in {WHERE} does not say what holds it")
    out += [f"{name}: recorded in {WHERE}, but no catalog pins it" for name in sorted(set(records) - set(names))]
    return out


def section_problems(stack: str) -> list[str]:
    """The section must carry the day its records were researched."""
    if SECTION.search(stack):
        return []
    return ["Docs/Stack.md: the section is `## Dependencies (read YYYY-MM-DD)`, the day the records were researched"]


def main() -> int:
    stack = (ROOT / "Docs" / "Stack.md").read_text()
    names = pinned((ROOT / "pnpm-workspace.yaml").read_text(), (ROOT / "pyproject.toml").read_text())
    found = section_problems(stack) + problems(names, recorded(stack))
    return report(found, f"{len(names)} pinned packages, {len(found)} without a full research record")


if __name__ == "__main__":
    sys.exit(main())
