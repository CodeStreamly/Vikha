# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The test files of a package, for a mutation run that goes by pieces: what each of them is now, and how near it is
to the files mutated.

What a test is: its own text and that of every helper under `test/` it reads, so a helper's change is the test's too.
How near: the fewest imports between the two. It only says which tests go first; which of them run at all, and what
they catch, Vitest and Stryker say.
"""

from __future__ import annotations

import hashlib
import os
import re
from collections import defaultdict
from pathlib import Path

from parsing import firsts, substitute
from repo import text_of

TEST = re.compile(r"^test/.*\.test\.\w+$")
TYPES = re.compile(r"\b(?:import|export)\s+type\s[^;]*?from\s*['\"][^'\"]+['\"]")  # gone before a test runs
IMPORT = re.compile(r"(?:\bfrom|\bimport)\s*\(?\s*['\"](\.[^'\"]+)['\"]")
EVERY = ""  # stands for all the tests together, where the runner does not name them


def digest(*parts: bytes) -> str:
    """A short name for these bytes, another one when any of them changes."""
    whole = hashlib.sha256()
    for part in parts:
        whole.update(hashlib.sha256(part).digest())
    return whole.hexdigest()[:20]


def reached(start: list[str], steps: dict[str, set[str]]) -> dict[str, int]:
    """Every file these lead to by such steps, and in how many."""
    found = dict.fromkeys(start, 0)
    queue = list(start)
    for file in queue:
        for after in steps.get(file, set()) - found.keys():
            found[after] = found[file] + 1
            queue.append(after)
    return found


class Suite:
    """The test files of the package this runs in, out of the files git lists there."""

    def __init__(self, files: list[str]) -> None:
        here = [file for file in files if file.startswith(("src/", "test/")) and Path(file).is_file()]
        self.imports = {file: imports(file) for file in here}
        self.importers: dict[str, set[str]] = defaultdict(set)
        for file, read in self.imports.items():
            for one in read:
                self.importers[one].add(file)
        helped = {file: {one for one in read if one.startswith("test/")} for file, read in self.imports.items()}
        self.digests = {
            file: digest(*(Path(one).read_bytes() for one in sorted(reached([file], helped)) if Path(one).is_file()))
            for file in self.imports
            if TEST.match(file)
        }

    def nearest(self, sources: list[str]) -> list[str]:
        """The tests that come to any of these files by imports, the nearest first."""
        steps = reached(sources, self.importers)
        return [file for _, file in sorted((far, file) for file, far in steps.items() if file in self.digests)]


def imports(file: str) -> set[str]:
    """The files of the package this one reads as it runs, by their relative imports."""
    text = substitute(TYPES, text_of(Path(file)) or "", lambda _: "")
    return {os.path.normpath(Path(file).parent / one) for one in firsts(IMPORT, text)}


class WholeSuite(Suite):
    """The tests of a package whose runner names none of them: one, that is another with any change in the copy."""

    def __init__(self, files: list[str]) -> None:
        super().__init__([])
        self.digests = {
            EVERY: digest(*(file.encode() + Path(file).read_bytes() for file in files if Path(file).is_file()))
        }
