"""The ways a change to a quality configuration makes a check weaker, each a function of the text before and after.

`config_guard.py` picks the detectors that fit the file and names every weakening they find:

- `severity`: fewer `'error'` entries, or more `'warn'` / `'off'` / `'info'` / `'ignore'` ones;
- `flags` and `numbers` (`config_numbers.py`): a strictness switch moved to its weak side, a ceiling raised, a floor
  lowered, either removed;
- `lists`: an entry added to an ignore, exclude, omit, skip or allow list, a per-file ignore, a mypy override;
- `stages`: a stage of `scripts/quality.sh` removed or its command changed;
- `hooks`: a hook of `.claude/settings.json` removed, or every hook switched off;
- `baseline`: an entry added to the size baseline, or its number raised (lowering is the point of it).
"""

from __future__ import annotations

import re
from collections import Counter

from parsing import count, firsts, group, groups, parse_json
from repo import ROOT

LIST_WORDS = re.compile(r"ignore|exclude|omit|skip|allowunmatched|passwithnotests|pathnot|per-file")
ANY_KEY = re.compile(r"""["']?([\w@-]+)["']?\s*[:=]""")
INLINE_LIST = re.compile(r"""["']?([\w.@/-]+)["']?\s*[:=]\s*\[([^\]\n]*)(\]?)""")
QUOTED = re.compile(r"""["']([^"'\n]+)["']""")
CLI_FLAG = re.compile(r"(?<![\w-])--((?:[\w-]*-)?(?:strict|coverage|at-least|check|fail|max-warnings|error)[\w-]*)")
STAGE = re.compile(r'^\s*"([\w:-]+)\|([^|]*)\|(.*)"\s*$', re.MULTILINE)


def severity(before: str, after: str) -> list[str]:
    """Fewer `'error'` entries, or more weak ones."""
    error, weak = re.compile(r"""["']error["']"""), re.compile(r"""["'](?:warn|off|info|ignore)["']""")
    errors = (count(error, before), count(error, after))
    weaks = (count(weak, before), count(weak, after))
    if errors[1] < errors[0]:
        return [f"a rule severity lowered ('error' entries {errors[0]} -> {errors[1]})"]
    if weaks[1] > weaks[0]:
        return [f"a rule set to warn/off/info/ignore ({weaks[0]} -> {weaks[1]} such entries)"]
    return []


def entries_of(text: str) -> list[str]:
    """The quoted entries of a piece of a list, or the piece itself when nothing in it is quoted."""
    code = text.split("#", 1)[0]
    return firsts(QUOTED, code) or ([code.strip()] if code.strip() not in {"", "[", "]", "],"} else [])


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
        key = group(match, 1)
        if ignoring(state["table"], key):
            found += [(f"{state['table']} {key}", entry) for entry in firsts(QUOTED, group(match, 2))]
        state["open"] = "" if group(match, 3) else key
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
    scalar = next((k for k in firsts(ANY_KEY, line) if ignoring(state["table"], k)), None)
    if scalar is not None:
        if not re.sub(r"^[^:=]*[:=]", "", line, count=1).strip():
            state.update(open=scalar, ini="ini")
        return [(f"{state['table']} {scalar}", line.strip())]
    return [(state["table"], e) for e in firsts(QUOTED, line)] if ignoring(state["table"], "") else []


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
    old = {name: command for name, _, command in groups(STAGE, before)}
    new = {name: command for name, _, command in groups(STAGE, after)}
    gone = [f"removes the stage `{name}`" for name in old if name not in new]
    return gone + [f"changes the command of the stage `{n}`" for n in old if n in new and not kept(old[n], new[n])]


HIDES = re.compile(r"\|\||;|&(?!&)|(?<!&)&|\n")  # what lets a failure before it pass: `||`, `;`, a lone `&`, a line


def kept(before: str, after: str) -> bool:
    """Is the new command the old one, or the old one followed by `&& <more>` that cannot hide its failure?"""
    more = after.removeprefix(before + " && ") if after.startswith(before + " && ") else None
    return after == before or (more is not None and not HIDES.search(more))


