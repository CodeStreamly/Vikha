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

# Product decision: time off is kept in Vikha

- **Time off is asked for, answered and kept in Vikha alone**: it reads no calendar of the team and writes into none.
  What once came from one is a time off like any other, its history as it was (VH-930).
- **A person asks, and the request goes along a chain** the company sets for each kind of time off: who agrees, who
  gives the one final yes, who is only told; a kind may need nobody's yes. Nobody answers their own request while
  somebody else can (VH-794). What one who decides enters for another person is approved at once. Until the chain is
  built, one yes of whoever may edit time off decides.
- A request not decided yet is shown as tentative and changes no load. Whoever decides sees the work on those
  days first; Vikha warns and never moves it (#423).
- **Colleagues see only that somebody is away.** The kind (leave, sick, unpaid, other) and the note reach only the
  person and those who decide (#423).
- **A person's availability is their own**: their working days and hours (#424) and the public holidays of their country,
  the workspace's when none is set (#425).
- A yearly allowance of leave and what is left of it are kept (#426).
