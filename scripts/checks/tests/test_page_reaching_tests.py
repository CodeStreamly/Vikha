# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The test files the page's mutation run starts, asked as its Stryker config asks, over files the real instrumenter
of the Stryker installed here put its mutants into.

Which tests reach a file is tested in the page's own `test/lint/reach.test.ts`; this file proves that the marks read
there are the ones Stryker leaves, so an update that leaves others is seen, and that the command starts every test when
none can be named. It lives with the repository's checks because it starts the page's code as a process.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path
from typing import TypedDict

from gitrepo import write_file
from pydantic import TypeAdapter
from repo import ROOT

PAGE = ROOT / "apps/gantt/web"
MUTANT = "__STRYKER_ACTIVE_MUTANT__"
INSTRUMENT = """
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const core = createRequire(createRequire(process.argv[1]).resolve('@stryker-mutator/core'));
const { createInjector } = await import(core.resolve('typed-inject'));
const { createInstrumenter } = await import(core.resolve('@stryker-mutator/instrumenter'));
const files = process.argv.slice(2).map((name) => ({ name, mutate: true, content: readFileSync(name, 'utf8') }));
const made = await createInjector()
  .provideValue('logger', { debug() {}, info() {}, warn() {}, isDebugEnabled: () => false })
  .injectFunction(createInstrumenter)
  .instrument(files, { plugins: null, excludedMutations: [], ignorers: [] });
for (const { name, content } of made.files) writeFileSync(name, content);
console.log(JSON.stringify(Object.fromEntries(made.mutants.map(({ id, fileName }) => [fileName, id]))));
"""
TEST = "import {{ test }} from 'node:test';\nimport '../../src/{name}.ts';\ntest('{name}', () => undefined);\n"


class Runner(TypedDict):
    command: str


class Config(TypedDict):
    commandRunner: Runner


class Package(TypedDict):
    type: str
    scripts: dict[str, str]


CONFIG = TypeAdapter(Config)
PACKAGE = TypeAdapter(Package)
MUTANTS = TypeAdapter(dict[str, str])


def output(folder: Path, *command: str, mutant: str | None = None) -> str:
    """What a command printed in this folder, with this mutant active."""
    env = {name: value for name, value in os.environ.items() if name != MUTANT}
    if mutant:
        env[MUTANT] = mutant
    return subprocess.run(command, cwd=folder, capture_output=True, check=True, text=True, env=env).stdout


def started(folder: Path, mutant: str | None = None) -> list[str]:
    """The tests the page's own command ran there, by the one name each test file has."""
    config = CONFIG.validate_json((PAGE / "stryker.config.json").read_text())
    told = output(folder, "sh", "-c", config["commandRunner"]["command"], mutant=mutant)
    return sorted(line.removeprefix("# Subtest: ") for line in told.splitlines() if line.startswith("# Subtest: "))


def make_page(tmp_path: Path) -> Path:
    """A page of three source files, each read by a test of its own, with the page's `lint/` and its scripts, told in
    TAP, beside them and a test of `test/lint/`, which is not the run's to start."""
    for name in ("money", "people", "plan"):
        write_file(tmp_path, f"src/{name}.ts", "export const isLate = (a: number): boolean => a > 1;\n")
        write_file(tmp_path, f"test/unit/{name}.test.ts", TEST.format(name=name))
    write_file(tmp_path, "test/lint/rule.test.ts", TEST.format(name="money"))
    scripts = PACKAGE.validate_json((PAGE / "package.json").read_text())["scripts"]
    told = {name: script.replace("--test ", "--test --test-reporter=tap ", 1) for name, script in scripts.items()}
    write_file(tmp_path, "package.json", PACKAGE.dump_json({"type": "module", "scripts": told}).decode())
    (tmp_path / "lint").symlink_to(PAGE / "lint")
    return tmp_path


def test_a_mutant_stryker_made_starts_the_tests_of_its_file_and_the_first_run_those_of_every_mutated_file(
    tmp_path: Path,
) -> None:
    page = make_page(tmp_path)
    script = ("node", "--input-type=module", "-e", INSTRUMENT, str(PAGE / "package.json"))
    mutants = MUTANTS.validate_json(output(page, *script, "src/money.ts", "src/people.ts"))
    assert [started(page, mutants["src/money.ts"]), started(page, mutants["src/people.ts"]), started(page)] == [
        ["money"],
        ["people"],
        ["money", "people"],
    ]


def test_every_test_is_started_when_no_file_carries_a_mutant(tmp_path: Path) -> None:
    assert started(make_page(tmp_path)) == ["money", "people", "plan"]
