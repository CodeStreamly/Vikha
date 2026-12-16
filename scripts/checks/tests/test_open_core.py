"""The open core refers to nothing in ee/: an AGPL file that reaches into ee/ fails, and so does code in ee/ itself."""

from __future__ import annotations

from pathlib import Path

import open_core
import pytest


def write(root: Path, name: str, text: str) -> Path:
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("apps/gantt/server/src/main.ts", "import { seats } from '../../../../ee/seats/limit';\n"),
        ("apps/gantt/web/src/main.ts", "const plan = await import('@vikha/ee');\n"),
        ("apps/gantt/server/package.json", '{"dependencies": {"@vikha/ee": "workspace:*"}}\n'),
        ("tsconfig.json", '{"references": [{"path": "./ee/server"}]}\n'),
        ("apps/gantt/Dockerfile", "COPY ee/ /app/ee/\n"),
        ("scripts/build.py", "from ee.billing import seats\n"),
        ("scripts/run.sh", 'bash "$ROOT/ee/start.sh"\n'),
    ],
)
def test_an_agpl_file_that_refers_to_ee_fails(tmp_path: Path, name: str, text: str) -> None:
    path = write(tmp_path, name, text)
    assert open_core.findings(path, tmp_path) == [f"{name}:1: refers to ee/, which the open core must run without"]


@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("apps/gantt/server/src/fee.ts", "const fee = '../fee/x'; const free = 'degree/ee';\n"),
        ("apps/gantt/server/src/main.ts", "import { x } from './lib/ee/x';\n"),
        ("README.md", "The `ee/` folder is under the commercial licence.\n"),
        ("uv.lock", 'url = "https://files.example/packages/ee/80/a.whl"\n'),
        ("ee/server/limit.ts", "import { y } from '../shared/y';\n"),
        ("scripts/name.py", "from eel import x\nimport employee\n"),
    ],
)
def test_text_that_only_names_ee_or_lives_inside_it_passes(tmp_path: Path, name: str, text: str) -> None:
    assert open_core.findings(write(tmp_path, name, text), tmp_path) == []


def test_ee_with_only_its_licence_passes_and_code_there_fails(tmp_path: Path) -> None:
    write(tmp_path, "ee/LICENSE.md", "# The Vikha Commercial License\n")
    assert open_core.ee_code(tmp_path) == []
    write(tmp_path, "ee/billing/seats.ts", "export const seats = 5;\n")
    assert open_core.ee_code(tmp_path) == [
        "ee/billing/seats.ts: ee/ holds code: the stage must also build and test the tree without ee/ (#127)"
    ]


def test_the_repository_runs_without_ee() -> None:
    assert open_core.main() == 0
