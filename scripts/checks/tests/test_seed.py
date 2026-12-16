# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Development on the invented workspace in one command (VK-40): scripts/seed.sh.

The script runs for real, in bash, in a throwaway checkout holding the real seed (apps/gantt/seed); `docker`,
`supabase` and `curl` are stubs on PATH that log every call, and the stub `docker` keeps what is piped into the app's
container. No container, database or folder of the machine is touched.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tarfile
from pathlib import Path

from gitrepo import new_repo
from repo import ROOT
from shellstubs import SUPABASE, calls, install

DOCKER = """#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_LOG"
case "$*" in
  *"sh -c"*) cat > "$STUB_TAR" ;;
esac
exit 0
"""
SEEDED = "VIKHA_TEAM=./seed/team\nVIKHA_FINANCE=./seed/finance\n"


def checkout(tmp_path: Path, env: str | None) -> Path:
    """A checkout with seed.sh, the seed, a stub of the app role's script and apps/gantt/.env (None: no file)."""
    root = new_repo(tmp_path / "checkout")
    (root / "scripts").mkdir()
    shutil.copy(ROOT / "scripts/seed.sh", root / "scripts/seed.sh")
    gantt = root / "apps/gantt"
    shutil.copytree(ROOT / "apps/gantt/seed", gantt / "seed")
    (gantt / "supabase").mkdir()
    (gantt / "supabase/app-role.sh").write_text('printf "app-role\\n" >> "$STUB_LOG"\n')
    if env is not None:
        (gantt / ".env").write_text(env)
    return root


def seed(tmp_path: Path, root: Path) -> subprocess.CompletedProcess[str]:
    """Run the checkout's scripts/seed.sh with the stubs."""
    stubs = install(tmp_path, {"docker": DOCKER, "supabase": SUPABASE, "curl": "#!/bin/sh\nexit 0\n"})
    env = os.environ | stubs | {"STUB_TAR": str(tmp_path / "cache.tar")}
    script = root / "scripts/seed.sh"
    return subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env, check=False)


def test_the_seed_starts_development_and_fills_the_cache_and_the_payments(tmp_path: Path) -> None:
    root = checkout(tmp_path, SEEDED)
    done = seed(tmp_path, root)
    assert done.returncode == 0, done.stderr
    assert done.stdout.splitlines()[-1] == "seed: the invented workspace is at https://vikha.local"
    gantt = root / "apps/gantt"
    assert calls(tmp_path) == [
        f"supabase start --workdir {gantt}",
        "app-role",
        "compose up -d --build",
        "compose exec -T gantt sh -c mkdir -p /data/jira && tar -xf - -C /data/jira",
        "compose exec -T gantt node src/main.ts import-payments",
        "compose restart gantt",
    ]
    with tarfile.open(tmp_path / "cache.tar") as cache:
        names = sorted(name for name in cache.getnames() if name.endswith(".json"))
    assert names[:2] == ["./items/DEMO-1.json", "./items/DEMO-10.json"]
    assert (len(names), names[-1]) == (11, "./state.json")
    assert sorted(path.name for path in (gantt / ".workspace").iterdir()) == ["backups", "secrets"]
    assert len((gantt / ".secrets/db_password").read_text()) == 44  # 32 random bytes in base64


def test_a_checkout_running_another_workspace_is_never_seeded(tmp_path: Path) -> None:
    root = checkout(tmp_path, "VIKHA_TEAM=/Users/someone/team\n")
    done = seed(tmp_path, root)
    assert done.returncode == 1
    assert "VIKHA_TEAM=/Users/someone/team, not ./seed/team" in done.stderr
    assert calls(tmp_path) == []
    assert not (root / "apps/gantt/.workspace").exists()


def test_a_checkout_without_an_env_file_is_told_to_copy_the_example(tmp_path: Path) -> None:
    root = checkout(tmp_path, None)
    done = seed(tmp_path, root)
    assert done.returncode == 1
    assert "VIKHA_TEAM=<none>" in done.stderr
    assert "cp apps/gantt/.env.example apps/gantt/.env" in done.stderr
    assert calls(tmp_path) == []
