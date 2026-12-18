---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# The page keeps the same layers as the server

`main.ts` → `presentation/` | `infrastructure/` → `application/` → `domain/` (dependency-cruiser, fallow).

- `domain/`: the plan and rules over the design system's types. `application/`: use cases and ports.
- `infrastructure/`: the server calls; answers arrive as `unknown` and are narrowed. The network only here.
- `presentation/`: mounts the design system's `GanttApp`; the DOM only here.
- TypeScript strict with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, no `any`; ESLint
  strictTypeChecked; Prettier over the TypeScript, JavaScript, JSON and Markdown we own (`.prettierrc.json`). The
  server and `packages/domain` use the same compiler options and ESLint rules (`packageConfig` in `web/lint/config.ts`).
- Comments are TSDoc blocks only, every export documented (`code-documentation/`). The ESLint configuration is
  TypeScript in `web/lint/` (`config.ts` for the page, `docs.ts` shared with the plugin, `rules/` our own rules), apart
  from the page's layers; its tests are `test/lint/`, in the page's test run and its coverage floors.
