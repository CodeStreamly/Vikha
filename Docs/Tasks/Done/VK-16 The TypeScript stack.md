---
id: VK-16
created: 2026-12-08
needs: [VK-15, VK-18]
milestone: Foundation
design: none (technical; Docs/Stack.md)
---

# The TypeScript stack

**What.** The server moves from Python to TypeScript as `Docs/Stack.md` decides: Hono on Node 24 LTS, Kysely over the local Supabase Postgres, zod at the boundaries, a shared `packages/domain` used by the server and the page, money as a `Money` value object in integer minor units (never a float). The layers stay as they are (domain, application, infrastructure, interface); every Python test is carried over as a Vitest test with the same cases, so behaviour is proven unchanged. The page keeps React + Vite and moves to the shared types. The quality gates become one TypeScript set (`Docs/Stack.md` → Quality gates); the Python stages, ruff, mypy and pytest go. The migrations stay the schema, unchanged.

**Done when.** The app runs on the new server with all of the owner's data and the page shows the same plan, payments and procurements as before; every former test exists in Vitest and passes; no Python is left in the server; no money value is a float; every quality stage is green; `README.md`, `architecture.md` and the rules describe the new stack and `Docs/Stack.md` no longer says "until VK-16"; the size baseline (`scripts/checks/size-baseline.json`) is empty.

**The version.** The Python server answers the product version at `/health` (`version`, read from `version.txt`,
built into the image). The TypeScript server keeps that answer, adds the build (short commit), and the image is
tagged `<version>+<sha>`; the page's build embeds its own version for VK-17 (`Docs/Stack.md` → Versions).
