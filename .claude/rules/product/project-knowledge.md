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
- It **connects to nobody's knowledge system**. An agent reads any source it needs and writes the facts into Vikha
  through MCP, checking for an existing record first (VK-13).
- Presales (deals by stage) is not now; maybe later.
