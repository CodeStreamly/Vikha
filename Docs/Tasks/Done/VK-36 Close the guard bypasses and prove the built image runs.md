---
id: VK-36
created: 2026-12-09
needs: []
milestone: Foundation
design: none
---

# Close the guard bypasses and prove the built image runs

**What.** The guards of VK-18 hold against an agent that tries to get around them, and the image the app ships in is
proven to start. Protected paths are compared case-insensitively, after resolving `..` and symlinks, in every guard
(macOS paths are case-insensitive: `.Claude/Approved-Weakenings.json` is the owner's file too).
`.claude/settings.json` carries `permissions`: Edit and Write of the owner's approvals file are denied; edits of the
guard scripts, the hooks' settings, git's hooks, `scripts/quality.sh` and the lint configs the guards protect ask the
person first. A quality stage `guards` checks a sha256 manifest of the guard files, kept in the owner's approvals
file, so a guard changed without the owner fails the gate. A Bash hook refuses a shell command that writes a
protected path (a redirect, `tee`, `sed -i`, `cp` or `mv` onto it, an interpreter's inline code or heredoc naming
it). A quality stage `image` builds the production image, runs it on a free port against a throwaway database and an
invented team, waits for `/health` to answer 200 with the version, and removes everything it started. The error
handling of VK-18 is checked against the running app: a 500 carries a code and a request id and is reported, reports
are scrubbed, the page's uncaught errors reach `/api/errors`.

**Done when.** Each bypass above has a test that tries it and sees it refused; the stage `image` is red on an image
that misses a module the server imports (tried once by hand); the stage `guards` is red when a guard file changes
and the owner has not recorded its new hash; the live checks hold, each one also held by a test; `Docs/Quality.md` →
Hooks says all of it; `bash scripts/quality.sh` is green.
