"""The team file (config.toml): the fixture team reads as expected, and a bad date names its person."""

from pathlib import Path

import pytest
from support import team

from gantt.infrastructure.files import TomlTeamFile


def test_the_fixture_team() -> None:
    assert [m.name for m in team().members] == ["Dana", "Pat"]
    assert [m.email for m in team().members] == ["dana@acme.example", ""]  # lower case; optional


def test_bad_away_date_names_the_person(tmp_path: Path) -> None:
    f = tmp_path / "c.toml"
    f.write_text('[[person]]\nname = "Zed"\njira = "z"\naway = ["soon"]\n')
    with pytest.raises(ValueError, match="Zed"):
        TomlTeamFile(f).read()
