# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The app of a team's copy is reached at its domain with the updater on as well as off.

OrbStack gives the app its domain (`dev.orbstack.domains`) and sends that domain to one of the app's addresses, one
per network the app sits on; an `internal: true` network has no route from the machine, so a domain sent there
answers 502 «no route to host». So no network the app sits on is internal. The compose file is read as written, as
test_two_copies.py reads it: no YAML parser and no Docker in the checks.
"""

from __future__ import annotations

import re

from parsing import firsts, group, groups
from repo import ROOT

COPY = ROOT / "deploy/compose.yaml"


def internal_networks(written: str) -> set[str]:
    """The networks the top-level `networks:` declares with `internal: true`."""
    found = re.search(r"^networks:\n((?:[ #].*\n|\n)*)", written, re.MULTILINE)
    assert found is not None, f"{COPY} declares no networks"
    pattern = re.compile(r"^  ([\w-]+):\n(?:    .*\n)*?    internal: true$", re.MULTILINE)
    return set(firsts(pattern, group(found)))


def app_networks(written: str) -> set[str]:
    """The networks of the service OrbStack gives the domain to."""
    services = groups(re.compile(r"^  ([\w-]+):\n((?:    .*\n|\n)*)", re.MULTILINE), written)
    named = [service[1] for service in services if "dev.orbstack.domains=" in service[1]]
    assert len(named) == 1, f"{COPY} gives the domain to {len(named)} services"
    found = re.search(r"^    networks: \[([^\]]*)\]$", named[0], re.MULTILINE)
    return {"default"} if found is None else {n.strip() for n in group(found).split(",")}


def test_the_service_with_the_domain_sits_on_no_internal_network() -> None:
    written = COPY.read_text(encoding="utf-8")
    assert app_networks(written) & internal_networks(written) == set()


def test_an_internal_network_under_the_domain_is_found() -> None:
    written = (
        "services:\n  gantt:\n    networks: [default, side]\n    labels:\n      - dev.orbstack.domains=x\n"
        "networks:\n  default: {}\n  side:\n    # no way out\n    internal: true\n"
    )
    assert app_networks(written) & internal_networks(written) == {"side"}
