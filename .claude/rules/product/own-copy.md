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
- **Installed with one command**, by an agent from the repository's link or by the person, with no question: it takes its
  defaults, stops only for what it cannot settle (it names the option), and opens the copy's own address, where the
  page asks for the company's name and address. An old copy is brought back only when the person names its folder.
  Install only: the tracker, its account and the team are set by the person on the page.
- **Signing in to a copy:** a copy on its own machine (every host name it answers is local) is entered by a name, no
  password and no invites: the copy keeps every name entered and lists them in any browser, beside «Another name», and
  each has a workspace of its own, its data apart, that name its owner; a new one makes it by the steps (#379, #386),
  stays in the list if it leaves them, and leaves it with its deleted workspace (#383); or with Google, by any account,
  each with a workspace of its own too. A name is the way in only until there is an address: once a company has its
  owner's account, that account alone opens it (#768). Google is set up once for the whole copy (#237), by whoever
  manages it (`product/copy-administrators.md`). A copy on the internet signs in with Google only, and lets in only
  whom its workspaces added. No other way: no password, no one-time code by e-mail. Each copy brings its own Google
  client, entered on the page, never ours: our secret is in no image, and Google answers only to addresses we
  registered. CodeStreamly's hosted Vikha signs in with our client.
- **A copy on its own machine opens at `vikha.local` only until it has a company:** the first screen offers Google, its
  set-up led through there, or a name (#764); then the company and its address, never skipped. From then on
  `vikha.local` shows no page and leads to the company opened last (#766), agents answered there as before.
- **Who you are in the tracker:** nobody is added to a local copy, so there is no list to pick oneself from; when a
  connector brings its people (Jira today), the person who entered says which of them they are, skippable and
  changeable. A match, not a sign-in: it proves nothing and lets no one in (#274).
