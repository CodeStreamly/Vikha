# A cloud session works on its own branch and hands its work over as a pull request

A session in Claude Code's cloud (claude.ai/code, a project thread, a routine) runs on Linux, without the owner's Mac,
its Keychain or its sandbox, so `bash scripts/quality.sh` cannot record a green run there and the commit gate cannot
pass. Such a session therefore:

- works on its own branch, `claude/<topic>`, made from the latest `origin/main`, and never pushes to `main`;
- checks its work with the stages' own commands that run on Linux (the tests, `eslint`, `tsc`, `prettier --check`,
  the repository checks' tests) and says in its report which stages it could not run;
- opens a pull request, which GitHub Actions checks; the owner merges it, and only a green one;
- asks the owner on the thread's decision card where `AskUserQuestion` is missing;
- leaves the board's moves and the guard manifest to the main session on the Mac, and names in the pull request
  each guard file it changed (`scripts/checks/`, `.githooks/`, `scripts/quality.sh`), so the owner records them after
  the merge.
