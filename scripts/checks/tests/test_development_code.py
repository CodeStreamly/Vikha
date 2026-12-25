# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The development copy runs the checkout as it is now, and says the version and the commit of that checkout.

Git writes a changed file as a new one in its place; a mount of that one file goes on holding the file it replaced, a
mount of its folder does not. The compose file is read as written: no YAML parser and no Docker in the checks.
"""

from __future__ import annotations

import re

from parsing import firsts
from repo import ROOT

GANTT = ROOT / "apps/gantt"
MOUNT = re.compile(r"^ +- (\.{1,2}/[^:]+):", re.MULTILINE)


def test_the_development_copy_mounts_folders_of_the_checkout_and_no_file_alone() -> None:
    mounted = firsts(MOUNT, (GANTT / "compose.yaml").read_text(encoding="utf-8"))
    assert {"./server/src", "./web/src", "../../packages/domain/src"} <= set(mounted)
    assert [path for path in mounted if (GANTT / path).is_file()] == []


def test_the_development_copy_reads_its_commit_from_git_s_log_of_the_checkout() -> None:
    lines = [line.strip() for line in (GANTT / "compose.yaml").read_text(encoding="utf-8").splitlines()]
    assert "- ../../.git/logs:/checkout/logs:ro" in lines
    assert "VIKHA_CHECKOUT_LOG: /checkout/logs/HEAD" in lines
