# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Rules of the repository the chart depends on: no client money in git, the design system as published."""

from __future__ import annotations

import hashlib
import re
import subprocess

from card_refs import FILE
from parsing import firsts, group, parse_json
from repo import ROOT, repository_files

DS = ROOT / "apps/gantt/design-system"
# keys of the PM's payments file and of money records: none of them may sit in a tracked file
MONEY_KEYS = re.compile(r'"(received_usd|amount_usd|paid_when_received_share|rates_to_usd)"\s*:\s*[\d{]')
# invented on purpose: the tests' fixtures, and the example of a copy's payments file (Acme, Lumen Works)
INVENTED = ("apps/gantt/server/test/fixtures/", "deploy/examples/payments.json")
# the folders of the former board's copy, beside the cards' file
FORMER_BOARD = ("Design", "Backlog", "In Progress", "Blocked", "Paused", "Done")
TEXT = (".json", ".js", ".ts", ".py", ".md", ".toml", ".csv", ".txt")


def tracked() -> list[str]:
    """The repository's files that exist in the working tree, relative to its root."""
    return [path.relative_to(ROOT).as_posix() for path in repository_files() if path.is_file()]


def test_nothing_kept_of_the_tasks_is_tracked() -> None:
    kept = [FILE, *(f"Docs/Tasks/{folder}/0 A task.md" for folder in FORMER_BOARD)]
    ignored = subprocess.run(
        ["git", "check-ignore", "--no-index", *kept], cwd=ROOT, capture_output=True, text=True, check=False
    ).stdout.splitlines()
    assert ([f for f in tracked() if f.startswith("Docs/Tasks/")], ignored) == ([], kept)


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


def test_every_token_the_design_system_reads_is_served() -> None:
    bundle_css, bundle_js = (DS / "bundle.css").read_text(), (DS / "bundle.js").read_text()
    read = set(firsts(USED_IN_CSS, bundle_css)) | set(firsts(READ_IN_JS, bundle_js)) | BUILT
    served = set(firsts(DEFINED_IN_CSS, (DS / "tokens.css").read_text() + bundle_css))
    assert sorted(BUILT - served) == [], "tokens.css lacks the zoom-* or icon-* tokens the bundle builds by name"
    missing = read - served - set(firsts(SET_INLINE, bundle_js))
    assert missing == set(), f"tokens the design system reads and the page never defines: {sorted(missing)}"


def test_every_font_the_design_system_names_is_vendored() -> None:
    named = set(firsts(re.compile(r"url\((fonts/[^)]+)\)"), (DS / "bundle.css").read_text()))
    absent = sorted(name for name in named if not (DS / name).is_file())
    assert len(named) == 18
    assert absent == [], f"fonts bundle.css names that design-system/fonts/ lacks: {absent}"


def test_the_readme_names_the_wallet_the_page_shows() -> None:
    support = (ROOT / "apps/gantt/web/src/domain/support.ts").read_text()
    address = re.search(r"address: '(T[1-9A-HJ-NP-Za-km-z]{33})'", support)
    assert address is not None
    assert [address[1], "coin: 'USDT'" in support, "network: 'TRC20'" in support] == [
        "TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3",
        True,
        True,
    ]
    readme = (ROOT / "README.md").read_text()
    assert [f"**USDT TRC20:** `{address[1]}`" in readme, f"tronscan.org/address/{address[1]}/" in readme] == [
        True,
        True,
    ]


def test_the_page_sends_a_security_hole_to_the_address_security_md_names() -> None:
    feedback = (ROOT / "apps/gantt/web/src/domain/feedback.ts").read_text()
    email = re.search(r"securityEmail: '([^']+)'", feedback)
    assert email is not None
    assert group(email) == "info@codestreamly.com"
    assert f"by e-mail to **{group(email)}**" in (ROOT / "SECURITY.md").read_text()
