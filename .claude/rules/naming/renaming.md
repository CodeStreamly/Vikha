---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# A bad name touched is renamed everywhere in the same change

A change that touches a bad name renames it, with every importer, test and doc that mentions it, in the same commit.
