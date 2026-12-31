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

# Product decision: project knowledge

- Vikha builds **its own** knowledge per project: decisions, open questions, risks, agreements, people and contacts,
  notes. Each record carries its source, when it was taken and who brought it in; changes keep history.
- **A project or the company is linked to its sources** (a repository, the pages of a knowledge base): Vikha reads them
  itself and does not write to them; a fact keeps its place in the source, and one its AI read out of a text waits for a
  person (VH-433, VH-566). An agent also brings facts through MCP, checking for an existing record first (#16).
- A project may be a presale (VH-530); a pipeline of deals is not now.
