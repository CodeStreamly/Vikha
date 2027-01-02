---
paths:
  - 'apps/**'
  - 'packages/**'
---

# What a screen needs is ordered, drawn and released by the design, and only then built

How the design session and Dev hand work to each other; the design repository points here. It changes only when both agree.

- **The order is Dev's to give**, from what the owner wants first. How many are worked on at once on each side:
  `workflow/finish-before-starting.md`; the owner's new idea is a card meanwhile.
- **The shape is agreed before the drawing.** Design writes on the card what the screen needs (the record, its fields, the
  answers and refusals); Dev answers there once, and it stands until the version. What is found later is a card of its own.
- **A design version is one task or two**, cut as soon as they are drawn and checked, never kept back to gather more.
- **Dev builds from a released version only**, the server's half included, and takes it as
  `design/take-every-new-version.md` says.
- **What is asked or decided about a task stands on its card**, never only in a message between sessions.
- **Heavy runs on one machine go in the order they were asked for**, whichever session asked; the last check before
  something goes out passes those that have waited less than an hour (`scripts/checks/turns.py --first`). A look in the
  browser and a short check are not heavy and never wait for one: what can be looked at or tested short is done then.
