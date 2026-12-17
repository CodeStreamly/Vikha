# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Which folder names the local development stack: its path, its config and the env files the Supabase CLI reads.

The guard itself: `test_database_guard.py`.
"""

from __future__ import annotations

from pathlib import Path

import database_guard as guard
import database_stack as stack
import pytest
from hookcalls import call


def reset_in(monkeypatch: pytest.MonkeyPatch, root: Path) -> str | None:
    """The guard's reason for `supabase db reset --workdir apps/gantt` run at `root`, taken as the repository."""
    monkeypatch.setattr(stack, "ROOT", root)
    return guard.decide({**call("Bash", command="supabase db reset --workdir apps/gantt"), "cwd": str(root)})


def make_stack(root: Path, project: str = "vikha-dev") -> Path:
    """A repository at `root` whose apps/gantt holds a Supabase config naming `project`."""
    (root / "apps" / "gantt" / "supabase").mkdir(parents=True)
    config = root / "apps" / "gantt" / "supabase" / "config.jsonc"
    config.write_text(f'{{\n  // the stack\n  "project_id": "{project}",\n  "db": {{"port": 1}}\n}}\n')
    return config


def test_a_folder_reached_through_a_link_names_no_stack(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    (tmp_path / "elsewhere").mkdir()
    (tmp_path / "apps").mkdir()
    (tmp_path / "apps" / "gantt").symlink_to(tmp_path / "elsewhere")
    assert reset_in(monkeypatch, tmp_path) is not None


def test_a_stack_folder_whose_config_names_this_project_may_be_wiped(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    make_stack(tmp_path)
    assert reset_in(monkeypatch, tmp_path) is None


@pytest.mark.parametrize("project", ["other-app", ""])
def test_a_stack_folder_whose_config_names_another_project_is_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, project: str
) -> None:
    make_stack(tmp_path, project)
    assert reset_in(monkeypatch, tmp_path) is not None


def test_a_stack_whose_config_is_a_link_or_has_a_toml_twin_is_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    linked, twin = tmp_path / "linked", tmp_path / "twin"
    real = make_stack(linked)
    real.rename(linked / "elsewhere.jsonc")
    real.symlink_to(linked / "elsewhere.jsonc")
    (make_stack(twin).parent / "config.toml").write_text('project_id = "other-app"\n')
    assert [reset_in(monkeypatch, root) is None for root in (linked, twin)] == [False, False]


@pytest.mark.parametrize(
    "config",
    [
        '{\n/*\n  "project_id": "vikha-dev",\n*/\n  "api": {}, "project_id": "other-app"\n}\n',
        '{\n/*\n  "project_id": "vikha-dev"\n*/\n  "api": {}\n}\n',
        '{\n  "project_id": "vikha-dev",\n  "project_id": "other-app"\n}\n',
        '{\n  "project_id": "vikha-dev",\n  "project\\u005fid": "other-app"\n}\n',
        '{\n  "project_id": "vikha-dev",\n  "PROJECT_ID": "other-app"\n}\n',
        '{\n  "Project_Id": "other-app",\n  "project_id": "vikha-dev"\n}\n',
        '{\n  "project_id": "vikha-dev",\n',
        '[\n  "project_id", "vikha-dev"\n]\n',
    ],
)
def test_a_config_read_differently_by_a_reader_and_the_cli_is_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, config: str
) -> None:
    make_stack(tmp_path).write_text(config)
    assert reset_in(monkeypatch, tmp_path) is not None


@pytest.mark.parametrize(
    "env",
    [
        ("apps/gantt/.env", "SUPABASE_PROJECT_ID=other-app\n"),
        ("apps/gantt/supabase/.env", "SUPABASE_PROJECT_ID=other-app\n"),
        ("apps/gantt/.env.local", "export SUPABASE_PROJECT_ID=other-app\n"),
        ("apps/gantt/supabase/.env.local", "export SUPABASE_PROJECT_ID=other-app\n"),
        ("apps/gantt/.env.development", "  supabase_env=production\n"),
        ("apps/gantt/supabase/.env.development.local", '"SUPABASE_DB_PORT"=5432\n'),
        ("apps/gantt/.env", "\ufeffSUPABASE_PROJECT_ID=other-app\n"),
        ("apps/gantt/supabase/.env", "DOCKER_HOST=tcp://db.acme.example:2375\n"),
    ],
)
def test_an_env_file_the_cli_reads_that_sets_a_supabase_value_is_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, env: tuple[str, str]
) -> None:
    make_stack(tmp_path)
    (tmp_path / env[0]).write_text(f"VIKHA_PORT=63200\n{env[1]}")
    assert reset_in(monkeypatch, tmp_path) is not None


def test_a_refusal_for_an_env_file_names_the_file_the_value_and_the_way_out(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    make_stack(tmp_path)
    (tmp_path / "apps" / "gantt" / "supabase" / ".env.local").write_text("SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=x\n")
    reason = reset_in(monkeypatch, tmp_path) or ""
    assert reason.split("(.claude/rules/database.md)")[1] == (
        "; apps/gantt/supabase/.env.local sets SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET: the Supabase CLI reads it and "
        "may go to another stack, so a value of Vikha's own takes a VIKHA_ name and supabase/config.jsonc reads it "
        "with env(VIKHA_...)"
    )


def test_a_refusal_for_a_linked_env_file_names_the_file(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    make_stack(tmp_path)
    (tmp_path / "elsewhere.env").write_text("VIKHA_PORT=63200\n")
    (tmp_path / "apps" / "gantt" / ".env").symlink_to(tmp_path / "elsewhere.env")
    reason = reset_in(monkeypatch, tmp_path) or ""
    assert reason.split("(.claude/rules/database.md)")[1].split(":")[0] == "; apps/gantt/.env is a link or not a file"


def test_an_env_file_without_supabase_values_leaves_the_stack_named(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    make_stack(tmp_path)
    (tmp_path / "apps" / "gantt" / ".env").write_text("VIKHA_PORT=63200\n# SUPABASE_PROJECT_ID is not set here\n")
    assert reset_in(monkeypatch, tmp_path) is None


def test_an_env_file_that_is_a_link_is_refused(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    make_stack(tmp_path)
    (tmp_path / "elsewhere.env").write_text("VIKHA_PORT=63200\n")
    (tmp_path / "apps" / "gantt" / "supabase" / ".env").symlink_to(tmp_path / "elsewhere.env")
    assert reset_in(monkeypatch, tmp_path) is not None


def test_comments_go_and_strings_stay_whole() -> None:
    text = '{"a": "x // y /* z */", // gone\n "b": /* gone */ 1}'
    assert stack.without_comments(text) == '{"a": "x // y /* z */", \n "b":   1}'


def test_trailing_commas_go_and_commas_in_strings_stay() -> None:
    assert stack.without_trailing_commas('{"a": [1, 2, ], "b": ", }",\n}') == '{"a": [1, 2 ], "b": ", }"\n}'
