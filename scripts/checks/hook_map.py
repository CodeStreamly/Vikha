# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The table of hooks in `Docs/Quality.md` is drawn from the hooks themselves, so it cannot drift from them.

Between `[//]: # 'hooks:start'` and `[//]: # 'hooks:end'` it lists every hook `.claude/settings.json` wires: the event,
the matcher (and its `if`), the script and its argument, the level and the first line of the script's docstring
(for a hook of type `prompt`, the first sentence of its prompt).
The level is the script's own `LEVEL` (or `LEVELS`, by argument): `deny` refuses the call, `ask` puts it to the
person, `nudge` lets it through and tells the agent what to fix. A script without one is `nudge` on the events that
only add context and an error elsewhere. Reading is static (`ast`): nothing of a script runs.

- `uv run python scripts/checks/hook_map.py` (the quality stage `hooks`) fails when the table is stale, a hook names
  a script that does not exist, or a script has no docstring or no level.
- `... hook_map.py write` draws the table again.
"""

from __future__ import annotations

import ast
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from parsing import Json, parse_json
from repo import ROOT, report

DOC = "Docs/Quality.md"
START, END = "[//]: # 'hooks:start'", "[//]: # 'hooks:end'"  # Markdown comments that MDX (the docs site) also reads
SCRIPT = re.compile(r"scripts/checks/(?!guard_run\.py)(\w+\.py)\"?\s*(\w*)")  # the script guard_run.py launches
CONTEXT_ONLY = frozenset({"SessionStart", "UserPromptSubmit", "PostToolUse", "PreCompact"})
HEADER = ("Event", "Matcher", "Script", "Level", "What it does")


@dataclass(frozen=True)
class Hook:
    """One hook as settings.json wires it."""

    event: str
    matcher: str
    script: str
    argument: str
    prompt: str = ""


def hooks(root: Path) -> list[Hook]:
    """Every command hook of `.claude/settings.json`, in its order."""
    settings = parse_json((root / ".claude/settings.json").read_text(encoding="utf-8"))
    events = settings.get("hooks") if isinstance(settings, dict) else None
    found: list[Hook] = []
    for event, groups in events.items() if isinstance(events, dict) else []:
        for group in groups if isinstance(groups, list) else []:
            entries = group.get("hooks") if isinstance(group, dict) else None
            matcher = str(group.get("matcher") or "*") if isinstance(group, dict) else ""
            for entry in entries if isinstance(entries, list) else []:
                found += hook_of(event, f"`{matcher}`".replace("|", "`, `"), entry)
    return found


def hook_of(event: str, matcher: str, entry: Json) -> list[Hook]:
    """The hook one settings entry runs, as a one-item list (none for an entry that names no check)."""
    command = entry.get("command") if isinstance(entry, dict) else None
    prompt = entry.get("prompt") if isinstance(entry, dict) else None
    if isinstance(prompt, str):
        return [Hook(event, matcher, "", "", prompt)]
    found = SCRIPT.search(command) if isinstance(command, str) else None
    condition = entry.get("if") if isinstance(entry, dict) else None
    where = (
        f"{matcher} ({condition.removeprefix('Bash(').removesuffix(')')})" if isinstance(condition, str) else matcher
    )
    return [Hook(event, where, found.group(1), found.group(2))] if found else []


def literal(node: ast.expr | None) -> str | dict[str, str] | None:
    """A string constant, or a dict of string constants; None for anything else."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if not isinstance(node, ast.Dict):
        return None
    found: dict[str, str] = {}
    for key, value in zip(node.keys, node.values, strict=True):
        text = literal(value)
        if isinstance(key, ast.Constant) and isinstance(key.value, str) and isinstance(text, str):
            found[key.value] = text
    return found


def facts(path: Path) -> tuple[str, str | dict[str, str] | None]:
    """A script's docstring's first line and its declared level, read without running it."""
    module = ast.parse(path.read_text(encoding="utf-8"))
    doc = (ast.get_docstring(module) or "").split("\n")[0]
    levels = [
        literal(node.value)
        for node in module.body
        if isinstance(node, ast.Assign)
        for target in node.targets
        if isinstance(target, ast.Name) and target.id in {"LEVEL", "LEVELS"}
    ]
    return doc, levels[0] if levels else None


def row(hook: Hook, root: Path) -> tuple[list[str], list[str]]:
    """The table row of one hook, and what is wrong with it."""
    if hook.prompt:  # a prompt hook's model answers ok or not; on Stop, not ok feeds the reason back: a nudge
        return [hook.event, hook.matcher, "type `prompt`", "nudge", hook.prompt.split(". ")[0] + "."], []
    path = root / "scripts/checks" / hook.script
    if not path.is_file():
        return [], [f"{hook.event} {hook.matcher}: scripts/checks/{hook.script} does not exist"]
    doc, declared = facts(path)
    level = declared.get(hook.argument) if isinstance(declared, dict) else declared
    if level is None and hook.event in CONTEXT_ONLY:
        level = "nudge"
    problems = [f"scripts/checks/{hook.script} has no docstring"] if not doc else []
    problems += [f"scripts/checks/{hook.script} declares no LEVEL for {hook.event}"] if level is None else []
    script = f"`{hook.script}{' ' + hook.argument if hook.argument and hook.argument != 'hook' else ''}`"
    return [hook.event, hook.matcher, script, level or "", doc], problems


def table(rows: list[list[str]]) -> str:
    """A Markdown table padded the way Prettier pads one, so formatting leaves it alone."""
    widths = [max(3, *(len(r[i]) for r in [list(HEADER), *rows])) for i in range(len(HEADER))]

    def line(cells: list[str]) -> str:
        return "| " + " | ".join(cell.ljust(width) for cell, width in zip(cells, widths, strict=True)) + " |"

    return "\n".join([line(list(HEADER)), "| " + " | ".join("-" * w for w in widths) + " |", *map(line, rows)])


def drawn(root: Path) -> tuple[str | None, list[str]]:
    """`Docs/Quality.md` with the table drawn in (None without the markers), and the problems found."""
    rows, problems = [], []
    for hook in hooks(root):
        cells, wrong = row(hook, root)
        rows += [cells] if cells else []
        problems += wrong
    text = (root / DOC).read_text(encoding="utf-8")
    start, end = text.find(START), text.find(END)
    if start < 0 or end < start:
        return None, [*problems, f"{DOC} has no `{START}` ... `{END}` block"]
    return text[: start + len(START)] + "\n\n" + table(rows) + "\n\n" + text[end:], problems


def main(argv: list[str], root: Path = ROOT) -> int:
    """The stage (no argument) or `write`."""
    expected, problems = drawn(root)
    if problems or expected is None:
        return report(problems, f"{len(problems)} problems in the hooks; {DOC} left as it was")
    if argv[1:] == ["write"]:
        (root / DOC).write_text(expected, encoding="utf-8")
        return report([], f"the hooks table drawn into {DOC}")
    if expected != (root / DOC).read_text(encoding="utf-8"):
        return report([f"{DOC}'s hooks table differs from the hooks: run hook_map.py write"], "the table is stale")
    return report([], f"{len(hooks(root))} hooks, the table is current")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
