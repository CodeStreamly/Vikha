# Going public

Done on 16 Dec 2026: the repository and the image `ghcr.io/codestreamly/vikha` are public. This list is what it took,
kept for the record.

1. `VIKHA_PRIVATE_WORDS=<file> bash scripts/quality.sh public-ready` passes: no word from the private list (kept
   outside the repository: names of the companies, clients and people of the workspaces) and no secret, in the files
   or in any commit. The files we run hold invented names only (the design system's demo data included).
2. The history starts as **one commit** (`chore: first commit`, made twice on 16 Dec 2026, the second time with the
   first released version 0.4.1): the old commits were replaced by it on `main` of this repository, so the Issues and
   Project 1 stay attached; the old tags, releases, images and branches are gone, and the changelogs start empty. The
   old history is kept as a `git bundle` outside the repository, with the owner.
   - The Issues keep each issue's edit history (every earlier text of its body, open to anyone who reads the issue):
     read for private words before the switch (112 issues and their comments, 16 Dec 2026), none found.
   - Those force pushes were the owner's own, typed by him: `history_guard.py` refuses one from an agent.
3. The licence is **AGPL-3.0** (the owner's decision, 8 Dec 2026: Vikha is meant to earn through paid hosting). Anyone
   may run and change it for free; whoever runs a changed Vikha as a service for others must publish their changes,
   so nobody builds a closed paid hosting on this code. `LICENSE` is added with the AGPL-3.0 text. The design
   system's build (`apps/gantt/design-system/`) stays in the repository, so Vikha builds and runs for everyone, under
   a licence of its own (`apps/gantt/design-system/LICENSE`, `REUSE.toml`): used unchanged and only as part of Vikha;
   its sources stay closed; its fonts keep the OFL and its Lucide icons the ISC licence (`LICENSE-lucide.txt`).
   - **A contributor licence agreement (CLA)** from the first outside contribution: `CLA.md` v1.0, signed through
     the CLA assistant GitHub App (https://cla-assistant.io), its text in a gist linked to the repository and bots
     allowlisted. Each contributor grants CodeStreamly (Ievgen Chugunov's sole proprietorship in Ukraine) the right
     to use their code under other licences too, and CodeStreamly promises it stays available under AGPL-3.0 or
     another OSI-approved licence. It cannot be added for code already taken without it.
   - **Open core**: `ee/LICENSE.md` (the Vikha Commercial License, in Papermark's shape) covers the `ee/` folder,
     empty for now; `LICENSE` stays the verbatim AGPL-3.0 text so GitHub and the image registry name the licence,
     and the README says which folder is which.
   - `CLA.md` and `ee/LICENSE.md` follow the sources above; they are not legal advice. A lawyer reads them when the
     business needs one (the first paid feature in `ee/`, a dispute), not before the switch.
   - **The name «Vikha» is a trademark** to register before the paid hosting starts: the licence covers the code,
     not the name.
   - How it earns: the hosted Vikha (sign up, pay, nothing to install); paid features for large teams (open core:
     SSO, audit log, advanced rights, support); a commercial licence for companies whose rules forbid AGPL.
4. The README is written for a stranger: what Vikha is, `docker compose up`, the first-run wizard, where the
   database lives, how to report a problem (`SECURITY.md` for vulnerabilities). Done on 8 Dec 2026 as far as the
   code allows (no screenshot: real data must never appear in one); the wizard comes with VK-2. `LICENSE`,
   `CONTRIBUTING.md`, `CLA.md` (signed through CLA assistant on the first pull request), `SECURITY.md` and `CODE_OF_CONDUCT.md` are in place.
5. Then: GitHub → Settings → Change visibility → Public. With it, in the repository's settings: secret scanning
   with push protection, private vulnerability reporting, the dependency graph and Dependabot alerts on (Dependabot's
   own pull requests off: each dependency is researched in its task first); a fork's pull request runs workflows only
   after approval for every outside contributor.
   The image `ghcr.io/codestreamly/vikha` does not follow: a package takes the repository's access, not its
   visibility. It was made public by hand (the organisation's Packages settings allow public packages; the package's
   settings → Danger Zone → Change visibility); that cannot be undone. Anyone pulls it without a login.
6. The same day, a live demo on invented data (the owner's decision, 9 Dec 2026: not before the code opens, so
   nothing leaks early): the designer's clickable prototype as static files on codestreamly.com (`/vikha`, or
   `/vikha/demo` once the hosted app takes `/vikha`). It opens straight on the app, English by default, with a thin
   «Demo on invented data» strip; the designer's screen list and the «Tweaks» levers are left out.
