---
id: VK-17
created: 2026-12-08
needs: [VK-1]
milestone: Foundation
design: ask-2026-12-08-version-in-settings
---

# The version in Settings

**What.** Settings shows the product version and the build (the short commit) the server answers at `/health`
(`Docs/Stack.md` → Versions). The page knows its own version from its build; when the server's version is newer than
the page's (a release went out while the page stayed open), the page offers a reload. Drawn only with what the
design system gives for it.

**Done when.** Settings shows the version and the build; after the server is upgraded, an open page offers a
reload, and a reload brings the new version; the comparison is SemVer (`0.10.0` is newer than `0.9.0`).
