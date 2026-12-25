// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared domain's rules, enforced by `pnpm run depcruise`: it is pure and stands alone.
 *
 * - src/ imports nothing but itself: no npm package, no Node core module, nothing of the server or the page, so
 *   the page's bundle and the server both take it as it is.
 * - test/ reaches src/ and the test runner and assertions only.
 * Plus what every package holds (`apps/gantt/web/lint/depcruise.json`): no cycles, nothing unresolvable, no
 * dependency named twice; and no orphans.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const BASE = require('../../apps/gantt/web/lint/depcruise.json');

module.exports = {
  extends: 'dependency-cruiser/configs/recommended-strict',
  forbidden: [
    ...BASE.rules,
    { name: 'no-orphans', severity: 'error', from: { orphan: true, pathNot: '\\.test\\.ts$' }, to: {} },
    {
      name: 'domain-stands-alone',
      comment: 'The shared domain imports only itself: no npm package, no Node core module, no other folder.',
      severity: 'error',
      from: { path: '^src/' },
      to: { pathNot: '^src/' },
    },
    {
      name: 'tests-reach-src-and-the-runner',
      comment:
        'A test imports the domain, vitest, its property-test binding @fast-check/vitest and node:assert, nothing else.',
      severity: 'error',
      from: { path: '^test/' },
      to: {
        pathNot: [
          '^src/',
          '^test/',
          'node_modules/vitest/',
          'node_modules/@fast-check/vitest/',
          'node_modules/@faker-js/faker/',
          '^(node:)?assert/strict$',
        ],
      },
    },
  ],
  required: [BASE.tests],
  options: BASE.options,
};
