"""Every dependency version lives in one catalog.

Node: pnpm-workspace.yaml `catalog:`; every package.json names its dependencies as `catalog:` (or `workspace:` for a
workspace package). Python: the root pyproject.toml `[tool.uv] constraint-dependencies` (and
`build-constraint-dependencies`); every pyproject.toml names its dependencies without a version. The check also
fails on a dependency the catalog has no version for, and on a catalog version nothing uses.
pnpm checks only `pnpm add` against its catalog (catalogMode: strict) and uv has no catalog at all, hence this file.
Run from the repository root: `uv run python scripts/checks/catalog.py`.
"""

from __future__ import annotations

import json
import re
import sys
import tomllib
from pathlib import Path
from typing import NotRequired, TypedDict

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
    raw = tomllib.loads(path.read_text())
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
    catalog = {m.group(1) for line in lines[start:end] if (m := CATALOG_LINE.match(line))}
    out: list[str] = []
    used: set[str] = set()
    manifests = [ROOT / "package.json", *sorted(ROOT.glob("apps/*/web/package.json"))]
    for path in manifests:
        pkg = PACKAGE_JSON.validate_json(path.read_bytes())
        for section in (
            pkg.get("dependencies", {}),
            pkg.get("devDependencies", {}),
            pkg.get("peerDependencies", {}),
            pkg.get("optionalDependencies", {}),
        ):
            for name, spec in section.items():
                where = f"{path.relative_to(ROOT)}: {name}"
                if spec.startswith("workspace:"):
                    continue
                used.add(name)
                if spec != "catalog:":
                    out.append(f"{where} is {spec!r}, not catalog:")
                elif name not in catalog:
                    out.append(f"{where} has no version in pnpm-workspace.yaml catalog")
    out += [f"pnpm-workspace.yaml catalog: {name} is used by no package.json" for name in sorted(catalog - used)]
    return out


def python_problems() -> list[str]:
    root = _toml(ROOT / "pyproject.toml")
    uv = root.get("tool", {}).get("uv", {})
    pins = {m.group(1).lower() for c in uv.get("constraint_dependencies", []) if (m := PIN.match(c))}
    build_pins = {m.group(1).lower() for c in uv.get("build_constraint_dependencies", []) if (m := PIN.match(c))}
    workspace = {"vikha-common", "vikha-test-tooling"}
    out: list[str] = []
    used: set[str] = set()
    used_build: set[str] = set()
    for path in [ROOT / "pyproject.toml", *sorted(ROOT.glob("*/*/pyproject.toml"))]:
        doc = _toml(path)
        names = list(doc.get("project", {}).get("dependencies", []))
        names += [d for group in doc.get("dependency_groups", {}).values() for d in group]
        for dep in names:
            where = f"{path.relative_to(ROOT)}: {dep}"
            if not (named := NAME.match(dep)):
                out.append(f"{where} carries a version; the version belongs in the root constraint-dependencies")
            elif (name := named.group(1).lower()) not in workspace:
                used.add(name)
                if name not in pins:
                    out.append(f"{where} has no version in the root constraint-dependencies")
        for dep in doc.get("build_system", {}).get("requires", []):
            if not NAME.match(dep):
                out.append(f"{path.relative_to(ROOT)}: build {dep} carries a version")
            else:
                used_build.add(dep.lower())
    out += [f"pyproject.toml constraint-dependencies: {n} is used by no member" for n in sorted(pins - used)]
    out += [
        f"pyproject.toml build-constraint-dependencies: {n} is used by no member"
        for n in sorted(build_pins - used_build)
    ]
    return out


def main() -> int:
    problems = node_problems() + python_problems()
    return report(problems, f"{len(problems)} dependencies outside the catalogs")


if __name__ == "__main__":
    sys.exit(main())
