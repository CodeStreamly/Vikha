---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
  - 'LICENSE'
  - 'CLA.md'
  - 'scripts/checks/open_core.py'
---

# Product decision: business and licence

- Vikha is meant to earn: paid hosting, paid features for large teams, a commercial licence.
- The repository is public under **AGPL-3.0** (`Docs/Going-public.md`), with a **CLA** from the first outside
  contribution; «Vikha» to be registered as a trademark before paid hosting.
- The model is **open core, as Papermark does it**: the core is AGPL-3.0 and anyone may self-host it; the paid
  features for large teams live in an `ee/` folder under CodeStreamly's commercial licence (production use only with
  a subscription); CodeStreamly's hosted Vikha is the paid service. Everything outside `ee/` builds and runs with
  that folder deleted, and no feature limit lives in an AGPL file (stage `open-core`). The CLA is a licence, not an assignment: it lets
  CodeStreamly offer a contribution under the commercial licence too, and promises it stays available under
  AGPL-3.0 (VK-59).
