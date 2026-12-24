// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's layers (clean architecture), enforced by `pnpm run quality`:
 *
 *   main (composition root) -> presentation | infrastructure -> application -> domain
 *
 * - domain: pure; imports only the design system's published types.
 * - application: the use cases and the ports; imports the domain and the types of `@vikha/domain` the server speaks.
 * - infrastructure: implements the ports (the network); imports application and domain.
 * - presentation: mounts the design system's GanttApp; imports application and domain.
 * - main (src/main.ts, src/consentMain.ts for the consent window, src/workspaceDeleteMain.ts for the workspace's
 *   delete page and src/calendarBackMain.ts for the page a calendar's account comes back to): wires them; nothing
 *   imports it.
 * - vendor/: the chart library built from npm (echarts) into window.echarts; nothing in src/ imports it.
 * - lint/: the repository's own ESLint rules and configuration, Node tooling apart from the page: it imports nothing of
 *   the page, and only its own tests (test/lint/) import it.
 * Plus: no cycles, no orphans, nothing unresolvable, no npm package imported at run time by src/ (React and the
 * design system arrive as globals from the page's <script> tags), every npm import named in package.json, no
 * dependency named twice, shipped code never importing a test. The tests are cruised too: a unit test of a layer
 * reaches only what that layer may (test/unit/<layer>/), so a rule is never proven through code it may not use.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const layer = (name) => `^src/${name}/`;
const SRC = '^src/';
const TESTS = '^test/';
const MAIN = '^src/(main|consentMain|workspaceDeleteMain|calendarBackMain)\\.ts$';
const DS_TYPES = '^\\.\\./design-system/index\\.d\\.ts$';
// A rule on what one layer of src/ may import: its name, why, the layer and what it may or may not reach.
const rule = (name, comment, [from, to]) => ({ name, comment, severity: 'error', from: { path: layer(from) }, to });
// What every package holds (no cycles, nothing unresolvable, no dependency named twice) and how modules resolve.
// SHARED: the types and rules the server and the page share (@vikha/domain), the plan's shapes and the money saved.
const { npm: NPM, shared: SHARED, ...BASE } = require('./lint/depcruise.json');

module.exports = {
  extends: 'dependency-cruiser/configs/recommended-strict',
  forbidden: [
    ...BASE.rules,
    BASE.orphans,
    rule('domain-is-pure', "The domain imports nothing but itself and the design system's types.", [
      'domain',
      { pathNot: [layer('domain'), DS_TYPES] },
    ]),
    rule(
      'application-depends-on-domain-only',
      "The use cases import the domain, the design system's types and the shared domain the server speaks.",
      ['application', { pathNot: [layer('application'), layer('domain'), DS_TYPES, SHARED] }],
    ),
    rule(
      'infrastructure-implements-ports',
      'Infrastructure may use application (its ports) and domain, never presentation or main.',
      ['infrastructure', { path: [layer('presentation'), MAIN] }],
    ),
    rule(
      'presentation-not-infrastructure',
      'Presentation never reaches the network; it gets what it needs from main.',
      ['presentation', { path: [layer('infrastructure'), MAIN] }],
    ),
    {
      name: 'inner-layers-no-npm',
      comment:
        'The domain and the use cases report through the ErrorReporter port only: they import no npm package at all, ' +
        'so no telemetry library.',
      severity: 'error',
      from: { path: '^src/(domain|application)/' },
      to: { dependencyTypes: NPM },
    },
    {
      name: 'inner-layers-no-telemetry-adapter',
      comment: 'The domain and the use cases never reach the telemetry adapters (src/infrastructure/telemetry/).',
      severity: 'error',
      from: { path: '^src/(domain|application)/' },
      to: { path: '^src/infrastructure/telemetry/' },
    },
    {
      name: 'nothing-imports-main',
      comment: "The composition roots, the page's and the consent window's, are entries: nothing imports them.",
      severity: 'error',
      from: { pathNot: MAIN },
      to: { path: MAIN },
    },
    {
      name: 'no-non-package-json',
      comment:
        'Every npm import, tests included, is named in package.json, so it resolves from this package and not by ' +
        'luck. The vendored design system has no package.json: its React types come through tsconfig paths from ' +
        "this package's own @types/react.",
      severity: 'error',
      from: { pathNot: '^\\.\\./design-system/' },
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'src-only-declared-npm',
      comment: 'src/ imports types from React and the fonts only; anything else from npm is a new decision.',
      severity: 'error',
      from: { path: SRC },
      to: { dependencyTypes: NPM, pathNot: 'node_modules/(@types/react|@types/react-dom|react|react-dom)/' },
    },
    {
      name: 'src-no-node-core',
      comment: 'The page runs in the browser: no Node core module in src/.',
      severity: 'error',
      from: { path: SRC },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'not-to-test',
      comment: 'Shipped code never imports a test or a test fixture.',
      severity: 'error',
      from: { path: SRC },
      to: { path: TESTS },
    },
    {
      name: 'domain-test-no-outer-layers',
      comment: 'A domain test reaches only the domain.',
      severity: 'error',
      from: { path: '^test/unit/domain/' },
      to: { path: [layer('application'), layer('infrastructure'), layer('presentation'), MAIN] },
    },
    {
      name: 'application-test-no-adapters',
      comment: 'An application test drives a use case through its ports with fakes, never a real adapter or the page.',
      severity: 'error',
      from: { path: '^test/unit/application/' },
      to: { path: [layer('infrastructure'), layer('presentation'), MAIN] },
    },
    {
      name: 'presentation-test-no-infrastructure',
      comment: 'A presentation test never reaches the network adapter.',
      severity: 'error',
      from: { path: '^test/unit/presentation/' },
      to: { path: [layer('infrastructure'), MAIN] },
    },
    {
      name: 'tests-only-node-test-and-assert',
      comment:
        'Tests use node:test and node:assert, and npm packages only by type; the tests of the lint rules (test/lint/) ' +
        'also run ESLint itself.',
      severity: 'error',
      from: { path: TESTS },
      to: { dependencyTypes: ['core'], pathNot: '^(node:)?(test|assert/strict)$' },
    },
    {
      name: 'lint-apart-from-the-page',
      comment: "The lint rules and configuration are Node tooling: they import nothing of the page's code or tests.",
      severity: 'error',
      from: { path: '^lint/' },
      to: { path: [SRC, TESTS, '^vendor/', '^\\.\\./design-system/'] },
    },
    {
      name: 'only-lint-tests-reach-lint',
      comment: 'The page never imports the lint tooling; only its tests (test/lint/) do, and they reach nothing else.',
      severity: 'error',
      from: { pathNot: '^(lint|test/lint)/' },
      to: { path: '^lint/' },
    },
    {
      name: 'lint-tests-only-lint',
      comment: 'A test of the lint rules reaches the rules and their configuration, never the page.',
      severity: 'error',
      from: { path: '^test/lint/' },
      to: { path: [SRC, '^vendor/', '^test/(?!lint/)'] },
    },
    {
      name: 'vendor-is-the-chart-library-only',
      comment: 'vendor/ builds the chart library from npm (echarts); it imports nothing of the page and nothing else.',
      severity: 'error',
      from: { path: '^vendor/' },
      to: { pathNot: ['node_modules/(echarts|zrender|tslib)/'] },
    },
    {
      name: 'src-never-imports-vendor',
      comment: 'The chart library reaches the page as window.echarts from index.html, never as an import from src/.',
      severity: 'error',
      from: { path: SRC },
      to: { path: '^vendor/' },
    },
    {
      name: 'no-runtime-npm-in-src',
      comment: 'At run time React and the design system are globals; src/ may import types from npm only.',
      severity: 'error',
      from: { path: '^src/' },
      to: { dependencyTypes: NPM, dependencyTypesNot: ['type-only'] },
    },
  ],
  required: [BASE.tests],
  options: BASE.options,
};
