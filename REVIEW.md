# Review instructions

Vikha's rules live in `AGENTS.md` and `.claude/rules/`; flag a change that breaks one of them and name the rule.

## What Important means here

Reserve Important for findings that break behaviour or leak data: wrong logic, money as a float or rounded before
it is shown, a query or a use case that is not scoped to its workspace (`workspace_id`, row-level security), a
server answer that sends a person what their rights do not let them see, a swallowed error, a migration that drops
or rewrites data without a way back, and anything that lets a gate or a hook in `scripts/checks/` pass what it
should refuse. Style, naming and refactoring are Nit at most.

## Cap the nits

Report at most five Nits per review.

## Do not report

- What `bash scripts/quality.sh` already enforces: lint, formatting, types, size limits, duplication, dead code,
  English only, the catalog of versions.
- `apps/gantt/design-system/`: the designer's drop, taken as it is.
- `pnpm-lock.yaml`, `uv.lock`, `README.md`'s roadmap (drawn by `scripts/checks/roadmap.py`) and the hooks table in
  `Docs/Quality.md` (drawn by `scripts/checks/hook_map.py`).

## Always check

- A real company's, client's or person's name, or real money figures, in code, tests, docs or commit messages: only
  invented data belongs in this repository.
- A secret, a token or a path to a workspace's private folder committed.
- A test whose expected value is computed the way the code computes it, or that asserts only a shape.
