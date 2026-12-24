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

- **Vikha is the main place of time off**; a connected calendar is one integration of it: Vikha writes approved time
  off there, by the name alone, an event somebody else put there comes in as a request that follows it while it
  waits (moved with it, withdrawn when it is deleted), and where the two differ Vikha is right (#427).
- **A person asks, the PM decides** (whoever has the right to edit time off); what the PM enters is approved at once. A
  request not decided yet is shown as tentative and changes no load. Before deciding the PM sees the work on those
  days; Vikha warns and never moves it (#423).
- **Colleagues see only that somebody is away.** The kind (leave, sick, unpaid, other) and the note reach only the
  person and those who decide (#423).
- **A person's availability is their own**: their working days and hours (#424) and the public holidays of their country,
  the workspace's when none is set (#425).
- A yearly allowance of leave and what is left of it are kept (#426).
