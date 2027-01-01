---
name: take-design-version
description: Bring a new version of the Vikha design system into apps/gantt/design-system - pull the design clone for its change records, take the version's release checked against SHA256SUMS, do each version's «For Dev». Use when a new design version is out or a task needs one.
---

# Taking a new version of the design system

1. The task's card names the version: the comment it got at release gives its tag and pull request.
   `.venv/bin/python scripts/checks/design_pull.py` brings the clone up to its origin (every branch fetched, then a
   fast-forward; only a clone of the design repository, with its hooks off); read the «For Dev» of every version
   newer than ours in its `CHANGELOG.md` (what changed, the API, what the developer must do).
2. `.venv/bin/python scripts/checks/design_release.py <tag>` takes the version's GitHub release: every file
   `VERSION.json` → `files` names, checked against the release's SHA256SUMS (one off, nothing copied), and writes the
   tag, its commit and each sha256 into `VERSION.json`. A release file it says `VERSION.json` does not take is a new
   file of the version: add it to `files` and run it again.
3. Do each version's «For Dev»: new props, callbacks, renamed globals. Run `bash scripts/quality.sh`.
4. The version's «Tasks» says one of four of every open card it touches (`#<n>`, in the entries up to v2026.12.31.2, is
   the card labelled `GitHub #<n>`). At its release the design session says the same on the card, in a comment that names the version's tag
   and the part the version carries, and moves the card once nothing of the design is left on it:
   - `VH-<n>: <what Dev does>`: ours now, in To Do;
   - `VH-<n> done: <what holds>`: whole with this version, in To Do as well, since a person has it only once Vikha's
     own release carries it. Check it in the code, name it in the footers of the commit that takes the version
     (`Closes VH-<n>`), then Done and Released (`move-a-task`). A card of the design repository alone (its checks, its
     tools) goes from the design session straight to Released;
   - `VH-<n> part: <what of it is here>`: a part of the card, or something for one already In Progress. There is
     something to take; its status is not touched;
   - `VH-<n> drawing: <what is still to be drawn>`: stays with the design, nothing to take.

   A line that is wrong is answered in that comment's thread.

5. A card finished here may stand in `Docs/Product/` as not built yet: grep its key there, and the number of its label
   `GitHub #<n>`.
