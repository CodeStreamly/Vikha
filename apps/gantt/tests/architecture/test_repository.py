"""Rules of the repository the chart depends on: no client money in git, the design system as published."""

import hashlib
import re
import subprocess
from pathlib import Path
from typing import TypedDict

from pydantic import TypeAdapter

REPO = Path(__file__).resolve().parents[4]
DS = Path(__file__).resolve().parents[2] / "design-system"
# keys of the PM's payments file and of money records: none of them may sit in a tracked file
MONEY_KEYS = re.compile(r'"(received_usd|amount_usd|paid_when_received_share|rates_to_usd)"\s*:\s*[\d{]')
FIXTURES = "apps/gantt/tests/fixtures/"


def tracked() -> list[str]:
    out = subprocess.run(["git", "ls-files"], cwd=REPO, capture_output=True, text=True, check=True).stdout
    return [f for f in out.splitlines() if f]


def test_no_payments_file_is_tracked() -> None:
    bad = [f for f in tracked() if re.search(r"(^|/)payments[^/]*\.json$", f) and not f.startswith(FIXTURES)]
    assert not bad, f"a payments file is in git: {bad}"


def test_no_money_records_in_tracked_files() -> None:
    bad = []
    for f in tracked():
        if f.startswith(FIXTURES) or not f.endswith((".json", ".js", ".py", ".md", ".toml", ".csv", ".txt")):
            continue
        text = (REPO / f).read_text(errors="ignore")
        if MONEY_KEYS.search(text):
            bad.append(f)
    assert not bad, f"money records in git: {bad}"


class Version(TypedDict):
    version: str
    sha256: dict[str, str]


def test_design_system_files_are_the_published_version() -> None:
    v = TypeAdapter(Version).validate_json((DS / "VERSION.json").read_bytes())
    for name, digest in v["sha256"].items():
        assert hashlib.sha256((DS / name).read_bytes()).hexdigest() == digest, f"{name} differs from {v['version']}"
