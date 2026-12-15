"""The numbers and switches of a quality configuration, which way each one is weak, and whether a change moved it so.

`config_rules.py` hands these two detectors every guarded file:

- `numbers`: each number set under a key (`key: n`, `key = n`, `--key n`, `'rule': ['error', n]`) is named by its key
  and by what encloses it (the object, list or call it sits in, the TOML table). The first of those names that says
  which way is strict decides: a ceiling (`max`, `limit`, `length`, `complexity`, `depth`, `params`, `lines` as part
  of a longer name such as `FILE_LINES`) is weakened when raised, a floor (coverage's `lines` / `branches` /
  `functions` / `statements`, mutation's `high` / `low` / `break`, `threshold`, `min*`, `floor`, `at-least`,
  `fail_under`, anything about coverage) when lowered. In a duplicate scanner's file the threshold and the `min*`
  sizes are ceilings. A ceiling or floor that disappears is weakened too.
- `flags`: each switch set to `true` / `false` whose name says which side is strict (TypeScript's `strict*`, `no*`,
  `exactOptionalPropertyTypes`, ...; mypy's `strict*`, `disallow_*`, `warn_*`, `check_*`, `no_implicit_*`, ...;
  `allow*`, `ignore*`, `skip*`, `suppress*`, `implicit*` the other way round) moved to the weak side or removed.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass

from parsing import group, groups

TOKEN = re.compile(
    r"^[ \t]*\[\[?(?P<table>[\w.\"-]+)\]\]?[ \t]*$|(?P<open>[(\[{])|(?P<close>[)\]}])"
    r"|(?<![\w.\-])(?P<number>\d+(?:\.\d+)?)(?![\w.])",
    re.MULTILINE,
)
KEY_BEFORE = (
    re.compile(r"""["']?([\w/@-]+)["']?\s*:\s*\[\s*["'](?:error|warn)["']\s*,\s*$"""),
    re.compile(r"""["']?([A-Za-z_@$][\w@$/.-]*)["']?\s*(?::|(?<![=!<>])=)\s*$"""),
    re.compile(r"--([a-z][\w-]*)[= ]$"),
)
TUPLE = re.compile(r"^\s*(\w+(?:\s*,\s*\w+)+)\s*=(?!=)([^=]*)$")  # `a, b = 1, ` before a number
NAME_BEFORE = re.compile(r"""["']?([A-Za-z_@$][\w@$.-]*)["']?\s*(?:(?::|=)\s*)?$""")
COVERAGE = frozenset({"lines", "branches", "functions", "statements", "perfile", "high", "low", "break"})
FLOOR = re.compile(r"coverage|threshold|floor|at-?least|fail[_-]under|minimum|^min")
CEILING = re.compile(r"length|complexity|depth|params|args|lines|callbacks|statements|nested")
STRONG_TRUE = re.compile(
    r"^(?:strict|no[A-Z]|exactOptional|forceConsistent|isolatedModules|verbatimModuleSyntax|erasableSyntaxOnly"
    r"|useUnknownInCatch|alwaysStrict|disallow_|warn_|check_|no_implicit|extra_checks|local_partial|branch$|init_)"
)
STRONG_FALSE = re.compile(r"^(?:allow|ignore|implicit|skip(?!Blank|Comments)|suppress|no_warn|follow_untyped)")
NEUTRAL = frozenset({"noEmit", "noLib", "noResolve", "noErrorTruncation", "noErrorSummary"})
SWITCH = re.compile(r"""["']?\b([A-Za-z_][\w-]*)\b["']?\s*[:=]\s*(true|false)\b""", re.IGNORECASE)
OPTIONS_STRONG_FALSE = frozenset({"skipBlankLines", "skipComments"})


@dataclass(frozen=True)
class Bar:
    """A number that holds a check: its label, which way is strict, and the value."""

    label: str
    ceiling: bool
    value: float


# @knownIssue: in a check's Python code `max(xs, default=0)` reads as a ceiling labelled `max default`, so moving such
# a call from one file to another is refused as a removed ceiling (found moving `commit_gate.actions`); a counter
# `nested = 0` reads as a ceiling `nested` too, so dropping it from shell_commands.py was refused. A fix narrows
# what the detector reads in Python, which is the owner's to approve.
def direction(name: str, *, scanner: bool) -> bool | None:
    """True for a ceiling, False for a floor, None for a name that says neither."""
    lowered = name.lower().rsplit("/", 1)[-1]
    if scanner and (lowered.startswith("min") or "threshold" in lowered):
        return True
    if "max" in lowered or "limit" in lowered:
        return True
    if lowered in COVERAGE or FLOOR.search(lowered):
        return False
    return True if CEILING.search(lowered) else None


def key_before(line: str, whole: str = "") -> str | None:
    """The key a number on this line is set under, or None when it is no setting. `line` is the text before the
    number, `whole` the whole line it stands on."""
    if tuple_key := in_tuple(line, whole):
        return tuple_key
    found = next((m for pattern in KEY_BEFORE if (m := pattern.search(line))), None)
    return group(found) if found else None


