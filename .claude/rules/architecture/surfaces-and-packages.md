---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'scripts/**'
---

# Code a second surface needs moves to a package in the same change

A surface is what a person or an agent uses Vikha through: the page today, the MCP server next, later a native app
(iPhone, Android, Mac) or another web app, each in its own folder under `apps/`.

- **One server for every surface.** A surface calls the server and nothing else: never the database, never a
  connector. A rule, a right or a piece of history lives in the server's use cases and in `@vikha/domain`, so a new
  surface adds screens, not rules; the server sends each surface only what the person may see.
- **One shape on the wire.** A type the server sends or takes is defined once, in a package, and every surface
  imports it; a surface never redefines a plan, a person or `Money` locally.
- **Where code goes.** Code one surface needs stays in that app. Code a second surface needs moves to a package
  under `packages/` in the same change, and both import it; a copy between workspaces fails the duplication stages
  (`architecture/duplication-and-dead-code.md`).
- **What a package may import.** A package of pure TypeScript (`@vikha/domain`) is open to every surface and the
  server. A package that needs the browser's DOM serves only web surfaces; one that needs React Native serves only
  native apps. A package never imports an app (`apps/*`) and never reads the environment, a key or a flag: they come
  from the app's composition root (`wiring.ts` on the server). Each package carries its own
  `.dependency-cruiser.cjs` that says this for it.
- **A native app** is built with Expo when it comes (its decision researched and recorded in its task first). Expo works
  with pnpm's isolated `node_modules` from SDK 54 on, so the strict settings above stay; `nodeLinker: hoisted` only
  if a React Native library refuses them, with the reason recorded (Expo's monorepo guide, read 2026-12-16).
