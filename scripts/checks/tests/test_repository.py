"""Rules of the repository the chart depends on: no client money in git, the design system as published."""

from __future__ import annotations

import hashlib
import re

from parsing import Json, Unparsed, firsts, parse_json
from repo import ROOT, repository_files

DS = ROOT / "apps/gantt/design-system"
# keys of the PM's payments file and of money records: none of them may sit in a tracked file
MONEY_KEYS = re.compile(r'"(received_usd|amount_usd|paid_when_received_share|rates_to_usd)"\s*:\s*[\d{]')
# invented on purpose: the tests' fixtures, and the seed development runs on (Acme, Lumen Works)
INVENTED = ("apps/gantt/server/test/fixtures/", "apps/gantt/seed/")
TEXT = (".json", ".js", ".ts", ".py", ".md", ".toml", ".csv", ".txt")


def tracked() -> list[str]:
    """The repository's files that exist in the working tree, relative to its root."""
    return [path.relative_to(ROOT).as_posix() for path in repository_files() if path.is_file()]


def test_no_payments_file_is_tracked() -> None:
    bad = [f for f in tracked() if re.search(r"(^|/)payments[^/]*\.json$", f) and not f.startswith(INVENTED)]
    assert not bad, f"a payments file is in git: {bad}"


def test_no_money_records_in_tracked_files() -> None:
    bad = []
    for f in tracked():
        path = ROOT / f
        if f.startswith(INVENTED) or not f.endswith(TEXT):
            continue
        if MONEY_KEYS.search(path.read_text(errors="ignore")):
            bad.append(f)
    assert not bad, f"money records in git: {bad}"


def test_design_system_files_are_the_published_version() -> None:
    version = parse_json((DS / "VERSION.json").read_text())
    assert isinstance(version, dict)
    digests = version["sha256"]
    assert isinstance(digests, dict)
    for name, digest in digests.items():
        assert hashlib.sha256((DS / name).read_bytes()).hexdigest() == digest, f"{name} differs from the drop"


# what the design system's code reads of the tokens, and what defines one
USED_IN_CSS = re.compile(r"var\(--([\w-]+)")
READ_IN_JS = re.compile(r"token(?:Px|Ms|Raw)\('([\w-]+)'\)")
SET_INLINE = re.compile(r"'--([\w-]+)'")
DEFINED_IN_CSS = re.compile(r"--([\w-]+)\s*:")
# names the bundle builds from a prefix (`'zoom-' + zoom`, `'icon-' + size`), written out from index.d.ts
BUILT = {f"zoom-{z}" for z in ("day", "week", "month", "quarter")} | {
    f"icon-{s}" for s in ("xs", "s", "m", "l", "xl", "xxl")
}


def token_names(document: Json) -> set[str]:
    """Every token's name in tokens.json: each object with a `name` and a `value`, at any depth."""
    if isinstance(document, list):
        return set().union(*(token_names(item) for item in document))
    if not isinstance(document, dict):
        return set()
    name = document.get("name")
    own = {name} if isinstance(name, str) and "value" in document else set()
    return own.union(*(token_names(value) for value in document.values()))


def test_every_token_the_design_system_reads_is_served() -> None:
    bundle_css, bundle_js = (DS / "bundle.css").read_text(), (DS / "bundle.js").read_text()
    tokens = parse_json((DS / "tokens.json").read_text())
    assert not isinstance(tokens, Unparsed)
    read = set(firsts(USED_IN_CSS, bundle_css)) | set(firsts(READ_IN_JS, bundle_js)) | BUILT
    served = set(firsts(DEFINED_IN_CSS, (DS / "tokens.css").read_text() + bundle_css)) | token_names(tokens)
    missing = read - served - set(firsts(SET_INLINE, bundle_js))
    assert missing == set(), f"tokens the design system reads and the page never defines: {sorted(missing)}"


def test_every_font_the_design_system_names_is_vendored() -> None:
    named = set(firsts(re.compile(r"url\((fonts/[^)]+)\)"), (DS / "bundle.css").read_text()))
    absent = sorted(name for name in named if not (DS / name).is_file())
    assert len(named) == 18
    assert absent == [], f"fonts bundle.css names that design-system/fonts/ lacks: {absent}"
