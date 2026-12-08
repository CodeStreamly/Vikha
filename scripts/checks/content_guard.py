"""No `any` and no swallowed error is ever written into our code: refused at the moment of writing, with the reason.

A Claude Code PreToolUse hook on Write, Edit and MultiEdit (`.claude/settings.json`) over `.ts`, `.tsx`, `.mts`,
`.cts` and `.py` files under `apps/`, `packages/` and `plugins/` (not `vendor/`, not the design system's drop). It
counts each construct below in the text the call takes out and in the text it puts in, and refuses the call when one
grows: what was there may stay or go, nothing new comes in.

- TypeScript: the type `any` (`: any`, `as any`, `any[]`, `<any>`), `@ts-ignore`, `@ts-nocheck`; an empty `catch`
  block, and a `.catch()` handler that returns nothing.
- Python: `Any` (`typing.Any`, `cast(Any, ...)`), `# type: ignore`; an `except` whose whole body is `pass` or `...`.

Comments and string literals are blanked first (a word in prose or in a test's snippet is not code), except for the
two directives, which live in comments. The gates behind it are ESLint, mypy, type-coverage and
`scripts/checks/swallowed.py`; this hook only stops the agent at the first keystroke.

    python scripts/checks/content_guard.py hook
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from calls import FileCall, deny, file_call, main_of
from repo import ROOT

SCOPES = ("apps/", "packages/", "plugins/")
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
    "failure (.claude/rules/types.md, .claude/rules/errors.md).",
    "python": "Type it (`object`, then validate at the boundary) and hand an error on: raise it, report it, or "
    "return it in a failure (.claude/rules/types.md, .claude/rules/errors.md).",
}


def language(relative: str) -> str | None:
    """`typescript` or `python` for a file this hook guards, else None."""
    parts = relative.split("/")
    if not relative.startswith(SCOPES) or EXCLUDED & set(parts) or relative.endswith((".d.ts", ".d.mts")):
        return None
    if relative.endswith(TYPESCRIPT):
        return "typescript"
    return "python" if relative.endswith(".py") else None


def count(text: str, pattern: re.Pattern[str], noise: re.Pattern[str] | None) -> int:
    """How often `pattern` occurs in `text`, with comments and strings blanked first when `noise` is given."""
    code = noise.sub(lambda m: "\n" * m.group(0).count("\n"), text) if noise is not None else text
    return sum(1 for _ in pattern.finditer(code))


def grown(call: FileCall, lang: str) -> list[str]:
    """Each construct the call writes more of than it takes out."""
    rules, noise = (TS_RULES, TS_NOISE) if lang == "typescript" else (PY_RULES, PY_NOISE)
    found: list[str] = []
    for what, pattern, raw in rules:
        strip = None if raw else noise
        if count(call.added, pattern, strip) > count(call.removed, pattern, strip):
            found.append(what)
    return found


def decide(event: dict[str, object], root: Path = ROOT) -> str | None:
    """The deny answer for a call that writes `any` or a swallowed error into our code, else None."""
    call = file_call(event, root)
    lang = language(call.relative) if call is not None else None
    if call is None or lang is None:
        return None
    found = grown(call, lang)
    if not found:
        return None
    return deny(f"{call.relative}: this writes {', '.join(found)}. {WHY[lang]}")


main = main_of(decide, __doc__)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
