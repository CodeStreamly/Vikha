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

# Product decision: how a project is run is set on the project

Projects are not run alike: one client wants to see each change, another needs none; one project has a fixed price, another
is paid by the hour. So what can differ from project to project is set on the project, as flexibly as it can be made.

- **The company's settings** hold what is common: its connections, people, roles, the pool of statuses, types and
  priorities, and the value each project starts from.
- **The project's settings** hold how this one is run: the limits after which something is a problem, which checks run,
  what Vikha does by itself and what it only offers, its boards and pages, its repositories, what its client sees.
- **A project follows the company's value until it sets its own**, shows which of the two it goes by, and can go back to
  the company's, later changes of it included (VH-491).
- **What a client sees is chosen on each project, for each client.** Nothing is open until somebody opened it, and nothing
  is written into the code as shown to every client (VH-428).
- **A new limit, check, automatic step or thing a client may see says in its card where it is set.** One that cannot be
  set on the project says why: a right, money that must add up, the law, a figure compared between projects.
