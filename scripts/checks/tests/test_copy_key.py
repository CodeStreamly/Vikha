# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy's key that seals its tokens is kept in its folder, so its folder and a dump bring the copy back (#364).

The app reads the key at `/data/workspace.key`, in the volume `data`, which `docker compose down -v` removes with
the database. The one-shot service `secret-copy` runs `keep_key` at every start: it puts the folder's key back into
the volume, keeps the volume's key in the folder, and makes one when neither has it, so the key is in
`secrets/workspace.key` before the app first seals a token. The shell function is run here as written in the compose
file, on two temporary folders, with `chown` and `stat` stood in for (they need root and GNU's stat).
"""

from __future__ import annotations

import base64
import re
import subprocess
from pathlib import Path

import pytest
from repo import ROOT

COPY = ROOT / "deploy/compose.yaml"
KEY = "workspace.key"
STAND_INS = 'chown() { :; }\nstat() { echo 0:0; }\ngosu() { shift; "$@"; }\n'


def keep_key() -> str:
    """The function `keep_key` of the service secret-copy, as the shell runs it once compose has read `$$`."""
    found = re.search(r"^ {8}(keep_key\(\) \{\n(?: {10}.*\n)+ {8}\})$", COPY.read_text(encoding="utf-8"), re.MULTILINE)
    assert found is not None, f"{COPY} has no keep_key in secret-copy"
    return re.sub(r"^ {8}", "", found.group(1), flags=re.MULTILINE).replace("$$", "$")


def run(data: Path, folder: Path) -> None:
    """Run keep_key on a volume `data` and a folder `secrets`."""
    script = f"set -eu\n{STAND_INS}{keep_key()}\nkeep_key {data} {folder}\n"
    subprocess.run(["sh", "-c", script], check=True, capture_output=True, text=True)


def folders(tmp_path: Path) -> tuple[Path, Path]:
    """An empty volume and an empty secrets folder."""
    data, folder = tmp_path / "data", tmp_path / "secrets"
    data.mkdir()
    folder.mkdir()
    return data, folder


def test_the_folder_s_key_is_put_back_into_an_empty_volume(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    (folder / KEY).write_text("a2VwdA==")
    run(data, folder)
    assert (data / KEY).read_text() == "a2VwdA=="


def test_the_volume_s_key_is_kept_in_the_folder(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    (data / KEY).write_text("dm9sdW1l")
    run(data, folder)
    assert (folder / KEY).read_text() == "dm9sdW1l"
    assert (folder / KEY).stat().st_mode & 0o777 == 0o600


def test_a_new_copy_gets_one_32_byte_key_in_both_places(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    run(data, folder)
    made = (data / KEY).read_text()
    assert len(base64.b64decode(made, validate=True)) == 32
    assert (folder / KEY).read_text() == made


def test_a_key_already_in_both_places_is_never_replaced(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    (data / KEY).write_text("dm9sdW1l")
    (folder / KEY).write_text("a2VwdA==")
    run(data, folder)
    assert [(data / KEY).read_text(), (folder / KEY).read_text()] == ["dm9sdW1l", "a2VwdA=="]


def test_a_link_the_app_left_in_the_volume_is_never_followed(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    (folder / "db_admin_password").write_text("c2VjcmV0")
    (data / KEY).symlink_to(folder / "db_admin_password")
    with pytest.raises(subprocess.CalledProcessError):
        run(data, folder)
    assert sorted(path.name for path in folder.iterdir()) == ["db_admin_password"]


def test_a_part_file_the_app_left_is_never_written_through(tmp_path: Path) -> None:
    data, folder = folders(tmp_path)
    target = tmp_path / "elsewhere"
    target.write_text("kept")
    (data / f"{KEY}.part").symlink_to(target)
    run(data, folder)
    assert target.read_text() == "kept"
    assert len(base64.b64decode((data / KEY).read_text(), validate=True)) == 32


def test_root_opens_no_file_in_the_app_s_volume_only_the_app_s_user_does() -> None:
    lines = keep_key().splitlines()
    touching = [line for line in lines if '"$1/' in line and not line.strip().startswith("if [")]
    assert touching, "keep_key never touches the volume"
    assert all("gosu 10001:10001" in line or line.strip().startswith('"$1"') for line in touching), touching
    assert not [line for line in lines if re.search(r"(chmod|chown)[^\n]*\"\$1/", line)]


def test_the_copy_runs_it_with_the_volume_and_the_folder_mounted() -> None:
    written = COPY.read_text(encoding="utf-8")
    assert "      - data:/data\n      - ./secrets:/keep\n" in written
    assert "        keep_key /data /keep\n" in written
