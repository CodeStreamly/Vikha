# Every task is one card in Vikha

- A task is a card of project VH in the hosted Vikha, made there only; its id is its key `VH-<n>` (`#<n>`: an issue on
  GitHub, on a card its label `GitHub #<n>`). No work starts without one, apart from a defect fixed on the spot
  (`agents/defects.md`) and a small change to the checks or the docs (a `fix`, `chore` or `docs` commit).
- A card starts in Backlog. When its turn comes it goes to Elicited if a screen is to be drawn, unless the owner says to
  build it first, else to To Do (`design/what-stands-on-a-card.md`, `workflow/a-good-card.md`).
- It is picked, moved and commented on by the skill `move-a-task`: what is asked, answered or decided about a task
  stands on its card. The checks read `Docs/Tasks/cards.json` (`workflow/task-copy.md`).
- Every task is a child of one epic (type `epic`, titled `Epic: <area>`); a task that fits no epic gets a new epic.
- A new task is cut only from an agreed decision or a design record; anything else is a question to the owner.
- A feature is written by the skill `create-business-requirements`, a defect by `create-bug-report`: no card is
  written by hand. Each criterion is checked by a test that carries its number (`test('AC2: ...')`), written first.
- The order: first a bug that holds a release, then the tasks that guard the work itself (hooks, gates, rules), then
  infrastructure, then product. Within a group, the lowest-numbered card in To Do whose blockers are done, unless the
  owner names one.
- **The bug week**, each month's first from February 2027: bugs alone, by priority.
