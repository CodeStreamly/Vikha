# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The documentation site's pages build: what Mintlify would refuse is caught before a push publishes it.

Mintlify reads every page as MDX. Each page `docs.json` names must exist as `<page>.mdx` or `<page>.md`; it must not
be a README, CONTRIBUTING, LICENSE or CHANGELOG file, which Mintlify never publishes, nor a symlink, which it does
not publish either; an import of such a file renders empty. The site links to those files on GitHub instead (the
home page's cards, docs.json's anchors). Neither the page nor a file it imports may hold an HTML comment, a syntax
error in MDX (Mintlify's docs: comments), outside fenced code. A Markdown comment, `[//]: # 'text'`, reads on GitHub
and in MDX alike. Run as the quality stage `docs-site`, with what `product_pages.py` asks of the pages that say what
Vikha does.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import product_pages
from card_refs import UNJUDGED, Known, known_cards
from parsing import Json, Unparsed, firsts, parse_json
from repo import ROOT, report

CONFIG = "docs.json"
SKIPPED = frozenset({"README.md", "CONTRIBUTING.md", "LICENSE.md", "CHANGELOG.md"})  # Mintlify's own ignore list
SKIP = "is a file Mintlify never publishes (as a page, an import or a symlink): link to it on GitHub"
IMPORT = re.compile(r"^import \w+ from ['\"]/([^'\"]+\.mdx?)['\"];?$", re.MULTILINE)
NAVIGATION = frozenset({"navigation", "groups", "pages", "root"})  # the keys that hold pages
FENCE = re.compile(r"^\s*(```|~~~)")


def pages(node: Json) -> list[str]:
    """Every page a navigation node names, groups within groups included."""
    if isinstance(node, str):
        return [node]
    if isinstance(node, list):
        return [page for item in node for page in pages(item)]
    if isinstance(node, dict):
        return [page for key, value in node.items() if key in NAVIGATION for page in pages(value)]
    return []


def roots(node: Json) -> list[str]:
    """Every page a group of the navigation opens at."""
    if isinstance(node, list):
        return [root for item in node for root in roots(item)]
    if isinstance(node, dict):
        within = [root for value in node.values() for root in roots(value)]
        own = node.get("root")
        return [own, *within] if isinstance(own, str) else within
    return []


def comments(relative: str, text: str) -> list[str]:
    """An HTML comment outside fenced code, one finding per line."""
    found, fenced = [], False
    for row, line in enumerate(text.splitlines(), 1):
        if FENCE.match(line):
            fenced = not fenced
        elif not fenced and "<!--" in line:
            found.append(f"{relative}:{row}: an HTML comment, which MDX cannot parse: write [//]: # 'text'")
    return found


def page_problems(page: str, root: Path) -> tuple[list[str], int]:
    """What is wrong with one page and the files it imports, and how many files it imports."""
    path = next((root / f"{page}{suffix}" for suffix in (".mdx", ".md") if (root / f"{page}{suffix}").is_file()), None)
    if path is None:
        return [f"{CONFIG}: page {page} has no {page}.mdx or {page}.md"], 0
    if path.name in SKIPPED or path.is_symlink():
        return [f"{path.relative_to(root).as_posix()} {SKIP}"], 0
    text = path.read_text(encoding="utf-8")
    imported = firsts(IMPORT, text)
    problems = comments(path.relative_to(root).as_posix(), text)
    for name in imported:
        target = root / name
        if Path(name).name in SKIPPED:
            problems.append(f"{name} {SKIP}")
        elif target.is_file():
            problems += comments(name, target.read_text(encoding="utf-8"))
        else:
            problems.append(f"{name}: missing")
    return problems, len(imported)


def check(root: Path, cards: Known) -> int:
    """The stage, over the site in `root`, by the cards given."""
    if cards is None:
        print(UNJUDGED)
    config = parse_json((root / CONFIG).read_text(encoding="utf-8"))
    if isinstance(config, Unparsed):
        return report([f"{CONFIG}: {config.reason}"], "the docs site's config does not parse")
    named, problems, imports = pages(config), [], 0
    for page in named:
        found, count = page_problems(page, root)
        problems += found
        imports += count
    problems += product_pages.problems(root, product_pages.Menu(named, roots(config)), cards)
    return report(problems, f"{len(named)} pages and {imports} imported file{'s' * (imports != 1)} build as MDX")


if __name__ == "__main__":
    sys.exit(check(ROOT, known_cards(ROOT)))
