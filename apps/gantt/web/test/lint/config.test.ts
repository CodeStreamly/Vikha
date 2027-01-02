// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The comment rules as the page and the plugin apply them: which block each file gets, and what each block refuses.
 *
 * @remarks
 * The snippets are linted by the shared blocks with typescript-eslint's parser and no type information, which the
 * comment rules do not need; the page's own configuration is read as ESLint resolves it for a file of each kind.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { configDocs, sourceDocs, testDocs } from '../../lint/docs.ts';

/** The page's folder: its `eslint.config.mjs`, and the `tsdoc.json` the tsdoc rule reads. */
const PAGE = import.meta.dirname.replace(/\/test\/lint$/, '');

/** The rules that report something in a snippet, each once, sorted. */
function reported(blocks: Linter.Config[], code: string, file: string): string[] {
  const config: Linter.Config[] = [
    {
      languageOptions: { parser: tseslint.parser, parserOptions: { tsconfigRootDir: PAGE } },
      linterOptions: { reportUnusedDisableDirectives: 'off' },
    },
    ...blocks,
  ];
  const ids = new Linter({ cwd: PAGE }).verify(code, config, `${PAGE}/${file}`).map(({ ruleId }) => ruleId);
  return [...new Set(ids.map(String))].sort();
}

/** The rules a source snippet breaks. */
function inSource(code: string): string[] {
  return reported(sourceDocs(['**/*.ts']), code, 'src/probe.ts');
}

/** Whether a rule's setting, as ESLint resolved it, turns the rule on. */
function on(setting: unknown): boolean {
  const level: unknown = [setting].flat()[0];
  return level !== 0 && level !== 'off';
}

/** The rules a package's configuration (the page's unless another folder is named) turns on for a file, by name. */
async function rulesFor(file: string, folder = PAGE): Promise<string[]> {
  const config: unknown = await new ESLint({ cwd: folder }).calculateConfigForFile(file);
  const rules: unknown = typeof config === 'object' && config !== null && 'rules' in config ? config.rules : null;
  if (typeof rules !== 'object' || rules === null) return [];
  const entries: [string, unknown][] = Object.entries(rules);
  return entries.filter(([, setting]) => on(setting)).map(([name]) => name);
}

/** Which of the wanted rules each configuration leaves off: one list per file, read from its package's folder. */
async function missing(wanted: readonly string[], files: readonly (readonly [string, string])[]): Promise<string[][]> {
  const perFile = await Promise.all(files.map(([file, folder]) => rulesFor(file, folder)));
  return perFile.map((rules) => wanted.filter((rule) => !rules.includes(rule)));
}

