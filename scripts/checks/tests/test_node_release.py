# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""One exact Node is named in `.node-version`, and every other file that names one is held to it."""

from __future__ import annotations

from pathlib import Path

import catalog
import node_release
import pytest
from gitrepo import write_file
from repo import ROOT

SETUP = "      - uses: actions/setup-node@8fccf15 # v7.2.0\n        with:\n"
READS = "          node-version-file: .node-version\n"


@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("apps/gantt/Dockerfile", "FROM node:26.15.0-slim AS deps\nFROM deps AS web\nFROM docker:29.10.2-cli\n"),
        ("apps/gantt/Dockerfile", "FROM --platform=linux/arm64 node:26.15.0\n"),
        (".github/workflows/quality.yml", SETUP + READS + "          cache: pnpm\n"),
        (".github/workflows/quality.yml", SETUP + READS.replace("\n", " # the one place\n")),
        (".github/workflows/image.yml", "      - uses: actions/checkout@3d3c42e # v7.0.1\n"),
        ("deploy/values.yml", "node-version: 24\n"),
        ("package.json", '{"engines": {"node": ">=26"}}'),
        ("package.json", '{"engines": {"node": ">=26.15.0"}}'),
        ("apps/gantt/web/package.json", '{"name": "vikha-web"}'),
        ("apps/gantt/web/package.json", '{"engines": "any"}'),
        ("apps/gantt/web/package.json", "[]"),
        ("apps/gantt/web/lint/old-package.json", '{"engines": {"node": ">=27"}}'),
        ("apps/gantt/README.md", "FROM node:24-slim\n"),
    ],
)
def test_a_file_that_agrees_or_names_no_node_is_left_alone(name: str, text: str) -> None:
    assert node_release.findings(name, text, "26.15.0") == []


@pytest.mark.parametrize("tag", ["node:26-slim", "node", "node:26-15-0", "node:26.15.01", "node:26.15.1-slim"])
def test_an_image_of_another_node_is_named_by_its_line(tag: str) -> None:
    text = f"FROM node:26.15.0-slim AS deps\nFROM {tag} AS runtime\n"
    assert node_release.findings("apps/gantt/Dockerfile", text, "26.15.0") == [
        f"apps/gantt/Dockerfile:2: builds from {tag}, not node:26.15.0 as .node-version says"
    ]


@pytest.mark.parametrize(
    "line", ["from node:24", "FROM docker.io/node:24", "FROM library/node:24 AS web", "FROM --pull=always node:24"]
)
def test_an_image_written_another_way_is_read_too(line: str) -> None:
    told = ["Dockerfile.local:1: builds from node:24, not node:26.15.0 as .node-version says"]
    assert node_release.findings("Dockerfile.local", f"{line}\n", "26.15.0") == told


@pytest.mark.parametrize("image", ["node-red:4", "nodered/node:24"])
def test_an_image_that_only_sounds_like_node_is_left_alone(image: str) -> None:
    assert node_release.findings("Dockerfile", f"FROM {image}\n", "26.15.0") == []


@pytest.mark.parametrize(
    ("text", "line", "what"),
    [
        (SETUP + "          node-version: 26\n", 3, "names a Node itself"),
        (SETUP + "          node-version-file: '.nvmrc' # the old one\n", 3, "reads its Node from .nvmrc"),
        ("      - name: Node\n        uses: actions/setup-node@8fccf15\n", 2, "sets up no release"),
        (SETUP + "          node-version: 26.15.0\n" + READS, 3, "names a Node itself"),
        (SETUP + "          node-version-file: package.json\n", 3, "reads its Node from package.json"),
        ("      - uses: actions/setup-node@8fccf15 # v7.2.0\n", 1, "sets up no release"),
        (SETUP + "          cache: pnpm\n" + SETUP + READS, 1, "sets up no release"),
        (SETUP + "      - run: pnpm install\n      - run: pnpm test\n", 1, "sets up no release"),
    ],
)
def test_a_workflow_that_takes_its_node_elsewhere_is_told_to_read_the_file(text: str, line: int, what: str) -> None:
    assert node_release.findings(".github/workflows/quality.yml", text, "26.15.0") == [
        f".github/workflows/quality.yml:{line}: {what}; it is `node-version-file: .node-version`"
    ]


@pytest.mark.parametrize("asked", [">=27", ">=26.15.1", ">=26.16", "^26", "26", ">=20 <24"])
def test_a_range_that_leaves_the_release_out_or_cannot_be_read_is_named(asked: str) -> None:
    text = f'{{"engines": {{"node": "{asked}"}}}}'
    assert node_release.findings("package.json", text, "26.15.0") == [
        f"package.json: engines.node is {asked}, not a `>=` that takes 26.15.0 of .node-version"
    ]


@pytest.mark.parametrize("held", ["26\n", "v26.15.0\n", "26.15\n", "lts/*\n", "", "26.15.0\n26.15.1\n"])
def test_a_file_that_holds_no_exact_release_is_the_one_problem_told(tmp_path: Path, held: str) -> None:
    write_file(tmp_path, ".node-version", held)
    docker = write_file(tmp_path, "Dockerfile", "FROM node:24\n")
    told = [".node-version: holds no exact release, as 26.15.0 is one"]
    assert node_release.problems(tmp_path, [docker]) == told


def test_a_tree_without_the_file_is_told_the_same(tmp_path: Path) -> None:
    assert node_release.problems(tmp_path, []) == [".node-version: holds no exact release, as 26.15.0 is one"]


def test_every_file_of_the_tree_is_compared_with_the_release(tmp_path: Path) -> None:
    write_file(tmp_path, ".node-version", "26.15.0\n")
    files = [
        write_file(tmp_path, "apps/gantt/Dockerfile", "FROM node:24\n"),
        write_file(tmp_path, "package.json", '{"engines": {"node": ">=27"}}'),
        tmp_path / "deleted/package.json",
    ]
    assert node_release.problems(tmp_path, files) == [
        "apps/gantt/Dockerfile:1: builds from node:24, not node:26.15.0 as .node-version says",
        "package.json: engines.node is >=27, not a `>=` that takes 26.15.0 of .node-version",
    ]


def test_the_stage_catalog_fails_on_another_node(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    other = "package.json: engines.node is ^26"
    monkeypatch.setattr(node_release, "problems", lambda: [other])
    assert catalog.main() == 1
    assert capsys.readouterr() == ("1 dependencies outside the catalogs\n", f"{other}\n")


def test_this_repository_names_one_node() -> None:
    image = (ROOT / "apps/gantt/Dockerfile").read_text(encoding="utf-8").splitlines()
    assert sum(line.startswith("FROM node:") for line in image) == 3
    assert node_release.problems() == []
