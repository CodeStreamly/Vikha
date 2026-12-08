"""The ways a change to a quality configuration makes a check weaker, each a function of the text before and after.

`config_guard.py` picks the detectors that fit the file and names every weakening they find:

- `severity`: fewer `'error'` entries, or more `'warn'` / `'off'` / `'info'` / `'ignore'` ones;
- `flags`: a strictness flag (TypeScript, mypy, coverage) moved to its weak side, or a strong one removed;
- `numbers`: a floor (a threshold, minimum, coverage, `fail_under`, `--at-least`) lowered, or a ceiling (a max, a
  limit, a line length, a rule's number such as `complexity`) raised; in a duplicate scanner's file the threshold
  and the `min*` sizes are ceilings;
- `lists`: an entry added to an ignore, exclude, omit, skip or allow list, a per-file ignore, a mypy override;
- `stages`: a stage of `scripts/quality.sh` removed or its command changed;
- `hooks`: a hook of `.claude/settings.json` removed, or every hook switched off;
- `baseline`: an entry added to the size baseline, or its number raised (lowering is the point of it).
"""

from __future__ import annotations

import re
from collections import Counter

from parsing import parse_json

TRUE_IS_STRONG = (
    "strict noImplicitAny strictNullChecks strictFunctionTypes strictBindCallApply strictPropertyInitialization "
    "noImplicitThis noImplicitReturns noImplicitOverride alwaysStrict useUnknownInCatchVariables "
    "noUncheckedIndexedAccess exactOptionalPropertyTypes noFallthroughCasesInSwitch noUnusedLocals "
    "noUnusedParameters noPropertyAccessFromIndexSignature forceConsistentCasingInFileNames isolatedModules "
    "verbatimModuleSyntax erasableSyntaxOnly warn_unreachable disallow_any_explicit disallow_any_expr "
    "disallow_any_decorated disallow_any_unimported disallow_any_generics disallow_untyped_calls "
    "disallow_untyped_defs disallow_incomplete_defs check_untyped_defs warn_return_any warn_unused_ignores "
    "strict_equality branch init_forbid_extra init_typed warn_required_dynamic_aliases"
)
FALSE_IS_STRONG = (
    "skipLibCheck allowUnreachableCode allowUnusedLabels ignore_missing_imports skipBlankLines skipComments"
)
STRONG: dict[str, str] = dict.fromkeys(TRUE_IS_STRONG.split(" "), "true") | dict.fromkeys(
    FALSE_IS_STRONG.split(" "), "false"
)
CEILING_RULES = frozenset({"complexity", "max-depth", "max-params", "max-nested-callbacks", "max-statements"})
FLOOR_WORDS = re.compile(
    r"threshold|minimum|^min|low|high|break|branches|functions|lines|statements|perfile|fail_under|floor|at-least"
)
LIST_WORDS = re.compile(r"ignore|exclude|omit|skip|allowunmatched|passwithnotests|pathnot|per-file")
KEYED = re.compile(r"""["']?([A-Za-z_@][\w@/.-]*)["']?\s*[:=]\s*(\d+(?:\.\d+)?)\b""")
FLAG_ARGUMENT = re.compile(r"--([a-z][\w-]*)[= ](\d+(?:\.\d+)?)\b")
RULE_NUMBER = re.compile(r"""["']?([\w/@-]+)["']?\s*:\s*\[\s*["'](?:error|warn)["']\s*,\s*(\d+)""")
LINE_KEY = re.compile(r"""^\s*["']?([\w.@/-]+)["']?\s*[:=]""")
ANY_KEY = re.compile(r"""["']?([\w@-]+)["']?\s*[:=]""")
INLINE_LIST = re.compile(r"""["']?([\w.@/-]+)["']?\s*[:=]\s*\[([^\]\n]*)(\]?)""")
QUOTED = re.compile(r"""["']([^"'\n]+)["']""")
STAGE = re.compile(r'^\s*"([\w:-]+)\|([^|]*)\|(.*)"\s*$', re.MULTILINE)


