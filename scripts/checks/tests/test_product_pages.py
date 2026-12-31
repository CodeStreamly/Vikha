# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The pages that say what Vikha does: each stands in the menu and on its hub, is short, and leads to what is there."""

from __future__ import annotations

import json
from pathlib import Path

import docs_site
import product_pages
import pytest
from card_fakes import make_cards
from card_refs import RUN, UNJUDGED
from parsing import Json, Unparsed

TOP = product_pages.TOP
HUB = "Docs/Product/rent.md"
PAGE = "Docs/Product/rent/late.md"
SOURCE = "https://github.com/CodeStreamly/Vikha/blob/main"
HEAD = "---\ntitle: 'Rent'\ndescription: 'What is paid.'\n---\n\n"
TREE: dict[str, str] = {
    TOP: f"{HEAD}- [Rent](Product/rent.md)\n",
    HUB: f"{HEAD}- [Late](rent/late.md#when)\n\n## Not built yet\n\n- Invoices (VH-24)\n",
    PAGE: f"{HEAD}[The rule]({SOURCE}/rule.ts), [the site](https://example.com/gone.md), [here](#when)\n",
    "rule.ts": "",
}


def make_site(root: Path, changed: dict[str, str | None], rent: Json = None) -> Path:
    """A site with one area; `changed` replaces a file's text, or leaves the file out with None."""
    usual: Json = {"group": "Rent", "root": "Docs/Product/rent", "pages": ["Docs/Product/rent/late"]}
    groups: Json = [{"group": "What Vikha does", "root": "Docs/Product", "pages": [rent or usual]}]
    config: Json = {"navigation": {"groups": groups}}
    (root / "docs.json").write_text(json.dumps(config))
    for name in TREE.keys() | changed.keys():
        text = changed[name] if name in changed else TREE[name]
        if text is not None:
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(text)
    return root


def test_ac5_a_whole_tree_passes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert docs_site.check(make_site(tmp_path, {}), make_cards()) == 0
    assert capsys.readouterr().out == "3 pages and 0 imported files build as MDX\n"


@pytest.mark.parametrize(
    "fault",
    [
        ({PAGE: "Text.\n"}, f"{PAGE}: has no title in its front matter"),
        ({PAGE: "---\ntitle: 'Late'\ndescription: ''\n---\n"}, f"{PAGE}: has no description in its front matter"),
        ({PAGE: HEAD + "a\n" * 36}, f"{PAGE}: 41 lines, over 40: split it by question"),
        ({HUB: HEAD}, f"{PAGE}: {HUB}, its hub, does not link to it"),
        ({TOP: HEAD}, f"{HUB}: {TOP}, its hub, does not link to it"),
        ({"rule.ts": None}, f"{PAGE}: leads to rule.ts, which is not there"),
        ({PAGE: f"{HEAD}[Far](../../far.md)\n"}, f"{PAGE}: leads to Docs/far.md, which is not there"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files (VH-13)\n"}, f"{PAGE}: «Not yet» VH-13 is finished: say what works now"),
        ({PAGE: f"{HEAD}## Not yet\n\nWaits (#110)\n"}, f"{PAGE}: «Not yet» #110 is finished: say what works now"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files (VH-3)\n"}, f"{PAGE}: «Not yet» VH-3 is not among the cards: {RUN}"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files (#3)\n"}, f"{PAGE}: «Not yet» #3 has no card: name the card itself"),
        ({PAGE: f"{HEAD}## Not yet\n\n- Files\n"}, f"{PAGE}: «Not yet» names no card: - Files"),
        ({"Docs/Product/lost.md": HEAD}, "Docs/Product/lost.md: not in the navigation of docs.json"),
    ],
)
def test_ac5_a_page_with_a_fault_is_named_with_its_reason(
    fault: tuple[dict[str, str | None], str], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    changed, finding = fault
    assert docs_site.check(make_site(tmp_path, changed), make_cards()) == 1
    assert finding in capsys.readouterr().err.splitlines()


def test_ac5_forty_lines_and_a_finished_card_elsewhere_on_the_page_pass(tmp_path: Path) -> None:
    text = f"{HEAD}## Not yet\n\n- Files (#240)\n\n## Before\n\n- Dates (VH-11)\n"
    assert docs_site.check(make_site(tmp_path, {PAGE: text + "a\n" * (40 - text.count("\n"))}), make_cards()) == 0


def test_ac4_an_area_whose_group_does_not_open_at_its_hub_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    listed: Json = {"group": "Rent", "pages": ["Docs/Product/rent", "Docs/Product/rent/late"]}
    assert docs_site.check(make_site(tmp_path, {}, listed), make_cards()) == 1
    assert capsys.readouterr().err.splitlines() == [f"{HUB}: a hub, but not the root of a group in docs.json"]


def test_ac5_cards_nobody_can_read_fail_with_the_reason(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert docs_site.check(make_site(tmp_path, {}), Unparsed("no cards")) == 1
    assert capsys.readouterr().err.splitlines() == ["no cards"]


def test_ac5_where_the_cards_are_not_known_a_line_still_names_one(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = make_site(tmp_path, {PAGE: f"{HEAD}## Not yet\n\n- Files (VH-999)\n- Dates\n"})
    assert docs_site.check(root, None) == 1
    out, err = capsys.readouterr()
    assert err.splitlines() == [f"{PAGE}: «Not yet» names no card: - Dates"]
    assert out.splitlines()[0] == UNJUDGED
