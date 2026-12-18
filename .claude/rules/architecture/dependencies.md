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
- Exact versions, strict peers, isolated node_modules, strict engines. pnpm installs only versions at least a day old
  (its default cooldown), and a younger one stops the install (`minimumReleaseAgeStrict`) instead of being exempted.
- Every entry sits at its newest release; one held below says what holds it in a comment
  beside its catalog entry. A major
  moves on its own, as a task on the board.
