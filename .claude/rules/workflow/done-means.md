# Done means seen in the app, the gate green and one commit per task or stage

1. The task's «Done when» holds, seen in the running app where it shows on the page: Playwright when working in the
   background, the owner's Chrome (`mcp__claude-in-chrome__*`) when working with him.
2. `bash scripts/quality.sh` is green on exactly what is committed (`agents/gate.md`); change anything after the run,
   run it again.
3. A fix, or a change to existing behaviour, is checked with what it touches (the reported case, the way back, the
   neighbours, the edges, a test that fails on the defect): the skill `check-a-fix`; the report ends with «Noticed
   along the way» (`agents/defects.md`).
4. What the change made untrue in a doc or rule is fixed with it; what a person can now do goes into `Docs/Product/`
   (the skill `write-a-product-page`), nothing else the code says. Something a person keeps in Vikha (a new table, a new
   screen's records) is also added to the demo studio (`server/src/infrastructure/demo/`), through its own use case.
5. One commit per task, or per stage when the task ships in stages (`workflow/staged-pull-requests.md`), pushed to
   `origin main`; a cloud session opens a pull request per stage instead (`agents/cloud-sessions.md`). Never
   force-push or rewrite history.
6. A merged branch is deleted at once, on GitHub too; only `main`, release-please's branch and branches with unmerged
   work stay.
