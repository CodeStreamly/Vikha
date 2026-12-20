# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The rules are a graph of small files, one rule each: the quality stage `rules`, and the picture of that graph.

Each Markdown file under `.claude/rules/` is one rule (`.claude/rules/agents/writing-rules.md`). The stage fails:

- a rule longer than `LIMIT` lines, front matter included: this constant is the one place the limit lives;
- a rule that does not start with its heading (`# <the rule>`, the first line after the front matter) or holds a
  second top-level heading outside a code block;
- a link to a rule that does not exist. A link is `<folder>/<name>.md` where the folder is a folder of
  `.claude/rules/`, written bare or after `.claude/rules/`; `Docs/Quality.md` or a skill's file is no link;
- an orphan: a rule that can never reach an agent. Claude Code reads a rule with no `paths:` every session, and one
  with `paths:` when a file they match is touched; an agent reaches any rule through a link from a rule it read. So
  an orphan is a rule no other rule links to whose `paths:` match no file of the repository (or that has `paths:`
  with no pattern in them): it never loads and nothing points to it;
- what every session reads over its budget (`rules_budget.py`);
- the picture `PICTURE` behind the files. It is drawn from the rules alone (each rule a node, grouped by its folder,
  each link an edge) by `COMMAND`; the stage draws it in memory and compares.

`paths:` patterns match as Claude Code's memory docs say: `*` within a folder, `**` across folders, `{a,b}` either,
a pattern with no slash at any depth, one that starts with `/` only at the root.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path

from parsing import firsts, group
from repo import ROOT, report, repository_files, text_of
from rules_budget import always_problems, entry_problems

LIMIT = 40  # the longest a rule may be, in lines: change it here and nowhere else
RULES = ".claude/rules"
PICTURE = "Docs/Rules-graph.md"
COMMAND = "`uv run python scripts/checks/rules_graph.py --write`"
LINK = re.compile(r"(?:(?<![\w./-])|(?<=\.claude/rules/))([a-z][a-z0-9-]*/[a-z0-9][a-z0-9-]*\.md)")
HEADING = re.compile(r"^# \S")
FENCE = re.compile(r"^\s*(```|~~~)")
ITEM = re.compile(r"^\s+-\s+(.+?)\s*$")
GLOB = re.compile(r"\*\*/|\*\*|\*|\?|\{([^}]*)\}|[^*?{]+|\{")
GLOB_PARTS = {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}


@dataclass(frozen=True)
class Rule:
    """One rule file: its name under the rules folder, its lines, its `paths:` (None: read every session), its body's
    first line and its links as (line, rule name)."""

    name: str
    lines: tuple[str, ...]
    paths: tuple[str, ...] | None
    body: int
    links: tuple[tuple[int, str], ...]

    @property
    def where(self) -> str:
        return f"{RULES}/{self.name}"


def unquoted(text: str) -> str:
    """A YAML scalar without its quotes."""
    return text.strip().strip("'\"").strip()


def front_matter(lines: tuple[str, ...]) -> tuple[int, tuple[str, ...] | None]:
    """The index of the first line after the front matter, and its `paths:` (None when it names none)."""
    if not lines or lines[0] != "---" or "---" not in lines[1:]:
        return 0, None
    end = lines.index("---", 1)
    paths: list[str] | None = None
    for line in lines[1:end]:
        if line.startswith("paths:"):
            inline = line.removeprefix("paths:").strip()
            paths = [unquoted(part) for part in inline.split(",") if unquoted(part)]
        elif paths is not None:
            paths += [unquoted(item) for item in firsts(ITEM, line)]
    return end + 1, None if paths is None else tuple(paths)


def read_rule(path: Path, folders: frozenset[str], rules: Path) -> Rule:
    """The rule in `path`, its links kept to the rules' own folders."""
    lines = tuple((text_of(path) or "").splitlines())
    body, paths = front_matter(lines)
    links = [
        (row, target)
        for row, line in enumerate(lines, 1)
        for target in firsts(LINK, line)
        if target.split("/", 1)[0] in folders
    ]
    return Rule(path.relative_to(rules).as_posix(), lines, paths, body, tuple(links))


def read_rules(root: Path) -> list[Rule]:
    """Every rule under the rules folder of `root`, by name."""
    rules = root / RULES
    folders = frozenset(path.name for path in rules.iterdir() if path.is_dir())
    return [read_rule(path, folders, rules) for path in sorted(rules.rglob("*.md"))]


def top_headings(rule: Rule) -> list[int]:
    """The line of each top-level heading of the body, code blocks left out."""
    rows: list[int] = []
    fenced = False
    for row, line in enumerate(rule.lines[rule.body :], rule.body + 1):
        if FENCE.match(line):
            fenced = not fenced
        elif not fenced and HEADING.match(line):
            rows.append(row)
    return rows


