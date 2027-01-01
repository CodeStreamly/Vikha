---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Every dependency comes from one catalog, at its newest release

- One catalog: Node versions only in `pnpm-workspace.yaml` → `catalog:`, Python (the repository checks' tools only) in
  the root `pyproject.toml` → `[tool.uv] constraint-dependencies`; manifests say `catalog:` or a bare name. `pnpm add` and `uv add` from the
  root; `scripts/checks/catalog.py` fails on anything else. No npm code runs in the page at run time.
- Node itself is one exact release, named in `.node-version`: the gate runs on its official build alone, GitHub's runs
  read the file, the image's `FROM node:` lines name it (`scripts/checks/node_release.py`, in the stage `catalog`).
- Exact versions, strict peers, isolated node_modules, strict engines. pnpm installs only versions at least a day old
  (its default cooldown), and a younger one stops the install (`minimumReleaseAgeStrict`) instead of being exempted.
- Every entry sits at its newest release, Node at the newest of its line, raised by hand in `.node-version` and the
  `FROM` lines: the release command tells of a newer one, and stops for a security one. An entry held below says what
  holds it in a comment beside it in the catalog. A major moves on its own, as a card of its own.
