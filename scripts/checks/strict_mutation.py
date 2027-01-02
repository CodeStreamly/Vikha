# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The files about sign-in, rights and money, which `mutation_changed.py` breaks whole, each held to a floor of its own.

A file is strict when it carries the tag `@security` or a pattern of `apps/gantt/web/lint/mutation.json` names it, so
new code about who gets in or who may what is held from its first line (`.claude/rules/security/`); a file of the server
left off the list fails `test/architecture/strictFiles.test.ts` there. They are broken again when anything of their
package changes, a test that was only weakened or removed too: with Vitest, Stryker takes from its earlier run each
result nothing touched. The `command` runner names no tests and keeps no results, so there only a strict file that
changed is broken whole.
"""

from __future__ import annotations

from pathlib import Path
from typing import TypedDict

from jscpd_files import glob_regex
from pydantic import TypeAdapter

KEPT = Path(__file__).resolve().parents[2] / "apps/gantt/web/lint/mutation.json"
TAG = "@security "


class Strict(TypedDict):
    """The floors, in per cent of the breaks a file's tests must catch, and the names of the files they hold."""

    note: str
    file: int
    domain: int
    patterns: list[str]


LIST = TypeAdapter(Strict)


def is_strict(file: str, patterns: list[str]) -> bool:
    """Whether a source file is about sign-in, rights or money: by its name, or by the tag it carries."""
    return any(glob_regex(p).match(file) for p in patterns) or TAG in Path(file).read_text(encoding="utf-8")


def strict_files(files: list[str], touched: list[str], *, keeps_results: bool) -> list[str]:
    """The strict files to break whole in this run, out of a package's `files`, when these were `touched`."""
    patterns = LIST.validate_json(KEPT.read_text())["patterns"]
    asked = files if keeps_results and touched else [f for f in files if f in touched]
    return [f for f in sorted(asked) if is_strict(f, patterns)]


def under_floor(file: str, caught: int, missed: int) -> str | None:
    """What is wrong with a strict file's share of caught breaks, or None."""
    kept = LIST.validate_json(KEPT.read_text())
    floor = kept["domain"] if "domain" in Path(file).resolve().parts else kept["file"]
    if caught * 100 >= floor * (caught + missed):
        return None
    return f"{file}: {caught} of {caught + missed} breaks caught, its floor is {floor} %"
