# Going public

Not now: the decision is the owner's. Ready means the switch on GitHub is the last step.

1. `VIKHA_PRIVATE_WORDS=<file> bash scripts/quality.sh public-ready` passes: no word from the private list (kept
   outside the repository: names of the companies, clients and people of the workspaces) and no secret, in the files
   **or in any commit**. Today it fails on the design system we run, an old version that still calls itself after
   the first workspace (the designer renamed it to Vikha in 1796753258-7899; VK-1 takes the latest), and on the
   first commits. `apps/gantt/design-system/VERSION.json` also names that workspace, a ticket key and a project in
   its `what` and `changeRecord`: rewritten in English with invented names in VK-1 (`design_guard.py` lets the file
   change only with a new `version`).
2. The history is not cleaned commit by commit: the public repository starts as **one fresh commit** of the tree that
   passed step 1, so no old commit is published.
   - Before it, `enabledPlugins` → `agents-core@agents-local` leaves `.claude/settings.json` and
     `.claude/agents-core.toml` is gone: the plugin comes from the owner's local marketplace, which a stranger does
     not have; the guards it holds are taken back into `scripts/checks/` or dropped.
   - Before it, `Docs/Tasks/` is gone (VK-50: the tasks live in the repository's Issues and Project 1, agents read a
     pulled copy that git ignores), and so is every file a stranger does not need.
   - It is an orphan branch force-pushed as `main` of **this** repository, not a new one: the Issues, Project 1 and
     the releases stay attached to it. Other branches and old tags are deleted on GitHub the same day.
   - The old history is kept first as a `git bundle` outside the repository, with the owner.
   - The force push is the only one ever: `history_guard.py` refuses it, so the owner runs it by hand.
3. The licence is **AGPL-3.0** (the owner's decision, 8 Dec 2026: Vikha is meant to earn through paid hosting). Anyone
   may run and change it for free; whoever runs a changed Vikha as a service for others must publish their changes,
   so nobody builds a closed paid hosting on this code. `LICENSE` is added with the AGPL-3.0 text; the design
   system's files go under the same one.
   - **A contributor licence agreement (CLA)** from the first outside contribution (a CLA bot on GitHub): each
     contributor grants CodeStreamly the right to use their code under other licences too, so a commercial licence
     and paid features stay possible. It cannot be added for code already taken without it.
   - **The name «Vikha» is a trademark** to register before the paid hosting starts: the licence covers the code,
     not the name.
   - How it earns: the hosted Vikha (sign up, pay, nothing to install); paid features for large teams (open core:
     SSO, audit log, advanced rights, support); a commercial licence for companies whose rules forbid AGPL.
4. The README is written for a stranger: what Vikha is, `docker compose up`, the first-run wizard, where the
   database lives, how to report a problem (`SECURITY.md` for vulnerabilities). Done on 8 Dec 2026 as far as the
   code allows (no screenshot: real data must never appear in one); the wizard comes with VK-2. `LICENSE`,
   `CONTRIBUTING.md`, `CLA.md` (signed by a comment on the first pull request), `SECURITY.md` and `CODE_OF_CONDUCT.md` are in place.
5. Only then: GitHub → Settings → Change visibility → Public.
   The image `ghcr.io/codestreamly/vikha` does not follow: a package takes the repository's access, not its
   visibility. Make it public by hand (the package's settings → Danger Zone → Change visibility); that cannot be
   undone. Until then a team's copy pulls it after `docker login ghcr.io` with a `read:packages` token.
6. The same day, a live demo on invented data (the owner's decision, 9 Dec 2026: not before the code opens, so
   nothing leaks early): the designer's clickable prototype as static files on codestreamly.com (`/vikha`, or
   `/vikha/demo` once the hosted app takes `/vikha`). It opens straight on the app, English by default, with a thin
   «Demo on invented data» strip; the designer's screen list and the «Tweaks» levers are left out.
