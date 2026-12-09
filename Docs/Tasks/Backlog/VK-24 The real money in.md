---
id: VK-24
created: 2026-12-09
needs: [VK-20, VK-21, VK-22, VK-23]
milestone: Money and load
design: none (data; the owner's sources)
---

# The real money in

**What.** Bring the first workspace's real figures into our database once, through the same save handlers (so
each has its log): people's rates and salaries, the payouts so far, commission agreements, overheads, project
budgets (from Activity Timeline's budgets where one exists). The sources are the owner's restricted files; nothing
of them goes into git, tests use made-up figures.

**Done when.** The P&L for November 2026 per project and per milestone is built from real data, and the owner
checks it against what he knows; every difference is either fixed in the data or written down as a question.
