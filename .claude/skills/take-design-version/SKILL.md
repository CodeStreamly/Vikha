---
name: take-design-version
description: Bring a new version of the Vikha design system into apps/gantt/design-system - pull the design clone for its change records, take the version's release checked against SHA256SUMS, do each version's «For Dev». Use when a new design version is out or a task needs one.
---

# Taking a new version of the design system

1. The task's issue names the version: the design session's comment at release gives its tag and pull request.
   `.venv/bin/python scripts/checks/design_pull.py` brings the clone up to its origin (every branch fetched, then a
   fast-forward; only a clone of the design repository, with its hooks off); read the «For Dev» of every version
   newer than ours in its `CHANGELOG.md` (what changed, the API, what the developer must do).
2. `.venv/bin/python scripts/checks/design_release.py <tag>` takes the version's GitHub release: every file
   `VERSION.json` → `files` names, checked against the release's SHA256SUMS (one off, nothing copied), and writes the
   tag, its commit and each sha256 into `VERSION.json`. A release file it says `VERSION.json` does not take is a new
   file of the version: add it to `files` and run it again.
3. Do each version's «For Dev»: new props, callbacks, renamed globals. Run `bash scripts/quality.sh`.
4. The version's «Tasks» says one of three of every open issue it touches; the design session sets the cards by it:
   - `#<n>: <what Dev does>`: ours now, in Todo;
   - `#<n> done: <what holds>`: whole with this version. Check it in the code, then name it in the footers of the commit
     that takes the version (`Closes #<n>`), since nothing else closes it;
   - `#<n> drawing: <what is left>`: stays on the Design view.

   A line that is wrong goes back to the design session with its number; neither side moves the other's cards.

5. An issue closed here may stand in `Docs/Product/` as not built yet: grep its number there.