/** Source snippets that break the comment rules, and the rules that report them. */
const REFUSED: [string, string, string[]][] = [
  ['an exported function with no block', 'export function f(): void {}\n', ['jsdoc/require-jsdoc']],
  ['an exported arrow function with no block', 'export const f = (): number => 1;\n', ['jsdoc/require-jsdoc']],
  ['an exported value with no block', 'export const limit = 3;\n', ['jsdoc/require-jsdoc']],
  ['an exported interface with no block', 'export interface Row {\n  a: number;\n}\n', ['jsdoc/require-jsdoc']],
  ['an exported type with no block', 'export type Key = string;\n', ['jsdoc/require-jsdoc']],
  ['an exported class with no block', 'export class Store {}\n', ['jsdoc/require-jsdoc']],
  ['a summary of two sentences', '/** Opens it. Then it waits. */\nconst a = 1;\n', ['jsdoc/match-description']],
  [
    'a blank line inside the summary',
    '/**\n * Opens it\n *\n * and waits.\n */\nconst a = 1;\n',
    ['jsdoc/match-description'],
  ],
  ['an empty block', '/** */\nconst a = 1;\n', ['jsdoc/no-blank-blocks', 'jsdoc/require-description']],
  ['a block with tags and no summary', '/** @remarks Why. */\nconst a = 1;\n', ['jsdoc/require-description']],
  [
    '@param',
    '/**\n * Adds.\n *\n * @param a - a number\n */\nfunction f(a: number): number {\n  return a;\n}\nf(1);\n',
    ['jsdoc/check-tag-names', 'tsdoc/syntax'],
  ],
  [
    '@returns',
    '/**\n * Adds.\n *\n * @returns a number\n */\nfunction f(): number {\n  return 1;\n}\nf();\n',
    ['jsdoc/check-tag-names', 'tsdoc/syntax'],
  ],
  [
    '@example, which tsdoc.json does not support',
    '/**\n * Adds.\n *\n * @example f()\n */\nconst a = 1;\n',
    ['tsdoc/syntax'],
  ],
  [
    'a marker tag of unfinished work',
    '/**\n * Adds.\n *\n * @todo later\n */\nconst a = 1;\n',
    ['no-warning-comments', 'tsdoc/syntax'],
  ],
  ['a marker word in prose', '/** Adds, fixme. */\nconst a = 1;\n', ['no-warning-comments']],
  ['a tag right under the summary', '/**\n * Adds.\n * @remarks Why.\n */\nconst a = 1;\n', ['jsdoc/tag-lines']],
  ['a line comment', 'const a = 1; // why\n', ['vikha/only-tsdoc-comments']],
  ['a tracker key', '/** Fixed in VK-12. */\nconst a = 1;\n', ['vikha/no-ticket-key']],
  [
    'a disable directive',
    '// eslint-disable-next-line no-console\nconst a = 1;\n',
    ['@eslint-community/eslint-comments/no-use'],
  ],
];

/** Source snippets the comment rules accept, by what they show. */
const ACCEPTED: [string, string][] = [
  [
    'an exported function with its block',
    '/** Adds one. */\nexport function f(a: number): number {\n  return a + 1;\n}\n',
  ],
  ['an unexported function with no block', 'function f(): void {}\nf();\n'],
  ['a summary with e.g. and a code span', '/** Adds one, e.g. `1. Then` stays one sentence. */\nconst a = 1;\n'],
  ['a summary with a link', '/** Adds one, like {@link f}. */\nfunction f(): void {}\nf();\n'],
  [
    'the custom and the allowed tags under @remarks',
    '/**\n * Adds.\n *\n * @remarks\n * More.\n *\n * @throws An error when it cannot.\n * @see f\n * @knownIssue slow\n * @invariant positive\n * @security none\n * @perf cached\n */\nconst a = 1;\n',
  ],
];

for (const [what, code, rules] of REFUSED) {
  void test(`source refuses ${what}`, () => {
    assert.deepEqual(inSource(code), rules);
  });
}

for (const [what, code] of ACCEPTED) {
  void test(`source accepts ${what}`, () => {
    assert.deepEqual(inSource(code), []);
  });
}

void test('a test may carry the mark of its known bug alone, and source code may not', () => {
  const mark = '/** @knownIssue defect - the day is lost (VH-24) */\n';
  const code = `/** Days. */\nimport { test } from 'node:test';\n${mark}test('a', () => {\n  assert.equal(1, 2);\n});\n`;
  const inTest = reported(testDocs(['**/*.ts']), code, 'test/probe.test.ts');
  assert.deepEqual([inTest, inSource(`${mark}const a = 1;\n`)], [[], ['jsdoc/require-description']]);
});

void test('a test file gets the source rules and the test rules', () => {
  const code = "import { test } from 'node:test';\nexport const n = 1;\ntest('a', () => {\n  // why\n});\n";
  assert.deepEqual(reported(testDocs(['**/*.ts']), code, 'test/probe.test.ts'), [
    'jsdoc/require-jsdoc',
    'vikha/no-assertionless-test',
    'vikha/no-comment-in-test',
    'vikha/only-tsdoc-comments',
    'vikha/test-file-header',
  ]);
});