def severity(before: str, after: str) -> list[str]:
    """Fewer `'error'` entries, or more weak ones."""
    error, weak = re.compile(r"""["']error["']"""), re.compile(r"""["'](?:warn|off|info|ignore)["']""")
    errors, weaks = (
        (len(error.findall(before)), len(error.findall(after))),
        (
            len(weak.findall(before)),
            len(weak.findall(after)),
        ),
    )
    if errors[1] < errors[0]:
        return [f"a rule severity lowered ('error' entries {errors[0]} -> {errors[1]})"]
    if weaks[1] > weaks[0]:
        return [f"a rule set to warn/off/info/ignore ({weaks[0]} -> {weaks[1]} such entries)"]
    return []


def flags(before: str, after: str) -> list[str]:
    """A strictness flag set to its weak side, or a strong setting removed."""
    found: list[str] = []
    for flag, strong in STRONG.items():
        setting = re.compile(rf"""["']?\b{flag}\b["']?\s*[:=]\s*(true|false)\b""", re.IGNORECASE)
        old = Counter(v.lower() for v in setting.findall(before))
        new = Counter(v.lower() for v in setting.findall(after))
        weak = "false" if strong == "true" else "true"
        if new[weak] > old[weak] or new[strong] < old[strong]:
            found.append(f"{flag} moved to its weak side or removed ({strong}: {old[strong]} -> {new[strong]})")
    return found


def is_ceiling(key: str, *, scanner: bool) -> bool | None:
    """True for a ceiling, False for a floor, None for a number that is neither."""
    lowered = key.lower().rsplit("/", 1)[-1]
    if "max" in lowered or "limit" in lowered or "length" in lowered or lowered in CEILING_RULES:
        return True
    if scanner and (lowered.startswith("min") or "threshold" in lowered):
        return True
    return False if FLOOR_WORDS.search(lowered) else None


def bars(text: str) -> dict[str, list[float]]:
    """Every keyed number of a configuration, by key, in order of appearance."""
    found: dict[str, list[float]] = {}
    for pattern in (RULE_NUMBER, KEYED, FLAG_ARGUMENT):
        for key, value in pattern.findall(text):
            found.setdefault(key, []).append(float(value))
    return found


def numbers(before: str, after: str, *, scanner: bool = False) -> list[str]:
    """A floor lowered or a ceiling raised, paired by key in order of appearance."""
    old, new = bars(before), bars(after)
    found: list[str] = []
    for key, values in old.items():
        ceiling = is_ceiling(key, scanner=scanner)
        for was, now in zip(values, new.get(key, []), strict=False):
            if ceiling is True and now > was:
                found.append(f"{key} raised ({was:g} -> {now:g})")
            elif ceiling is False and now < was:
                found.append(f"{key} lowered ({was:g} -> {now:g})")
    return found


def entries_of(text: str) -> list[str]:
    """The quoted entries of a piece of a list, or the piece itself when nothing in it is quoted."""
    code = text.split("#", 1)[0]
    return QUOTED.findall(code) or ([code.strip()] if code.strip() not in {"", "[", "]", "],"} else [])


def ignoring(table: str, key: str) -> bool:
    """Is a list under this TOML table and key one that leaves something out?"""
    return bool(LIST_WORDS.search(f"{table} {key}".lower())) or ("overrides" in table and key == "module")


def inline_items(line: str, state: dict[str, str]) -> list[tuple[str, str]] | None:
    """The entries of `key = [...]` lists on the line (None when it has none); an unclosed one stays open."""
    matches = list(INLINE_LIST.finditer(line))
    if not matches:
        return None
    found: list[tuple[str, str]] = []
    for match in matches:
        if ignoring(state["table"], match.group(1)):
            found += [(f"{state['table']} {match.group(1)}", entry) for entry in QUOTED.findall(match.group(2))]
        state["open"] = "" if match.group(3) else match.group(1)
    return found


def open_items(line: str, state: dict[str, str]) -> list[tuple[str, str]] | None:
    """The entries a line adds to the list left open above it (None when no list is open or the line ends it)."""
    key = state["open"]
    if not key or (state["ini"] and not line[:1].isspace()):
        state.update(open="", ini="")
        return None
    if "]" in line:
        state["open"] = ""
    return [(f"{state['table']} {key}", entry) for entry in entries_of(line)] if ignoring(state["table"], key) else []