def top_commas(text: str) -> list[int] | None:
    """Where the commas outside brackets stand in the text; None when a bracket closes that the text never opened
    (`80)`: the line goes on a call) or a lone `=` stands outside brackets (`b=1, c=2`: keyword arguments)."""
    depth, found = 0, []
    for at, char in enumerate(text):
        depth += {"(": 1, "[": 1, "{": 1, ")": -1, "]": -1, "}": -1}.get(char, 0)
        lone = char == "=" and text[at - 1 : at] not in {"=", "!", "<", ">"} and text[at + 1 : at + 2] != "="
        if depth < 0 or (depth == 0 and lone):
            return None
        found += [at] if char == "," and depth == 0 else []
    return found


def in_tuple(line: str, whole: str) -> str | None:
    """The name a number is set under in a tuple assignment (`out, at, quote = [], 0, ""` gives `at` for the 0),
    counted by the commas outside brackets before it (VK-63 point 18). Only a whole line whose right side has as many
    values as names on the left counts: `cov, fail_under=80)` and `verbose, max_complexity=8,` are call arguments,
    read by KEY_BEFORE."""
    found = TUPLE.match(line)
    if found is None:
        return None
    names = [name.strip() for name in group(found, 1).split(",")]
    right = whole[found.start(2) :].rstrip()
    commas = top_commas(right)
    if commas is None or len(commas) + 1 != len(names) or right.endswith(","):
        return None
    prefix = group(found, 2)
    if sum({"(": 1, "[": 1, "{": 1, ")": -1, "]": -1, "}": -1}.get(char, 0) for char in prefix):
        return None  # the number stands inside brackets (`{"fail_under": 80}`): its own key names it
    before = top_commas(prefix) or []
    return names[len(before)]


def bar(names: list[str], value: float, *, scanner: bool) -> Bar | None:
    """The number as a bar, named by the first of its names (its key, then what encloses it) that says which way is
    strict."""
    key = names[0]
    for name in names:
        ceiling = direction(name, scanner=scanner)
        if ceiling is not None:
            return Bar(key if name == key else f"{name} {key}", ceiling, value)
    return None


def bars(text: str, *, scanner: bool = False) -> list[Bar]:
    """Every number of the text that holds a check, in order."""
    found: list[Bar] = []
    stack: list[str] = []
    table = ""
    for token in TOKEN.finditer(text):
        start, end = text.rfind("\n", 0, token.start()) + 1, text.find("\n", token.start())
        line, whole = text[start : token.start()], text[start : end if end >= 0 else len(text)]
        kind = token.lastgroup
        if kind == "table":
            table, stack = group(token, "table"), []
        elif kind == "open":
            stack.append(group(name) if (name := NAME_BEFORE.search(line)) else "")
        elif kind == "close":
            stack = stack[:-1]
        elif (key := key_before(line, whole)) is not None:
            names = [key, *(name for name in reversed(stack) if name), table]
            found += [b] if (b := bar(names, float(group(token, "number")), scanner=scanner)) else []
    return found


def numbers(before: str, after: str, *, scanner: bool = False) -> list[str]:
    """A ceiling raised or removed, a floor lowered or removed, paired by label in order."""
    old: dict[str, list[Bar]] = {}
    new: dict[str, list[Bar]] = {}
    for text, into in ((before, old), (after, new)):
        for item in bars(text, scanner=scanner):
            into.setdefault(item.label, []).append(item)
    found: list[str] = []
    for label, values in old.items():
        now = new.get(label, [])
        for was, then in zip(values, now, strict=False):
            if was.ceiling and then.value > was.value:
                found.append(f"{label} raised ({was.value:g} -> {then.value:g})")
            elif not was.ceiling and then.value < was.value:
                found.append(f"{label} lowered ({was.value:g} -> {then.value:g})")
        if len(now) < len(values):
            found.append(f"removes {label} ({len(values)} -> {len(now)})")
    return found


def strong_side(name: str) -> str | None:
    """`true` or `false`: the strict value of a switch by its name, or None for a switch that is neither."""
    if name in NEUTRAL:
        return None
    if name in OPTIONS_STRONG_FALSE or STRONG_FALSE.match(name):
        return "false"
    return "true" if STRONG_TRUE.match(name) else None


def flags(before: str, after: str) -> list[str]:
    """A strictness switch set to its weak side, or a strong setting removed."""
    old = Counter((name, value.lower()) for name, value in groups(SWITCH, before))
    new = Counter((name, value.lower()) for name, value in groups(SWITCH, after))
    found: list[str] = []
    for name in dict.fromkeys((name for name, _ in old + new), ""):
        strong = strong_side(name)
        if strong is None:
            continue
        weak = "false" if strong == "true" else "true"
        if new[name, weak] > old[name, weak] or new[name, strong] < old[name, strong]:
            found.append(
                f"{name} moved to its weak side or removed ({strong}: {old[name, strong]} -> {new[name, strong]})"
            )
    return found
