---
id: VK-49
created: 2026-12-12
needs: [VK-40]
milestone: Foundation
design: ask-2026-12-12-update-in-settings
---

# Install from a release link, update from Settings

**Why.** Vikha is planned as open source. A team runs its own copy on its own machine, which nobody else can
reach: it installs Vikha from a link it can open, and later updates it by pressing a button in Settings, or by
following the release's link. Nothing may need a checkout of this repository or a person from CodeStreamly.

**What.**

- Every product release publishes, beside the image (`ghcr.io/codestreamly/vikha:<version>`, public):
  an install bundle `vikha-deploy-<version>.tar.gz` attached to the GitHub release (the copy's `compose.yaml`, the
  update script with its backup library, an `.env.example` and the install guide), and release notes that start
  with the two commands to install or update. The bundle is self-contained: nothing in it reads this repository.
- `deploy/` gets an `updater` service: the only part with the Docker socket, reachable only from the app on the
  copy's internal network, behind a secret the two share. It accepts one request, "update to <version>", only for a
  version that is a published release newer than the running one, and runs the same steps as `upgrade.sh`: pull,
  stop, dump, start, wait for `/health`, roll back to the dump on a failure. It reports its progress.
- The server answers the latest published release (read from the registry's public tag list, cached) and, for a
  person with the settings right, starts an update through the updater (a use case; the HTTP handler only calls
  it). A copy without the updater says updates are by command.
- Settings shows the version and the build (VK-17) and, when a newer release exists, "Update to <version>" with a
  link to its notes; pressing it shows progress, and the page reloads onto the new version when `/health` says so.
  Built only from the design system's existing atoms and molecules until the designer draws it; every such place is
  marked in the code as waiting on design, the way the marker rule says (`.claude/rules/code-documentation.md`).
- A thread to the designer (`ask-2026-12-12-update-in-settings`) says what was added and what it needs.

**Done when.**

- On a machine with only Docker, the steps on the release page install a working copy (checked in a throwaway
  folder with the image pulled anonymously).
- After a newer release, the button in Settings updates that copy; a release that fails to start rolls back to the
  dump and the previous version, and the page says so.
- The updater refuses a version that is not a published release, a downgrade, and a request without the secret
  (tests).
- `bash scripts/quality.sh` green.

**Owner's step.** The image's package is made public on GitHub (its settings → Danger Zone → Change visibility),
once, by the owner; it cannot be undone (`Docs/Going-public.md`).
