# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""A copy's secrets reach the containers owned by the users that read them, with no root on the machine.

Compose bind-mounts a `file:` secret as the host file, with its owner and mode, and ignores the long syntax's uid,
gid and mode outside Swarm (docker/compose pkg/compose/secrets.go, warnIgnoredFileReference). So the files stay the
person's in secrets/ (install.sh, 0600), and the one-shot service `secret-copy` reads them as root at every start and
writes them into the volume `secrets`, which lives in Docker on macOS and Linux alike, each owned by its reader:
postgres (uid 999 in postgres:17) and the app (uid and gid 10001, apps/gantt/Dockerfile). The compose file is read
as written, as test_two_copies.py reads it: no YAML parser and no Docker in the checks.
"""

from __future__ import annotations

import re

import pytest
from parsing import firsts
from repo import ROOT

COPY = ROOT / "deploy/compose.yaml"
READERS = ["db", "backup", "gantt"]


def written() -> str:
    """The copy's compose file as written."""
    return COPY.read_text(encoding="utf-8")


def service(name: str) -> str:
    """A service's lines: from its name to the next service or top-level key."""
    found = re.search(rf"^  {name}:\n((?:    .*\n|\n)*)", written(), re.MULTILINE)
    assert found is not None, f"{COPY} has no service {name}"
    return found.group(1)


def test_no_secret_is_a_bind_mounted_host_file() -> None:
    assert re.search(r"^secrets:", written(), re.MULTILINE) is None
    assert re.search(r"^    secrets:", written(), re.MULTILINE) is None


def test_each_secret_is_given_to_the_users_that_read_it() -> None:
    gives = firsts(re.compile(r"^\s+give (\S+ \S+ \S+)$", re.MULTILINE), service("secret-copy"))
    assert gives == ["db_admin_password 999:999 0400", "db_password 999:10001 0440"]


def test_the_app_s_own_files_are_given_to_it_when_present_and_taken_away_when_not() -> None:
    copier = service("secret-copy")
    owned = firsts(re.compile(r"^\s+for_app (\S+)$", re.MULTILINE), copier)
    assert owned == ["updater_secret"]
    assert 'then give "$$1" 10001:10001 0400; else rm -f "/to/$$1"; fi' in copier


def test_the_folder_of_secrets_is_not_mounted_into_the_app() -> None:
    assert "./secrets:/secrets" not in written()


def test_ac3_the_calendar_s_key_and_client_given_by_the_version_before_are_taken_out_of_the_volume() -> None:
    assert "        rm -f /to/google-oauth-client.json /to/google-calendar-token.json\n" in service("secret-copy")
    assert "calendar" not in service("gantt").lower()


def test_ac5_the_file_s_own_list_of_secrets_names_no_file_of_google_s() -> None:
    opening, _, _ = written().partition("\nservices:\n")
    assert "confluence.env when used" in opening
    assert "Google" not in opening


def test_the_copy_runs_as_root_and_reads_the_folder_read_only() -> None:
    copier = service("secret-copy")
    assert 'user: "0:0"' in copier
    assert "- ./secrets:/from:ro\n" in copier
    assert "- secrets:/to\n" in copier


@pytest.mark.parametrize("name", READERS)
def test_a_reader_starts_after_the_copy_and_mounts_the_secrets_read_only(name: str) -> None:
    reader = service(name)
    assert "- secrets:/run/secrets:ro\n" in reader
    assert "secret-copy:\n        condition: service_completed_successfully\n" in reader


@pytest.mark.parametrize("name", READERS)
def test_every_secret_path_a_container_reads_is_the_volume_s(name: str) -> None:
    names = r"db_password|db_admin_password|updater_secret"
    paths = set(firsts(re.compile(rf"(/[\w/]+)/(?:{names})"), service(name)))
    assert paths == {"/run/secrets"}


def test_the_app_image_runs_as_the_uid_and_gid_the_secrets_are_given_to() -> None:
    dockerfile = (ROOT / "apps/gantt/Dockerfile").read_text()
    assert "groupadd --system --gid 10001 gantt && useradd --system --uid 10001 --gid 10001 gantt" in dockerfile
    stage = re.search(r"^FROM \S+ AS runtime\n(.*?)^FROM ", dockerfile, re.MULTILINE | re.DOTALL)
    assert stage is not None, "the app's image has no stage `runtime`"
    assert firsts(re.compile(r"^USER (\S+)$", re.MULTILINE), stage.group(1)) == ["gantt"]
