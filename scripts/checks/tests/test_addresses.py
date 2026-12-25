# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Each running copy of Vikha has one address of its own (issue #99), and each workspace one under it (issues #385, #683).

Development (apps/gantt/compose.yaml) answers at https://vikha-dev.local; a team's copy (deploy/compose.yaml) at
https://<VIKHA_DOMAIN>, `vikha.local` unless its .env names another. Each also answers every name one label
under its own, which is where a workspace opens (`acme.vikha.local`). The OrbStack domain label and the app's
ALLOWED_HOSTS name the same hosts, so the addresses OrbStack routes are the ones the app answers and no other name
(such as OrbStack's automatic `<service>.<project>.orb.local`) is served. The compose files are read as text: the
lines below are the ones that decide it.
"""

from __future__ import annotations

from repo import ROOT


def gantt_lines(compose: str) -> list[str]:
    """The `gantt` service's lines of a compose file, stripped, up to the next service."""
    lines = (ROOT / compose).read_text(encoding="utf-8").splitlines()
    start = lines.index("  gantt:") + 1
    end = next(i for i in range(start, len(lines)) if lines[i].startswith("  ") and not lines[i].startswith("    "))
    return [line.strip() for line in lines[start:end]]


def setting(lines: list[str], prefix: str) -> list[str]:
    """What follows the prefix on each line that starts with it."""
    return [line.removeprefix(prefix) for line in lines if line.startswith(prefix)]


def test_ac5_development_answers_at_vikha_dev_local_and_at_each_workspace_name_under_it() -> None:
    gantt = gantt_lines("apps/gantt/compose.yaml")
    hosts = "vikha-dev.local,*.vikha-dev.local"
    assert setting(gantt, "ALLOWED_HOSTS: ") == [hosts]
    assert setting(gantt, "- dev.orbstack.domains=") == [hosts]
    assert setting(gantt, "- dev.orbstack.http-port=") == ["8080"]


def test_ac2_a_team_copy_answers_at_its_vikha_domain_and_at_each_workspace_name_under_it() -> None:
    gantt = gantt_lines("deploy/compose.yaml")
    domain = "${VIKHA_DOMAIN:-vikha.local}"
    hosts = f"{domain},*.{domain}"
    assert setting(gantt, "ALLOWED_HOSTS: ") == [hosts]
    assert setting(gantt, "- dev.orbstack.domains=") == [hosts]
    assert setting(gantt, "- dev.orbstack.http-port=") == ["8080"]
    assert setting(gantt, '- "127.0.0.1:') == ['${VIKHA_PORT:-63300}:8080"']


def test_the_copy_example_shows_the_default_address_and_asks_no_copy_to_set_it() -> None:
    lines = (ROOT / "deploy/.env.example").read_text(encoding="utf-8").splitlines()
    assert setting(lines, "# VIKHA_DOMAIN=") == ["vikha.local"]
    assert setting(lines, "VIKHA_DOMAIN=") == []


def test_a_team_copy_gives_workspaces_addresses_under_a_local_name_only_unless_its_env_says_otherwise() -> None:
    gantt = gantt_lines("deploy/compose.yaml")
    assert setting(gantt, "WORKSPACE_ADDRESSES: ") == ["${VIKHA_WORKSPACE_ADDRESSES:-local}"]
    lines = (ROOT / "deploy/.env.example").read_text(encoding="utf-8").splitlines()
    named = [line for line in lines if "VIKHA_WORKSPACE_ADDRESSES" in line]
    assert named == ["# VIKHA_WORKSPACE_ADDRESSES=all"]


def test_no_compose_file_serves_an_orbstack_container_name() -> None:
    for compose in ("apps/gantt/compose.yaml", "deploy/compose.yaml"):
        assert "orb.local" not in "\n".join(setting(gantt_lines(compose), "ALLOWED_HOSTS: ")), compose


def test_the_lines_are_read_from_the_gantt_service_alone() -> None:
    lines = ["  a:", "    x: 1", "  gantt:", "    ALLOWED_HOSTS: h", "    labels:", "  b:", "    ALLOWED_HOSTS: no"]
    assert setting([line.strip() for line in lines[3:5]], "ALLOWED_HOSTS: ") == ["h"]
    assert setting(gantt_lines("apps/gantt/compose.yaml"), "image: ") == ["vikha:local"]
