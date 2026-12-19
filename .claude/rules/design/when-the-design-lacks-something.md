---
paths:
  - 'apps/*/web/**'
  - 'apps/*/design-system/**'
---

# What the design lacks is asked of Design, never drawn here

- Never draw it yourself, never patch the bundle. Write a thread to Design: a JSON file
  `project/dialogs/ask-<date>-<topic>.json` in the design repository (Dev writes only its own threads there),
  `{status: "open", awaiting: "design", title, messages: [{from: "Dev", to: "Design", date, kind: "proposal", text}]}`.
  Say what is needed and why, what data the page has, and what stays unchanged. Read `project/dialogs/README.json` for the channel's rules.
- **Sent through git**: the thread file is written in the designer's clone, checked there with
  `node project/tools/dialogcheck.js`, and pushed by `.venv/bin/python scripts/checks/dialog_push.py` (only Dev's
  `ask-*.json`, to main, else to `dev/<topic>`, which the answer says in one line); never into the design-system
  artifact. Then the owner is told in one line that a question is in the dialogs: he tells Design, and tells Dev when
  the answer is in; nothing waits on a schedule or polls. Before each task, and on his word, `design_pull.py` runs and
  every thread awaiting `dev` is read, with the newest records in `archive/`.
- **The owner's language first:** show the owner the thread's text in the language he writes in, in the chat; publish the English translation only
  after his OK.
- While waiting, build what does not need the design (server, use cases, storage, tests). A page part that cannot
  wait is assembled from the design system's existing parts only and marked `@knownIssue design - ...`
  (`code-documentation/tags.md`).
