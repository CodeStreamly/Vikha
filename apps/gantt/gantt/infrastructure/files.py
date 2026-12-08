"""The files the chart reads on this Mac: the team file config.toml (people, norms, timezone; Vikha's own), the
PM's payments file, and the product's version (version.txt, written by release-please, built into the image).

Both are mounted read-only into the container (compose.yaml); nothing here writes either. Both are validated
(gantt.infrastructure.parse) before the domain sees them.
"""

from __future__ import annotations

import re
import tomllib
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from gantt.application.ports import PaymentsDocument
from gantt.domain.team import Team, team_from
from gantt.infrastructure import parse

SEMVER = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")


def product_version(path: Path) -> str:
    """The product's version in `path` (version.txt); a file that holds no SemVer version is refused."""
    version = path.read_text(encoding="utf-8").strip()
    if not SEMVER.match(version):
        msg = f"{path} holds no SemVer version: {version!r}"
        raise ValueError(msg)
    return version


class TomlTeamFile:
    """The team file, config.toml (application.ports.TeamFile)."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def read(self) -> Team:
        with self.path.open("rb") as f:
            return team_from(parse.TEAM.validate_python(tomllib.load(f), strict=True))


class JsonPaymentsFile:
    """me/finance/payments.json (application.ports.PaymentsFile); read again on every build."""

    def __init__(self, path: Path, tz: ZoneInfo) -> None:
        self.path, self.tz = path, tz

    def read(self) -> PaymentsDocument | None:
        if not self.path.exists():
            return None
        return PaymentsDocument(
            doc=parse.PAYMENTS.validate_json(self.path.read_bytes(), strict=True),
            changed=datetime.fromtimestamp(self.path.stat().st_mtime, self.tz),
        )


class SystemClock:
    """application.ports.Clock: now, in the team's time zone."""

    def __init__(self, tz: ZoneInfo) -> None:
        self.tz = tz

    def now(self) -> datetime:
        return datetime.now(self.tz)
