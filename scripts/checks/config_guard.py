"""A change to a quality configuration that makes a check weaker is refused once per file per session, named.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`), the port of a hook from
another CodeStreamly repository. It compares the whole file before and after the call and names each weakening that
`config_rules.py` finds: a severity lowered, a strictness flag flipped or removed, a ceiling raised or a floor
lowered, an entry added to an ignore / exclude / skip list or a per-file ignore, a quality stage removed or changed,
a hook removed, an entry added to the size baseline or its number raised.

The files: the ESLint configuration (`apps/gantt/web/lint/**`, any `eslint.config.*`), `tsconfig*.json`,
`pyproject.toml` (Ruff, mypy, import-linter, coverage, mutation floors), `.coveragerc`, `pytest.ini`, Stryker and
Vitest configs, `.jscpd*.json`, `.fallowrc.json`, `.dependency-cruiser.cjs`, `package.json` (the coverage floors of
the test scripts), `.prettierignore`, `scripts/quality.sh`, the size baseline and `.claude/settings.json`.

Refused once, not always: a weakening is sometimes right (a rule replaced by a stricter one, a generated folder that
must not be linted). The refusal makes it a choice the writer states: it repeats the same call, which then passes,
and names the weakening in its report. Lowering or removing a baseline entry is never a weakening.

    python scripts/checks/config_guard.py hook
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from fnmatch import fnmatch
from pathlib import Path

import config_rules as rules
from calls import deny, file_call, first_time, main_of
from repo import ROOT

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


def scanner_numbers(before: str, after: str) -> list[str]:
    """`numbers` for a duplicate scanner, where the threshold and the minimum sizes are ceilings."""
    return rules.numbers(before, after, scanner=True)


def added_lines(before: str, after: str) -> list[str]:
    """Each pattern an ignore file gains."""
    old = {line.strip() for line in before.splitlines()}
    new = [line.strip() for line in after.splitlines()]
    return [f"ignores `{line}`" for line in new if line and not line.startswith("#") and line not in old]


def detectors(relative: str) -> list[Detector] | None:
    """The detectors for a guarded file, or None when the file is not a quality configuration."""
    name = relative.rsplit("/", 1)[-1]
    special: dict[str, list[Detector]] = {
        BASELINE: [rules.baseline],
        "scripts/quality.sh": [rules.stages, rules.numbers],
        ".claude/settings.json": [rules.hooks],
        ".prettierignore": [added_lines],
    }
    if relative in special:
        return special[relative]
    if "node_modules" in relative.split("/"):
        return None
    if any(fnmatch(name, pattern) for pattern in SCANNERS):
        return [rules.severity, rules.flags, scanner_numbers, rules.lists]
    if relative.startswith("apps/gantt/web/lint/") or any(fnmatch(name, pattern) for pattern in NAMES):
        return [rules.severity, rules.flags, rules.numbers, rules.lists, rules.contracts]
    return None


def weakenings(relative: str, before: str, after: str) -> list[str]:
    """Every weakening the change makes to one guarded file, each named once."""
    found = [line for detect in detectors(relative) or [] for line in detect(before, after)]
    return list(dict.fromkeys(found))


def decide(event: dict[str, object], root: Path = ROOT) -> str | None:
    """The deny answer for the first weakening of a file in this session, else None."""
    call = file_call(event, root)
    if call is None or not call.before:
        return None
    found = weakenings(call.relative, call.before, call.after)
    if not found or not first_time(event, f"config:{call.relative}"):
        return None
    listed = "\n".join(f"  - {line}" for line in found)
    return deny(
        f"This change to {call.relative} makes a quality check weaker:\n{listed}\n"
        "Green bought by weakening a check is the one forbidden outcome (.claude/rules/errors.md). When the check "
        "caught real code, change the code. Only when the check itself is wrong does this go through: repeat the "
        "same call, and name the weakening and why in your report."
    )


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