def cli_flags(before: str, after: str) -> list[str]:
    """A command-line switch that makes a tool strict (`--strict`, `--check-coverage`, `--max-warnings`...) removed."""
    old, new = Counter(firsts(CLI_FLAG, before)), Counter(firsts(CLI_FLAG, after))
    return [f"removes `--{flag}`" for flag in old if new[flag] < old[flag]]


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
    for event, listed in events.items() if isinstance(events, dict) else []:
        for entry in listed if isinstance(listed, list) else []:
            matcher = entry.get("matcher", "") if isinstance(entry, dict) else ""
            hooks = entry.get("hooks") if isinstance(entry, dict) else None
            found |= {
                f"{event} {tool}: {str(h.get('command')).replace(LAUNCHER, '')}"
                for h in (hooks if isinstance(hooks, list) else [])
                if isinstance(h, dict)
                for tool in tools(str(matcher))
            }
    return found


EXACT = re.compile(r"[A-Za-z0-9_-]+(?:\|[A-Za-z0-9_-]+)*")  # names Claude Code reads as exact in every version


def tools(matcher: str) -> list[str]:
    """Each exact tool name of a `|` list matcher (`Write|Edit`), so a widened list removes no hook. Anything else
    stays whole: a regular expression, an empty matcher, and a list with commas or spaces, which Claude Code before
    v2.1.191 read as a regular expression that matches nothing."""
    return matcher.split("|") if EXACT.fullmatch(matcher) else [matcher]


# A hook started through `guard_run.py` is the same hook: the launcher runs the script as it is and only keeps the
# repair of the checks open when a guard crashes
LAUNCHER = '"$CLAUDE_PROJECT_DIR/scripts/checks/guard_run.py" '


# Our hooks the shared core replaces under the same name, each once its section is on in `.claude/agents-core.toml`
# (a file only the owner's yes changes)
CORE_TWINS = re.compile(
    r'"\$CLAUDE_PROJECT_DIR/scripts/checks/(git_guard|git_state|pr_review|weakened_tests)\.py" hook$'
)


def replaced(command: str, core: str) -> bool:
    """Is this removed hook a twin whose core hook is on?"""
    twin = CORE_TWINS.search(command)
    return twin is not None and re.search(rf"^\[{twin.group(1)}\]", core, re.MULTILINE) is not None


def hooks(before: str, after: str, core: str | None = None) -> list[str]:
    """A hook removed (unless the core now runs it), every hook switched off, or settings that no longer parse."""
    old, new = hook_commands(before), hook_commands(after)
    if new is None:
        return ["the settings are no longer a JSON object"] if old is not None else []
    if core is None:
        toml = ROOT / ".claude" / "agents-core.toml"
        core = toml.read_text(encoding="utf-8") if toml.is_file() else ""
    gone = [command for command in sorted((old or set()) - new) if not replaced(command, core)]
    found = [f"removes the hook {command}" for command in gone]
    return found + (["switches every hook off (disableAllHooks)"] if '"disableAllHooks": true' in after else [])


def permission_rules(text: str) -> set[str]:
    """Every deny and ask rule of a Claude Code settings file, as `deny Edit(...)`; none when it does not parse."""
    document = parse_json(text)
    permissions = document.get("permissions") if isinstance(document, dict) else None
    found: set[str] = set()
    for kind in ("deny", "ask"):
        listed = permissions.get(kind) if isinstance(permissions, dict) else None
        found |= {f"{kind} {rule}" for rule in (listed if isinstance(listed, list) else []) if isinstance(rule, str)}
    return found


def permissions(before: str, after: str) -> list[str]:
    """A deny or ask rule removed from the permissions (an agent's edit of a guard then goes unasked)."""
    return [
        f"removes the permission rule `{rule}`" for rule in sorted(permission_rules(before) - permission_rules(after))
    ]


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