def line_items(line: str, state: dict[str, str]) -> list[tuple[str, str]]:
    """The ignore-list entries one line adds, given the table and the open list it is in (updated in `state`)."""
    for reader in (inline_items, open_items):
        found = reader(line, state)
        if found is not None:
            return found
    scalar = next((k for k in ANY_KEY.findall(line) if ignoring(state["table"], k)), None)
    if scalar is not None:
        if not re.split(r"[:=]", line, maxsplit=1)[-1].strip():
            state.update(open=scalar, ini="ini")
        return [(f"{state['table']} {scalar}", line.strip())]
    return [(state["table"], e) for e in QUOTED.findall(line)] if ignoring(state["table"], "") else []


def list_items(text: str) -> Counter[tuple[str, str]]:
    """Every entry of an ignore-like list: (the key or table it is under, the entry)."""
    items: Counter[tuple[str, str]] = Counter()
    state = {"table": "", "open": "", "ini": ""}
    for line in text.splitlines():
        if re.match(r"^\[\[?[\w.-]+\]\]?$", line.strip()):
            state.update(table=line.strip(), open="", ini="")
            continue
        items.update(line_items(line, state))
    return items


def lists(before: str, after: str) -> list[str]:
    """An entry added to an ignore, exclude, omit, skip or allow list, a per-file ignore or a mypy override."""
    added = list_items(after) - list_items(before)
    return [f"adds `{entry}` to {under.strip()}" for under, entry in sorted(added)]


def stages(before: str, after: str) -> list[str]:
    """A stage of scripts/quality.sh removed, or its command changed."""
    old = {name: command for name, _, command in STAGE.findall(before)}
    new = {name: command for name, _, command in STAGE.findall(after)}
    gone = [f"removes the stage `{name}`" for name in old if name not in new]
    return gone + [f"changes the command of the stage `{n}`" for n in old if n in new and new[n] != old[n]]


def contracts(before: str, after: str) -> list[str]:
    """An import-linter contract removed from pyproject.toml."""
    header = "[[tool.importlinter.contracts]]"
    old, new = before.count(header), after.count(header)
    return [f"removes an import-linter contract ({old} -> {new})"] if new < old else []


def hook_commands(text: str) -> set[str] | None:
    """Every hook of a Claude Code settings file as `event matcher: command`; None when the file is not JSON."""
    document = parse_json(text)
    if not isinstance(document, dict):
        return None
    events = document.get("hooks")
    found: set[str] = set()
    for event, groups in events.items() if isinstance(events, dict) else []:
        for group in groups if isinstance(groups, list) else []:
            matcher = group.get("matcher", "") if isinstance(group, dict) else ""
            entries = group.get("hooks", []) if isinstance(group, dict) else []
            found |= {f"{event} {matcher}: {h.get('command')}" for h in entries if isinstance(h, dict)}
    return found


def hooks(before: str, after: str) -> list[str]:
    """A hook removed, every hook switched off, or settings that no longer parse."""
    old, new = hook_commands(before), hook_commands(after)
    if new is None:
        return ["the settings are no longer a JSON object"] if old is not None else []
    found = [f"removes the hook {command}" for command in sorted((old or set()) - new)]
    return found + (["switches every hook off (disableAllHooks)"] if '"disableAllHooks": true' in after else [])


def baseline_entries(text: str) -> dict[str, float]:
    """The size baseline's numbers by key; empty when the file does not parse."""
    document = parse_json(text)
    entries = document.get("entries") if isinstance(document, dict) else None
    if not isinstance(entries, dict):
        return {}
    return {str(k): float(v) for k, v in entries.items() if isinstance(v, (int, float))}


def baseline(before: str, after: str) -> list[str]:
    """An entry added to the size baseline, or a number raised; lowering or removing one is always fine."""
    old, new = baseline_entries(before), baseline_entries(after)
    added = [f"adds `{key}` to the size baseline" for key in new if key not in old]
    return added + [f"raises `{k}` ({old[k]:g} -> {new[k]:g})" for k in new if k in old and new[k] > old[k]]
