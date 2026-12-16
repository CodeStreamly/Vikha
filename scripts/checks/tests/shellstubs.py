# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What the tests of the shell scripts share: stub commands on PATH that log every call to `<tmp_path>/calls.log`."""

from __future__ import annotations

import os
from pathlib import Path

SUPABASE = '#!/bin/sh\nprintf "supabase %s\\n" "$*" >> "$STUB_LOG"\n'


def install(tmp_path: Path, stubs: dict[str, str]) -> dict[str, str]:
    """The stubs written into `<tmp_path>/bin`, executable; the PATH and STUB_LOG that put them first."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir(exist_ok=True)
    for name, text in stubs.items():
        (bin_dir / name).write_text(text)
        (bin_dir / name).chmod(0o755)
    return {"PATH": f"{bin_dir}:{os.environ['PATH']}", "STUB_LOG": str(tmp_path / "calls.log")}


def calls(tmp_path: Path) -> list[str]:
    """Every stub call, in order."""
    log = tmp_path / "calls.log"
    return log.read_text().splitlines() if log.exists() else []
