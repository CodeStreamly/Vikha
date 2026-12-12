"""A change to a quality configuration that makes a check weaker is refused, every time, named.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`), the port of a hook from
another CodeStreamly repository. It compares the whole file before and after the call and names each weakening that
`config_rules.py` and `config_numbers.py` find: a severity lowered, a strictness switch flipped or removed, a ceiling
raised or a floor lowered (or either removed), an entry added to an ignore / exclude / skip list, a per-file ignore
or a mypy override, a quality stage removed or changed, a hook removed or changed, an entry added to the size
baseline or its number raised.

The files: every file that defines a gate. The ESLint configuration (`apps/gantt/web/lint/**`, every
`eslint.config.*`), `tsconfig*.json`, `pyproject.toml` (Ruff, mypy, import-linter, coverage, mutation floors),
`.coveragerc`, `pytest.ini`, Stryker and Vitest configs, `.jscpd*.json`, `.fallowrc.json`,
`.dependency-cruiser.cjs`, `package.json` (coverage floors, type-coverage), `.prettierignore`, `scripts/quality.sh`,
the size baseline, `.claude/settings.json`, and the checks themselves (`scripts/checks/*.py`: their limits and
floors, such as `FILE_LIMITS` or `MIN_FILES`).

Refused always. The one way through is the owner's: an entry in `.claude/approved-weakenings.json` with the file,
the change exactly as this hook names it, the reason and the date. The owner writes that file by hand; this hook and
`content_guard.py` refuse every Write or Edit to it, and `git_guard.py` every shell command that writes it. Lowering
or removing a baseline entry is never a weakening.

    python scripts/checks/config_guard.py hook
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from fnmatch import fnmatch
from pathlib import Path
from typing import NotRequired, TypedDict

import config_rules as rules
from calls import APPROVALS, file_call, main_of
from config_numbers import flags, numbers
from guarded import main_copy, resolved, same
from parsing import Json, deny
from pydantic import TypeAdapter, ValidationError
from repo import ROOT

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

Detector = Callable[[str, str], list[str]]
BASELINE = "scripts/checks/size-baseline.json"
NAMES = (
    "eslint.config.*",
    "tsconfig*.json",
    "pyproject.toml",
    ".coveragerc",
    "pytest.ini",
    "stryker*.json",
    "stryker*.config.*",
    "vitest.config.*",
    "vitest.workspace.*",
    ".jscpd*.json",
    ".fallowrc.json",
    ".dependency-cruiser.cjs",
    "package.json",
)
SCANNERS = (".jscpd*.json", ".fallowrc.json")


class Approval(TypedDict):
    """One weakening the owner allowed: the file, the change as this hook names it, why, and when."""

    file: str
    change: str
    reason: str
    date: str


class Approvals(TypedDict):
    """The owner's file: the weakenings he allowed and the sha256 of each guard file as he last saw it."""

    note: str
    approved: list[Approval]
    guards: NotRequired[dict[str, str]]


APPROVED = TypeAdapter(Approvals)


def scanner_numbers(before: str, after: str) -> list[str]:
    """`numbers` for a duplicate scanner, where the threshold and the minimum sizes are ceilings."""
    return numbers(before, after, scanner=True)


def added_lines(before: str, after: str) -> list[str]:
    """Each pattern an ignore file gains."""
    old = {line.strip() for line in before.splitlines()}
    new = [line.strip() for line in after.splitlines()]
    return [f"ignores `{line}`" for line in new if line and not line.startswith("#") and line not in old]


def detectors(relative: str) -> list[Detector] | None:
    """The detectors for a guarded file, or None when the file is not a quality configuration (case ignored)."""
    relative = relative.casefold()
    name = relative.rsplit("/", 1)[-1]
    special: dict[str, list[Detector]] = {
        BASELINE: [rules.baseline],
        "scripts/quality.sh": [rules.stages, numbers, rules.cli_flags],
        ".claude/settings.json": [rules.hooks, rules.permissions],
        ".claude/settings.local.json": [rules.hooks, rules.permissions],
        ".prettierignore": [added_lines],
    }
    if relative in special:
        return special[relative]
    if "node_modules" in relative.split("/"):
        return None
    if any(fnmatch(name, pattern) for pattern in SCANNERS):
        return [rules.severity, flags, scanner_numbers, rules.lists]
    if fnmatch(relative, "scripts/checks/*.py"):
        return [numbers]
    if relative.startswith("apps/gantt/web/lint/") or any(fnmatch(name, pattern) for pattern in NAMES):
        return [rules.severity, flags, numbers, rules.lists, rules.contracts, rules.cli_flags]
    return None


def weakenings(relative: str, before: str, after: str) -> list[str]:
    """Every weakening the change makes to one guarded file, each named once."""
    found = [line for detect in detectors(relative) or [] for line in detect(before, after)]
    return list(dict.fromkeys(found, ""))


def approved(root: Path) -> set[tuple[str, str]]:
    """The (file, change) pairs the owner approved; none when the file is missing or malformed."""
    path = root / APPROVALS
    if not path.is_file():
        return set()
    try:
        document = APPROVED.validate_json(path.read_bytes())
    except ValidationError as error:
        print(f"{APPROVALS} is malformed, so nothing in it counts: {error.error_count()} errors", file=sys.stderr)
        return set()
    return {(entry["file"], entry["change"]) for entry in document["approved"]}


def copy_of(event: dict[str, Json], root: Path) -> Path:
    """The copy that holds the written file: the worktree it lies in (`.claude/worktrees/<name>`), else `root`. Its
    approvals file is the owner's as much as the main copy's (`guarded.OWNER_ONLY` covers every worktree's)."""
    tool_input = event.get("tool_input")
    raw = tool_input.get("file_path") if isinstance(tool_input, dict) else None
    path = resolved(raw, root) if isinstance(raw, str) else root
    return next((folder for folder in path.parents if main_copy(folder) != folder), root)


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The deny answer for a weakening the owner has not approved, or for any write to the approvals, else None."""
    call = file_call(event, root)
    if call is None:
        return None
    if same(call.relative, APPROVALS):
        return deny(
            f"{APPROVALS} is the owner's: only he writes it, by hand. Name the weakening and why in your report and "
            "let him decide."
        )
    if not call.before:
        return None
    owners = approved(root) | approved(copy_of(event, root))  # a worktree's approvals are merged with its change
    allowed = {change for file, change in owners if file == call.relative}
    found = [line for line in weakenings(call.relative, call.before, call.after) if line not in allowed]
    if not found:
        return None
    listed = "\n".join(f"  - {line}" for line in found)
    return deny(
        f"This change to {call.relative} makes a quality check weaker:\n{listed}\n"
        "Green bought by weakening a check is the one forbidden outcome (.claude/rules/errors.md). When the check "
        "caught real code, change the code. Only when the check itself is wrong does the owner approve it: he adds "
        f'{{"file": "{call.relative}", "change": "<the line above>", "reason": "...", "date": "YYYY-MM-DD"}} to '
        f"{APPROVALS} by hand. Stop and ask him; do not work around this."
    )


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
