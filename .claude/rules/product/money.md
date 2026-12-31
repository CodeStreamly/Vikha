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

# Product decision: money

- **Vikha makes and sends no invoice.** A person does, and writes it down on its payment, or it comes with the payments
  file (VH-551).
- **An amount is never converted in silence**: it stays in its own currency, and a sum in another one says by which rate
  and of which day (VH-16).
- **Pay is never written to a tracker**, nor anywhere outside Vikha.
- **Money is shown wherever it matters, to whoever may see it**: in a warning, on the overview, a person's rate on their
  own card. Everybody else is told of the same thing without the sum (`product/foresight.md`).
