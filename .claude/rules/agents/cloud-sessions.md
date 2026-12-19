# A cloud session works on its own branch and merges its own green pull request

A session in Claude Code's cloud (claude.ai/code, a project thread, a routine) runs on Linux, without the owner's Mac,
its Keychain or its sandbox, so `bash scripts/quality.sh` cannot record a green run there and the commit gate cannot
pass. Such a session therefore:

- works on its own branch, `claude/<topic>`, made from the latest `origin/main`, and never pushes to `main`;
- checks its work with the stages' own commands that run on Linux (the tests, `eslint`, `tsc`, `prettier --check`,
  the repository checks' tests) and says in its report which stages it could not run;
- opens one pull request per stage (`workflow/staged-pull-requests.md`), which GitHub Actions checks, and merges it
  itself once every check is green and it has no conflicts, without waiting for the owner; a red or conflicting one
  is fixed first;
- before merging a change to the rules, the checks or CI, leaves the developer a short note in a Design-Dev dialog
  (`project/dialogs/` in CodeStreamly/Vikha-design), so the Mac pulls it between tasks;
- keeps its thread current: the checklist shows the true state of each step, every result and blocker is posted
  when it happens, and the thread is resolved only once its pull requests are merged;
- asks the owner on the thread's decision card where `AskUserQuestion` is missing;
- leaves the board's moves to the main session on the Mac, and names in the pull request each guard file it changed
  (`scripts/checks/`, `.githooks/`, `scripts/quality.sh`).
