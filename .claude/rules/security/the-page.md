---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/infrastructure/**'
  - 'apps/*/server/src/wiring.ts'
  - 'apps/*/web/src/infrastructure/**'
  - 'apps/*/compose.yaml'
  - 'apps/*/.env.example'
---

# Security: the page

- The network only in `infrastructure/`; answers arrive as `unknown` and are narrowed.
- No `innerHTML` and no string-built markup: everything is drawn by the design system.
- Nothing secret in `localStorage`; it holds view settings only.
