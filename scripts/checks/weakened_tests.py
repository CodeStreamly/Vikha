"""An edit to a test may not take assertions out or switch a case off.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`), the port of a hook from
another CodeStreamly repository. A test that goes red because it caught bad code was written right; the forbidden
move is bending it to green (`.claude/rules/tests.md`, three laws). Two of the moves already fail a gate (a test with
no assertion, an expectation computed like the code: `vikha/no-assertionless-test`, `scripts/checks/assertions.py`,
`vikha/no-computed-expectation`); this holds the rest at the moment of writing:

- an Edit or MultiEdit whose new text has fewer assertions than the text it replaces (`assert`, `assert.*(`,
  `t.assert.*(`, `expect(`, `pytest.raises`, `assert*` / `expect*` helpers), unless every assertion line it takes
  out is already in another test file of the same folder (a test moved there first, then taken out here);
- any call that adds a way to switch a case off: `.skip`, `.only`, `.todo`, `xit`, `xdescribe`, `{ skip: ... }`,
  `{ only: ... }`, `pytest.mark.skip`, `skipif`, `xfail`, `pytest.skip(`.

Test files: under a `tests/` or `test/` folder, `*.test.ts` / `*.spec.ts`, `test_*.py`. A Write replaces a whole file
and a test file rightly shrinks when it is split, so a Write is judged on switches only. New text that carries
`@knownIssue` (the sanctioned record of a real bug the test caught) passes.

    python scripts/checks/weakened_tests.py hook
"""

from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

from calls import FileCall, file_call, main_of
from parsing import Json, count, deny
from repo import ROOT, git

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

ASSERTION = re.compile(
    r"(?<![\w.])assert\b|\bassert\.\w+\(|\.assert\.\w+\(|(?<![\w.])expect\w*\(|\bassert_\w+\(|\bpytest\.(?:raises|warns)\("
)
SWITCH_OFF = re.compile(
    r"\.(?:skip|only|todo)\b|(?<![\w.])x(?:it|describe|test)\(|[{,]\s*(?:skip|only|todo)\s*:"
    r"|\bpytest\.mark\.(?:skip|skipif|xfail)\b|\bpytest\.(?:skip|xfail)\("
)
CODE = (".ts", ".tsx", ".mts", ".js", ".mjs", ".py")


def is_test(relative: str) -> bool:
    """A test file by the repository's conventions."""
    parts = relative.split("/")
    name = parts[-1]
    if not name.endswith(CODE):
        return False
    return bool({"tests", "test"} & set(parts[:-1])) or ".test." in name or ".spec." in name or name.startswith("test_")


def gained(root: Path, relative: str) -> Counter[str]:
    """The stripped lines a file holds now beyond what it held at HEAD, counted (all of them for a new file)."""
    before = Counter(line.strip() for line in git(root, "show", f"HEAD:{relative}").splitlines())
    return Counter(line.strip() for line in (root / relative).read_text(encoding="utf-8").splitlines()) - before


def moved(call: FileCall, root: Path) -> bool:
    """Is every assertion line the edit takes out a whole line that one other test file of the same folder gained
    since HEAD, as many times as it is taken out: a test moved there just now, not dropped? A file that is no test, a
    line HEAD already held there or one that only sits inside another line does not count."""
    lines = Counter(line.strip() for line in call.removed.splitlines() if ASSERTION.search(line))
    folder = (root / call.relative).parent
    status = git(root, "status", "--porcelain", "-uall", "--", str(folder))
    changed = {line[3:].strip('"') for line in status.split("\n")}
    others = [
        relative
        for relative in changed
        if relative
        and relative != call.relative
        and is_test(relative)
        and (root / relative).parent == folder
        and (root / relative).is_file()
    ]
    return any(lines <= gained(root, relative) for relative in others)


def weakened(call: FileCall, root: Path) -> str | None:
    """What the call does to the test, or None when it proves no less than before."""
    removed, added = call.removed, call.added
    lost = count(ASSERTION, removed) - count(ASSERTION, added)
    if call.tool != "Write" and lost > 0 and not moved(call, root):
        return f"removes {lost} assertion(s)"
    if count(SWITCH_OFF, added) > count(SWITCH_OFF, removed):
        return "switches a case off (skip, only, todo, xfail)"
    return None


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The deny answer for an edit that makes a test prove less, else None."""
    call = file_call(event, root)
    if call is None or not is_test(call.relative) or "@knownIssue" in call.added:
        return None
    what = weakened(call, root)
    if what is None:
        return None
    return deny(
        f"This {call.tool} {what} in {call.relative}. A test that goes red because it caught bad code was written "
        "right: fix the code. A skipped case reports green while proving nothing, and .only silences every case "
        "around it. If the test caught a real bug that waits, record it with @knownIssue in this same edit "
        "(.claude/rules/tests.md)."
    )


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
