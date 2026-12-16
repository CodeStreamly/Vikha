# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Each running copy of Vikha has one address a person opens (issue #99).

Development (apps/gantt/compose.yaml) answers at https://vikha.local; a team's copy (deploy/compose.yaml) at
https://<VIKHA_DOMAIN>, `vikha-team.local` unless its .env names another. The OrbStack domain label and the app's
ALLOWED_HOSTS name the same host, so the address OrbStack routes is the one the app answers and no other name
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


def test_development_answers_only_at_vikha_local() -> None:
    gantt = gantt_lines("apps/gantt/compose.yaml")
    assert setting(gantt, "ALLOWED_HOSTS: ") == ["vikha.local"]
    assert setting(gantt, "- dev.orbstack.domains=") == ["vikha.local"]
    assert setting(gantt, "- dev.orbstack.http-port=") == ["8080"]


def test_a_team_copy_answers_at_its_vikha_domain() -> None:
    gantt = gantt_lines("deploy/compose.yaml")
    domain = "${VIKHA_DOMAIN:-vikha-team.local}"
    assert setting(gantt, "ALLOWED_HOSTS: ") == [domain]
    assert setting(gantt, "- dev.orbstack.domains=") == [domain]
    assert setting(gantt, "- dev.orbstack.http-port=") == ["8080"]
    assert setting(gantt, '- "127.0.0.1:') == ['${VIKHA_PORT:-63300}:8080"']


def test_the_copy_example_shows_the_default_domain_as_an_optional_setting() -> None:
    lines = (ROOT / "deploy/.env.example").read_text(encoding="utf-8").splitlines()
    assert setting(lines, "# VIKHA_DOMAIN=") == ["vikha-team.local"]
    assert setting(lines, "VIKHA_DOMAIN=") == []


def test_no_compose_file_serves_an_orbstack_container_name() -> None:
    for compose in ("apps/gantt/compose.yaml", "deploy/compose.yaml"):
        assert "orb.local" not in "\n".join(setting(gantt_lines(compose), "ALLOWED_HOSTS: ")), compose


def test_the_lines_are_read_from_the_gantt_service_alone() -> None:
    lines = ["  a:", "    x: 1", "  gantt:", "    ALLOWED_HOSTS: h", "    labels:", "  b:", "    ALLOWED_HOSTS: no"]
    assert setting([line.strip() for line in lines[3:5]], "ALLOWED_HOSTS: ") == ["h"]
    assert setting(gantt_lines("apps/gantt/compose.yaml"), "image: ") == ["vikha:local"]
