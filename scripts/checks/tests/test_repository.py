"""Rules of the repository the chart depends on: no client money in git, the design system as published."""

from __future__ import annotations

import hashlib
import re

from parsing import parse_json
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
