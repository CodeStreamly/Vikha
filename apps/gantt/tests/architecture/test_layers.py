"""The domain reads no clock (import-linter, in pyproject.toml, checks it imports no I/O)."""

from pathlib import Path

import pytest

DOMAIN = Path(__file__).resolve().parents[2] / "gantt" / "domain"


@pytest.mark.parametrize("module", sorted(p.name for p in DOMAIN.glob("*.py")))
def test_domain_reads_no_clock(module: str) -> None:
    src = (DOMAIN / module).read_text()
    assert "datetime.now" not in src and "date.today" not in src and "time.time" not in src
