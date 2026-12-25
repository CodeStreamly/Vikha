---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
---

# Product decision: a team's own copy

- Installed once; after that it keeps itself up to date. **Automatic updates are on by default** and run at night in
  the team's time zone, when nobody works; Settings can turn them off and offers «Update to …» at any time. Every
  update dumps the database first and goes back to the old version if the new one does not start. A release that
  needs a person's step (a breaking change) is never installed automatically: Settings shows it with the button.
- **A copy whose team changed Vikha's code waits for its team**: nothing is installed by itself; Settings says that a
  new version is out, the team's agent merges it into their changes, or a person replaces the build with the official
  one after a warning (#402).
- **Installed by an agent from the repository's link**, which first asks, all at once and each with its default: where
  (the folder), a new copy or one brought back from an old copy's folder (its data, key and settings), the address
  and the port; then installs with no other question and opens the address. Install only: the tracker, its
  account and the team are set by the person on the page.
- **Signing in to a copy:** a copy on its own machine (every host name it answers is local) is entered by a name, no password and no
  invites: the copy keeps every name entered and lists them at sign-in in any browser, beside «Another name», and
  each name has a workspace of its own, its data apart, that name its owner; a new one makes it by the steps (#379,
  #386), stays in the list if it leaves them, and leaves it with its deleted workspace (#383); or with Google, when it
  is set up, by any account, each with a workspace of its own as a name has: both ways stay, and Google is set up once for the whole copy
  (#237), by whoever manages it (`product/copy-administrators.md`). A copy on the
  internet signs in with Google only, and lets in only whom its workspaces added. No other way: no password, no one-time code by e-mail. Each copy brings its own Google client, entered in its Settings on the page (client ID and secret),
  never ours: our client's secret is in no image, and Google sends its answer only to the addresses we registered.
  CodeStreamly's hosted Vikha signs in with our client.
- **Who you are in the tracker:** nobody is added to a local copy, so there is no list to pick oneself from; when a
  connector brings its people (Jira today), the person who entered says which of them they are, skippable and
  changeable. A match, not a sign-in: it proves nothing and lets no one in (#274).
