# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""What an agent reads to install Vikha has it run one command and ask nothing first (#710, AC6): deploy/INSTALL.md,
deploy/llms.txt and the rule. The guide's line is run as it stands, on a machine of fakes."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pytest
from install_machine import BUNDLE, SCRIPT, SITE, Machine
from repo import ROOT

GUIDE = (ROOT / "deploy/INSTALL.md").read_text(encoding="utf-8")
SHORT = (ROOT / "deploy/llms.txt").read_text(encoding="utf-8")
LINE = "curl -fsSL -o install-vikha.sh"


def the_line() -> str:
    """The one line of the guide's section «Install»."""
    section = GUIDE[GUIDE.index("\n## Install\n") :]
    return section.split("```sh\n")[1].split("```")[0]


def pasted(machine: Machine, options: str = "") -> subprocess.CompletedProcess[str]:
    """What the line does, run in the person's home with these options after it."""
    call = ["bash", "-c", the_line().rstrip("\n") + options]
    return subprocess.run(call, cwd=machine.home, env=machine.env, capture_output=True, text=True, check=False)


def test_ac6_the_guide_s_one_line_downloads_the_newest_product_release_s_installer_then_runs_it(tmp_path: Path) -> None:
    machine = Machine(tmp_path)
    assert the_line().count("\n") == 1
    result = pasted(machine)
    assert result.stdout.splitlines()[-1] == "Vikha is running. Open https://vikha.local", result.stderr
    downloads = [call.split()[-1] for call in machine.calls("curl ") if SITE in call]
    assert downloads == [f"{SITE}/latest/download/install-vikha.sh", BUNDLE]


def test_ac6_the_options_go_at_the_end_of_the_guide_s_line(tmp_path: Path) -> None:
    machine = Machine(tmp_path)
    pasted(machine, " --port 64000")
    assert "VIKHA_PORT=64000" in machine.env_lines()


def test_ac6_the_guide_s_line_ends_with_curl_s_own_code_and_runs_nothing_while_a_release_is_published(
    tmp_path: Path,
) -> None:
    machine = Machine(tmp_path)
    machine.env["STUB_LATEST"] = ""
    assert pasted(machine).returncode == 22
    assert machine.calls("docker ") == []
    assert list(machine.home.iterdir()) == []


@pytest.mark.parametrize("text", [GUIDE, SHORT], ids=["INSTALL.md", "llms.txt"])
@pytest.mark.parametrize("banned", ["git clone http", "find ~", "Ask first", "four questions", "| bash", "| sh"])
def test_ac6_no_guide_clones_searches_the_machine_or_asks_first(text: str, banned: str) -> None:
    assert banned not in text


def test_ac6_the_line_is_written_once_and_the_rest_link_to_it() -> None:
    assert GUIDE.count(LINE) == 1
    for name in ["deploy/llms.txt", "deploy/README.md", "README.md"]:
        text = (ROOT / name).read_text(encoding="utf-8")
        assert (LINE in text, "INSTALL.md" in text) == (False, True), name


def test_ac6_the_guide_names_every_option_of_the_installer() -> None:
    for option in ["--folder", "--port", "--address", "--name", "--from"]:
        assert f"  {option})" in SCRIPT.read_text(encoding="utf-8")
        assert option in GUIDE


def test_a_copy_is_removed_only_on_the_person_s_yes_and_its_folder_is_never_deleted() -> None:
    remove = GUIDE[GUIDE.index("\n## Remove a copy\n") : GUIDE.index("\n## When a step fails\n")]
    assert "**Only on the person's own yes**" in remove
    assert remove.index("`docker compose stop`") < remove.index("`docker compose down --volumes`")
    assert "`docker volume ls`" in remove
    assert "`--from <the kept folder>`" in remove
    assert re.search(r"\brm (?:-|<)|\brmdir\b|\bunlink\b|-delete\b", remove) is None


def test_ac2_the_guide_leaves_the_company_to_the_page() -> None:
    install = GUIDE[GUIDE.index("\n## Install\n") : GUIDE.index("\n## Connect an AI agent\n")]
    assert "the page asks for the company's name and address" in " ".join(install.split())
