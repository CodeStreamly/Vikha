// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's layers (clean architecture), enforced by `pnpm run depcruise`:
 *
 *   main -> commands -> wiring (composition root) -> interface | infrastructure -> application -> domain
 *
 * - domain: pure rules; imports only itself and the shared types and rules of `@vikha/domain`.
 * - application: the use cases and their ports; imports the domain and `@vikha/domain`.
 * - infrastructure: implements the ports (PostgreSQL, Jira, Confluence, the calendars, the NBU, telemetry).
 * - interface: the HTTP server (Hono); it reaches the use cases and never an adapter: the composition root hands it
 *   what it needs.
 * - common: what infrastructure and interface share without depending on each other (JSON lines on stderr).
 * - wiring, commands, main: build and run everything; nothing below imports them.
 * Plus: no cycles, no orphans, nothing unresolvable, every npm import named in package.json, shipped code never
 * importing a test. The inner layers import no npm package but `@vikha/domain`, and no Node module that does I/O.
 * The rules themselves, each with its reason, are the `server` list of `../web/lint/depcruise.json`, beside the
 * rules every package holds.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const BASE = require('../web/lint/depcruise.json');

module.exports = {
  extends: 'dependency-cruiser/configs/recommended-strict',
  forbidden: [...BASE.rules, BASE.orphans, ...BASE.server],
  required: [...BASE.required, BASE.tests],
  options: BASE.options,
};
