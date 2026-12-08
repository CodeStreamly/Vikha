"""The product's version: version.txt holds the SemVer release-please keeps, and the server reads it from there."""

from pathlib import Path

import pytest
from pydantic import TypeAdapter

from gantt.infrastructure.files import product_version
from gantt.main import VERSION_FILE

ROOT = Path(__file__).resolve().parents[4]


def test_the_server_reads_the_repository_version_release_please_keeps() -> None:
    manifest = TypeAdapter(dict[str, str]).validate_json((ROOT / ".release-please-manifest.json").read_bytes())
    assert VERSION_FILE == ROOT / "version.txt"
    assert product_version(VERSION_FILE) == manifest["."]


@pytest.mark.parametrize("text", ["0.4.0\n", "1.0.0-rc.1", "0.4.0+3f2a9c1"])
def test_a_semver_version_is_read(tmp_path: Path, text: str) -> None:
    (tmp_path / "version.txt").write_text(text)
    assert product_version(tmp_path / "version.txt") == text.strip()


@pytest.mark.parametrize("text", ["", "v0.4.0", "0.4", "latest"])
def test_a_file_without_a_semver_version_is_refused(tmp_path: Path, text: str) -> None:
    (tmp_path / "version.txt").write_text(text)
    with pytest.raises(ValueError, match="holds no SemVer version"):
        product_version(tmp_path / "version.txt")