def shape_problems(rule: Rule) -> list[str]:
    """The rule's length and headings, against one short rule per file."""
    found: list[str] = []
    if len(rule.lines) > LIMIT:
        found.append(f"{rule.where}:{len(rule.lines)}: {len(rule.lines)} lines, over the limit of {LIMIT} (split it)")
    first = next((row for row, line in enumerate(rule.lines[rule.body :], rule.body + 1) if line.strip()), None)
    headings = top_headings(rule)
    if first is None or first not in headings:
        found.append(f"{rule.where}:{first or 1}: does not start with its heading (`# <the rule>`)")
    found += [f"{rule.where}:{row}: a second top-level heading: one rule per file" for row in headings[1:]]
    return found


def glob_regex(glob: str) -> re.Pattern[str]:
    """A `paths:` pattern as a regular expression over a path relative to the repository."""
    anchored = glob.startswith("/") or "/" in glob.rstrip("/")
    parts: list[str] = []
    for match in GLOB.finditer(glob.removeprefix("/")):
        token, braces = group(match, 0), group(match, 1)
        if braces:
            parts.append("(?:" + "|".join(re.escape(choice) for choice in braces.split(",")) + ")")
        else:
            parts.append(GLOB_PARTS.get(token, re.escape(token)))
    return re.compile(("" if anchored else "(?:.*/)?") + "".join(parts))


def matches(glob: str, path: str) -> bool:
    """Does Claude Code load a rule with this `paths:` pattern when `path` is touched?"""
    return glob_regex(glob).fullmatch(path) is not None


def orphans(rules: list[Rule], files: list[str]) -> list[str]:
    """Each rule that never loads (its `paths:` match no file) and that no other rule links to."""
    linked = {target for rule in rules for _, target in rule.links if target != rule.name}
    found: list[str] = []
    for rule in rules:
        if rule.paths is None or rule.name in linked:
            continue
        if not any(matches(glob, path) for glob in rule.paths for path in files):
            why = "no rule links it and its `paths:` match no file, so it never loads"
            found.append(f"{rule.where}:1: an orphan: {why}")
    return found


def problems(rules: list[Rule], files: list[str]) -> list[str]:
    """Everything the stage finds in the rules, the picture left aside."""
    names = {rule.name for rule in rules}
    found = [line for rule in rules for line in shape_problems(rule)]
    found += [
        f"{rule.where}:{row}: links `{target}`, which is no rule"
        for rule in rules
        for row, target in rule.links
        if target not in names
    ]
    return found + orphans(rules, files)


def node(name: str) -> str:
    """A rule's id in the picture."""
    return re.sub(r"[^a-z0-9]+", "_", name.removesuffix(".md"))


def folder_order(folder: str) -> tuple[bool, str]:
    """Folders by name, the rules at the top of the rules folder last."""
    return folder == "", folder


def picture(rules: list[Rule]) -> str:
    """The graph of the rules as a Mermaid flowchart in Markdown: a subgraph per folder, an edge per link."""
    by_folder: dict[str, list[str]] = {}
    for rule in rules:
        folder, _, _ = rule.name.rpartition("/")
        by_folder.setdefault(folder, []).append(rule.name)
    lines = ["flowchart LR"]
    for folder in sorted(by_folder, key=folder_order):
        names = by_folder[folder]
        drawn = [f'{node(name)}["{name.rpartition("/")[2].removesuffix(".md")}"]' for name in names]
        if folder:
            lines += [f'  subgraph dir_{node(folder)} ["{folder}"]', *[f"    {n}" for n in drawn], "  end"]
        else:
            lines += [f"  {n}" for n in drawn]
    known = {rule.name for rule in rules}
    edges = sorted({(rule.name, target) for rule in rules for _, target in rule.links if target in known})
    lines += [f"  {node(source)} --> {node(target)}" for source, target in edges if source != target]
    intro = (
        f"Drawn from `{RULES}/` by {COMMAND}; the stage `rules` fails while it is behind the files. Each rule is a"
        " node, grouped by its folder; an arrow goes from a rule to a rule it links."
    )
    return "\n".join(["# The rules' graph", "", intro, "", "```mermaid", *lines, "```", ""])


def check(root: Path, files: list[str], *, write: bool) -> int:
    """The stage over the rules of `root`; with `write`, the picture is drawn again first."""
    rules = read_rules(root)
    always = {rule.where: sum(len(line) + 1 for line in rule.lines) for rule in rules if rule.paths is None}
    found = problems(rules, files) + always_problems(always) + entry_problems(root)
    drawn = picture(rules)
    target = root / PICTURE
    if write:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(drawn, encoding="utf-8")
    elif text_of(target) != drawn:
        found.append(f"{PICTURE}:1: the picture is behind the rules: run {COMMAND}")
    return report(found, f"{len(rules)} rules, {len(found)} findings")


def main(arguments: list[str]) -> int:
    files = [path.relative_to(ROOT).as_posix() for path in repository_files()]
    return check(ROOT, files, write="--write" in arguments)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
