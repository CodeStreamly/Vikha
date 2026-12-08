/**
 * The page's layers (clean architecture), enforced by `pnpm run quality`:
 *
 *   main (composition root) -> presentation | infrastructure -> application -> domain
 *
 * - domain: pure; imports only the design system's published types.
 * - application: the use cases and the ports; imports the domain.
 * - infrastructure: implements the ports (the network); imports application and domain.
 * - presentation: mounts the design system's GanttApp; imports application and domain.
 * - main: wires them; nothing imports it.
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
const NPM = ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'];

module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'no-orphans',
      severity: 'error',
      from: { orphan: true, pathNot: ['\\.d\\.m?ts$', '\\.test\\.ts$'] },
      to: {},
    },
    { name: 'not-to-unresolvable', severity: 'error', from: {}, to: { couldNotResolve: true } },
    {
      name: 'domain-is-pure',
      comment: "The domain imports nothing but itself and the design system's types.",
      severity: 'error',
      from: { path: layer('domain') },
      to: { pathNot: [layer('domain'), '^\\.\\./design-system/index\\.d\\.ts$'] },
    },
    {
      name: 'application-depends-on-domain-only',
      severity: 'error',
      from: { path: layer('application') },
      to: { pathNot: [layer('application'), layer('domain'), '^\\.\\./design-system/index\\.d\\.ts$'] },
    },
    {
      name: 'infrastructure-implements-ports',
      comment: 'Infrastructure may use application (its ports) and domain, never presentation or main.',
      severity: 'error',
      from: { path: layer('infrastructure') },
      to: { path: [layer('presentation'), '^src/main\\.ts$'] },
    },
    {
      name: 'presentation-not-infrastructure',
      comment: 'Presentation never reaches the network; it gets what it needs from main.',
      severity: 'error',
      from: { path: layer('presentation') },
      to: { path: [layer('infrastructure'), '^src/main\\.ts$'] },
    },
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
      severity: 'error',
      from: { pathNot: '^src/main\\.ts$' },
      to: { path: '^src/main\\.ts$' },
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
      name: 'no-duplicate-dep-types',
      comment: 'A dependency is named once in package.json.',
      severity: 'error',
      from: {},
      to: { moreThanOneDependencyType: true },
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
      to: { path: [layer('application'), layer('infrastructure'), layer('presentation'), '^src/main\\.ts$'] },
    },
    {
      name: 'application-test-no-adapters',
      comment: 'An application test drives a use case through its ports with fakes, never a real adapter or the page.',
      severity: 'error',
      from: { path: '^test/unit/application/' },
      to: { path: [layer('infrastructure'), layer('presentation'), '^src/main\\.ts$'] },
    },
    {
      name: 'presentation-test-no-infrastructure',
      comment: 'A presentation test never reaches the network adapter.',
      severity: 'error',
      from: { path: '^test/unit/presentation/' },
      to: { path: [layer('infrastructure'), '^src/main\\.ts$'] },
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
      to: {
        dependencyTypes: ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'],
        dependencyTypesNot: ['type-only'],
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
