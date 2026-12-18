---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Architecture: shared domain

The plan's shapes and the money rules that the server and the page both speak: types and pure functions only, no
I/O, no npm package (its `.dependency-cruiser.cjs`). Both import it by name; the page bundles it.