void test('a JavaScript config file gets the comment rules', () => {
  assert.deepEqual(reported(configDocs(['**/*.mjs']), '// why\nexport default [];\n', 'probe.mjs'), [
    'vikha/only-tsdoc-comments',
  ]);
});

void test('the page applies the source rules to src and lint, the test rules to test, the comment rules to its config', async () => {
  const files = ['src/probe.ts', 'lint/probe.ts', 'test/probe.test.ts', 'eslint.config.mjs'];
  const perFile = await Promise.all(files.map((file) => rulesFor(file)));
  assert.deepEqual(
    perFile.map((rules) => [
      rules.includes('jsdoc/require-jsdoc'),
      rules.includes('vikha/only-tsdoc-comments'),
      rules.includes('vikha/test-file-header'),
      rules.includes('@typescript-eslint/no-unsafe-call'),
    ]),
    [
      [true, true, false, true],
      [true, true, false, true],
      [true, true, true, true],
      [false, true, false, false],
    ],
  );
});

/** The rules every source and test file of the page must have on, whatever the presets do. */
const HELD = [
  '@typescript-eslint/no-floating-promises',
  '@typescript-eslint/no-misused-promises',
  '@typescript-eslint/only-throw-error',
  '@typescript-eslint/prefer-promise-reject-errors',
  '@typescript-eslint/use-unknown-in-catch-callback-variable',
  'vikha/no-swallowed-error',
  'complexity',
  'max-depth',
  'max-params',
  'max-nested-callbacks',
  'max-lines',
];

void test('no error is swallowed and the size limits hold in source, lint code and tests alike', async () => {
  const files = ['src/probe.ts', 'lint/probe.ts', 'test/probe.test.ts'].map((file) => [file, PAGE] as const);
  assert.deepEqual(await missing(HELD, files), [[], [], []]);
});

void test('a function is held to 40 lines in source, and in tests a test to 30 by vikha/max-test-lines', async () => {
  const perFile = await Promise.all(['src/probe.ts', 'test/probe.test.ts'].map((file) => rulesFor(file)));
  assert.deepEqual(
    perFile.map((rules) => [rules.includes('max-lines-per-function'), rules.includes('vikha/max-test-lines')]),
    [
      [true, false],
      [false, true],
    ],
  );
});

void test('a package beside the page gets the same source, test and size rules from its own folder', async () => {
  const domain = PAGE.replace(/apps\/gantt\/web$/u, 'packages/domain');
  const perFile = await Promise.all(['src/probe.ts', 'test/probe.test.ts'].map((file) => rulesFor(file, domain)));
  assert.deepEqual(
    perFile.map((rules) => [rules.includes('jsdoc/require-jsdoc'), rules.includes('vikha/test-file-header')]),
    [
      [true, false],
      [true, true],
    ],
  );
});

/** The rules that keep a test from passing without being able to fail, an un-awaited assertion included. */
const CAN_FAIL = [
  'vikha/no-skipped-test',
  'vikha/no-conditional-assertion',
  'vikha/no-duplicate-title',
  'vikha/no-weak-assertion',
  'vikha/no-fixed-delay',
  '@typescript-eslint/no-floating-promises',
];

void test('every test of the page, the server and the shared domain is held to the rules that let it fail', async () => {
  const folders = [PAGE, PAGE.replace(/web$/u, 'server'), PAGE.replace(/apps\/gantt\/web$/u, 'packages/domain')];
  const files = folders.map((folder) => ['test/probe.test.ts', folder] as const);
  assert.deepEqual(await missing(CAN_FAIL, files), [[], [], []]);
});

void test("the page's source asks nothing through the browser's own dialogs: a question is the design system's", async () => {
  const rules = await rulesFor('src/presentation/probe.ts');
  assert.deepEqual([rules.includes('no-alert')], [true]);
});
