# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""Every dependency version lives in one catalog.

Node: pnpm-workspace.yaml `catalog:`; every package.json names its dependencies as `catalog:` (or `workspace:` for a
workspace package). Python: the root pyproject.toml `[tool.uv] constraint-dependencies` (and
`build-constraint-dependencies`); every pyproject.toml names its dependencies without a version. The check also
fails on a dependency the catalog has no version for, and on a catalog version nothing uses.
The Node that runs them is named once too, in `.node-version`; what else names one is held to it (`node_release.py`).
pnpm checks only `pnpm add` against its catalog (catalogMode: strict) and uv has no catalog at all, hence this file.
Run from the repository root: `uv run python scripts/checks/catalog.py`.
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import NotRequired, TypedDict

import node_release
from parsing import group, parse_toml
from pydantic import TypeAdapter
from repo import ROOT, report

NAME = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[A-Za-z0-9,_-]+\])?$")  # a name, extras allowed
PIN = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==[A-Za-z0-9.]+$")


class PackageJson(TypedDict, total=False):
    dependencies: dict[str, str]
    devDependencies: dict[str, str]
    peerDependencies: dict[str, str]
    optionalDependencies: dict[str, str]


class Project(TypedDict, total=False):
    dependencies: list[str]


class BuildSystem(TypedDict, total=False):
    requires: list[str]


class Uv(TypedDict, total=False):
    constraint_dependencies: list[str]
    build_constraint_dependencies: list[str]


class Tool(TypedDict, total=False):
    uv: Uv


class Pyproject(TypedDict):
    project: NotRequired[Project]
    dependency_groups: NotRequired[dict[str, list[str]]]
    build_system: NotRequired[BuildSystem]
    tool: NotRequired[Tool]


PACKAGE_JSON = TypeAdapter(PackageJson)
PYPROJECT = TypeAdapter(Pyproject)
CATALOG_LINE = re.compile(r'^  "?([@\w./-]+)"?: \S+$')


def _toml(path: Path) -> Pyproject:
    raw = parse_toml(path.read_text())
    text = (
        json.dumps(raw)
        .replace('"dependency-groups"', '"dependency_groups"')
        .replace('"build-system"', '"build_system"')
        .replace('"constraint-dependencies"', '"constraint_dependencies"')
        .replace('"build-constraint-dependencies"', '"build_constraint_dependencies"')
    )
    return PYPROJECT.validate_json(text)


def node_problems() -> list[str]:
    lines = (ROOT / "pnpm-workspace.yaml").read_text().splitlines()
    start = lines.index("catalog:") + 1
    end = lines.index("", start)  # the catalog block ends at the first blank line
    catalog = {group(m) for line in lines[start:end] if (m := CATALOG_LINE.match(line))}
    out: list[str] = []
    used: set[str] = set()
    members = ("apps/*/web/package.json", "apps/*/server/package.json", "packages/*/package.json")
    manifests = [ROOT / "package.json", *sorted(path for pattern in members for path in ROOT.glob(pattern))]
    for path in manifests:
        pkg = PACKAGE_JSON.validate_json(path.read_bytes())
        sections = (
            pkg.get("dependencies", {}),
            pkg.get("devDependencies", {}),
            pkg.get("peerDependencies", {}),
            pkg.get("optionalDependencies", {}),
        )
        specs = {name: spec for section in sections for name, spec in section.items()}
        out += _manifest_problems(path.relative_to(ROOT).as_posix(), specs, Known(frozenset(catalog), used))
    out += [f"pnpm-workspace.yaml catalog: {name} is used by no package.json" for name in sorted(catalog - used)]
    return out


@dataclass(frozen=True)
class Known:
    """The names a catalog has a version for, and the set that collects the names in use."""

    names: frozenset[str]
    used: set[str]


def _manifest_problems(where: str, specs: dict[str, str], known: Known) -> list[str]:
    """One package.json's dependencies that are not `catalog:` or have no catalog version; marks the used ones."""
    out: list[str] = []
    for name, spec in specs.items():
        if spec.startswith("workspace:"):
            continue
        known.used.add(name)
        if spec != "catalog:":
            out.append(f"{where}: {name} is {spec!r}, not catalog:")
        elif name not in known.names:
            out.append(f"{where}: {name} has no version in pnpm-workspace.yaml catalog")
    return out


def _member_problem(where: str, dep: str, known: Known) -> str:
    """What is wrong with one member dependency, or an empty string; marks the used ones."""
    named = NAME.match(dep)
    if named is None:
        return f"{where} carries a version; the version belongs in the root constraint-dependencies"
    name = group(named).lower()
    known.used.add(name)
    return "" if name in known.names else f"{where} has no version in the root constraint-dependencies"


def python_problems() -> list[str]:
    root = _toml(ROOT / "pyproject.toml")
    uv = root.get("tool", {}).get("uv", {})
    pins = {group(m).lower() for c in uv.get("constraint_dependencies", []) if (m := PIN.match(c))}
    build_pins = {group(m).lower() for c in uv.get("build_constraint_dependencies", []) if (m := PIN.match(c))}
    out: list[str] = []
    used: set[str] = set()
    used_build: set[str] = set()
    for path in [ROOT / "pyproject.toml", *sorted(ROOT.glob("*/*/pyproject.toml"))]:
        doc = _toml(path)
        names = list(doc.get("project", {}).get("dependencies", []))
        names += [d for group in doc.get("dependency_groups", {}).values() for d in group]
        out += [_member_problem(f"{path.relative_to(ROOT)}: {dep}", dep, Known(frozenset(pins), used)) for dep in names]
        for dep in doc.get("build_system", {}).get("requires", []):
            if not NAME.match(dep):
                out.append(f"{path.relative_to(ROOT)}: build {dep} carries a version")
            else:
                used_build.add(dep.lower())
    out = [problem for problem in out if problem]
    out += [f"pyproject.toml constraint-dependencies: {n} is used by no member" for n in sorted(pins - used)]
    out += [
        f"pyproject.toml build-constraint-dependencies: {n} is used by no member"
        for n in sorted(build_pins - used_build)
    ]
    return out


def main() -> int:
    problems = node_problems() + python_problems() + node_release.problems()
    return report(problems, f"{len(problems)} dependencies outside the catalogs")


if __name__ == "__main__":
    sys.exit(main())
