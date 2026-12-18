---
name: take-design-version
description: Bring a new version of the Vikha design system into apps/gantt/design-system - pull the designer's clone, copy the files named in VERSION.json, do each change record's «Your side». Use when Design published a new version or a task needs one.
---

# Taking a new version of the design system

1. `.venv/bin/python scripts/checks/design_pull.py` brings the clone up to its origin (every branch fetched, then a
   fast-forward; only a clone of the design repository, with its hooks off). A new version comes with a change record
   there:
   `project/dialogs/archive/canvas-<date>-<topic>.json` (what changed, the API, «Your side»: what the developer
   must do). Read every record newer than our version.
2. Copy the files named in `VERSION.json` → `files` from the clone, each from the path it names there (most under
   `project/components/`, `tokens.css` from `project/tokens.css`), unchanged; write the version, the clone's commit
   (`commit`, `source`) and the new sha256 into `VERSION.json`.
3. Do «Your side» of each record: new props, callbacks, renamed globals. Run `bash scripts/quality.sh`.
