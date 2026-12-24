# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""No `any`, no ignore comment and no empty error handler anywhere in our code: the quality stage `content`.

It reads the `.ts`, `.tsx`, `.mts`, `.cts` and `.py` files under `SCOPES` (not `vendor/`, not the design system's
drop, not a `.d.ts`) for:

- TypeScript: the type `any` (`: any`, `as any`, `any[]`, `<any>`), `@ts-ignore`, `@ts-nocheck`; an empty `catch`
  block, and a `.catch()` handler that returns nothing.
- Python: `Any` (`typing.Any`, `cast(Any, ...)`), `# type: ignore`; an `except` whose whole body is `pass` or `...`.

Comments and string literals are blanked first (a word in prose or in a test's snippet is not code), except for the
two directives, which live in comments. The stage reads every file git tracks or would track and fails on each
construct, old code included; ESLint, mypy, type-coverage and `scripts/checks/swallowed.py` hold the same in depth.

`hook` is the same check for one tool call, as a Claude Code PreToolUse hook on Write, Edit and MultiEdit: it counts
each construct in the text the call takes out and in the text it puts in, and refuses the call when one grows.
`.claude/settings.json` does not wire it: hooks are few (`.claude/rules/agents/hooks.md`), and the stage holds this.

    uv run python scripts/checks/content_guard.py              the stage: the whole repository
    uv run python scripts/checks/content_guard.py PATH ...     only these files
    python scripts/checks/content_guard.py hook
"""

from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

from calls import APPROVALS, FileCall, file_call, main_of
from guarded import same
from parsing import Json, deny, substitute
from repo import ROOT, report, scan, text_of

LEVEL = "deny"  # hook_map.py: deny refuses, ask asks the person, nudge tells the agent

SCOPES = ("apps/", "packages/", "plugins/", "scripts/")
EXCLUDED = frozenset({"vendor", "design-system", "node_modules"})
TYPESCRIPT = (".ts", ".tsx", ".mts", ".cts")

TS_NOISE = re.compile(
    r"""//[^\n]*|/\*.*?\*/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|\b(?:const|let|var)\s+any\b""",
    re.DOTALL,
)
PY_NOISE = re.compile(
    r"""[rbuRBUfF]{0,2}(?:'''.*?'''|\"\"\".*?\"\"\"|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|#[^\n]*""",
    re.DOTALL,
)

# (what it is, the pattern, whether it is read from the raw text: directives live in comments)
TS_RULES: tuple[tuple[str, re.Pattern[str], bool], ...] = (
    ("the type `any`", re.compile(r"(?<![\w$.])any(?![\w$])(?!\s*[(:?])"), False),
    ("`@ts-ignore`", re.compile(r"@ts-ignore\b"), True),
    ("`@ts-nocheck`", re.compile(r"@ts-nocheck\b"), True),
    ("an empty `catch` block", re.compile(r"\bcatch\s*(?:\(\s*[\w$]*\s*\))?\s*\{\s*\}"), False),
    (
        "a `.catch()` handler that drops the error",
        re.compile(r"\.catch\(\s*(?:\(\s*[\w$]*\s*\)|[\w$]+)\s*=>\s*(?:\{\s*\}|undefined|null|void\s+0)\s*\)"),
        False,
    ),
)
PY_RULES: tuple[tuple[str, re.Pattern[str], bool], ...] = (
    ("`Any`", re.compile(r"(?<![\w.])(?:typing\.)?Any\b"), False),
    ("`# type: ignore`", re.compile(r"#\s*type:\s*ignore\b"), True),
    (
        "an `except` that only passes",
        re.compile(
            r"\bexcept\b[^\n]*:[ \t]*(?:(?:pass|\.\.\.)[ \t]*$|\n([ \t]+)(?:pass|\.\.\.)[ \t]*(?:\n(?!\1\S)|\Z))",
            re.MULTILINE,
        ),
        False,
    ),
)
WHY = {
    "typescript": "Type it (`unknown`, then narrow) and hand an error on: throw it, report it, or return it in a "
    "failure (.claude/rules/types/, .claude/rules/errors.md).",
    "python": "Type it (`object`, then validate at the boundary) and hand an error on: raise it, report it, or "
    "return it in a failure (.claude/rules/types/, .claude/rules/errors.md).",
}


def language(relative: str) -> str | None:
    """`typescript` or `python` for a file this hook guards, else None."""
    parts = relative.split("/")
    if not relative.startswith(SCOPES) or EXCLUDED & set(parts) or relative.endswith((".d.ts", ".d.mts")):
        return None
    if relative.endswith(TYPESCRIPT):
        return "typescript"
    return "python" if relative.endswith(".py") else None


def blanked(text: str, noise: re.Pattern[str], *, comments: bool) -> str:
    """`text` with its string literals blanked, and its comments too unless `comments` keeps them (directives)."""

    def blank(found: str) -> str:
        if comments and found.startswith(("//", "/*", "#")):
            return found
        return "\n" * found.count("\n")

    return substitute(noise, text, blank)


def found_lines(text: str, lang: str) -> list[tuple[int, str]]:
    """Each construct in `text` as (line, what it is)."""
    rules, noise = (TS_RULES, TS_NOISE) if lang == "typescript" else (PY_RULES, PY_NOISE)
    code, directives = blanked(text, noise, comments=False), blanked(text, noise, comments=True)
    return sorted(
        ((directives if raw else code).count("\n", 0, match.start()) + 1, what)
        for what, pattern, raw in rules
        for match in pattern.finditer(directives if raw else code)
    )


def grown(call: FileCall, lang: str) -> list[str]:
    """Each construct the call writes more of than it takes out."""
    added = Counter(what for _, what in found_lines(call.added, lang))
    removed = Counter(what for _, what in found_lines(call.removed, lang))
    return [what for what in added if added[what] > removed[what]]


def decide(event: dict[str, Json], root: Path = ROOT) -> str | None:
    """The deny answer for a call that writes `any` or a swallowed error into our code, else None."""
    call = file_call(event, root)
    if call is not None and same(call.relative, APPROVALS):
        return deny(
            f"{APPROVALS} is the owner's: only he writes it, by hand (`permissions.deny` in .claude/settings.json)."
        )
    lang = language(call.relative) if call is not None else None
    if call is None or lang is None:
        return None
    found = grown(call, lang)
    if not found:
        return None
    return deny(f"{call.relative}: this writes {', '.join(found)}. {WHY[lang]}")


def file_findings(path: Path, relative: str) -> list[str]:
    """Every construct in one file of the repository, as `path:line: what`."""
    lang = language(relative)
    text = text_of(path) if lang is not None else None
    if lang is None or text is None:
        return []
    rules = ".claude/rules/types/, .claude/rules/errors.md"
    return [f"{relative}:{line}: {what} is not allowed ({rules})" for line, what in found_lines(text, lang)]


hook = main_of(decide, __doc__)


def main(argv: list[str]) -> int:
    """`hook` answers a tool call; otherwise the stage scans the given files, or the whole repository."""
    if argv[1:] == ["hook"]:
        return hook(argv)
    if argv[1:]:
        found = [line for arg in argv[1:] for line in file_findings(Path(arg).resolve(), arg)]
        return report(found, f"{len(argv) - 1} files, {len(found)} found")
    return scan(lambda path: file_findings(path, path.relative_to(ROOT).as_posix()), "any / ignore / swallowed")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
