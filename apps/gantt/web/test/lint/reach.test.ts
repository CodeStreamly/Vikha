// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The test files a mutation run of the page starts for a mutant: every one that can reach its file, and no other.
 *
 * @remarks
 * The marks are written here as Stryker's instrumenter leaves them; that it does leave them so is checked against the
 * real one by `scripts/checks/tests/test_page_reaching_tests.py`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testsReaching } from '../../lint/reach.ts';

const MONEY = 'test/unit/money.test.ts';
const PEOPLE = 'test/integration/people.test.ts';
const PLAN = 'test/unit/plan.test.ts';
const SPARE = 'test/unit/spare.test.ts';
const TESTS = [PEOPLE, MONEY, PLAN, SPARE];

/** The design system's bundle by its address, as `test/designSystem.ts` writes it. */
const DESIGN = 'const BUNDLE = `${import.meta.url.slice(0, 9)}/design-system/bundle.js`;\n';

/** A source file's text with a mutant in it. */
const mutated = (id: string): string =>
  `export const a = stryMutAct_9fa48("${id}") ? "" : (stryCov_9fa48("${id}"), 1);\n`;

/**
 * A page of four source files, three of them mutated: `plan.ts` reads `money.ts`, and a test reaches it by a helper.
 */
function makePage(more: Readonly<Record<string, string>> = {}): Map<string, string> {
  return new Map(
    Object.entries({
      'src/money.ts': mutated('1') + mutated('20'),
      'src/plan.ts': `import { a } from './money.ts';\n${mutated('2')}`,
      'src/people.ts': mutated('3'),
      'src/spare.ts': 'export const a = 1;\n',
      'test/plans.ts': "export { a } from '../src/plan.ts';\n",
      [MONEY]: "import { a } from '../../src/money.ts';\n",
      [PEOPLE]: "import { a } from '../../src/people.ts';\n",
      [PLAN]: "import {\n  a,\n} from '../plans.ts';\n",
      [SPARE]: "import { a } from '../../src/spare.ts';\n",
      ...more,
    }),
  );
}

for (const [id, found] of [
  ['1', [MONEY, PLAN]],
  ['20', [MONEY, PLAN]],
  ['2', [PLAN]],
  ['3', [PEOPLE]],
] as const) {
  void test(`mutant ${id} starts the tests that come to its file by any number of imports`, () => {
    assert.deepEqual(testsReaching(makePage(), TESTS, id), found);
  });
}

void test('the first run, which has no mutant, starts the tests that come to any mutated file', () => {
  assert.deepEqual(testsReaching(makePage(), TESTS), [PEOPLE, MONEY, PLAN]);
});

for (const text of [
  "import type { A } from '../../src/people.ts';\nexport type { B } from '../../src/people.ts';\n",
  "import type {\n  A,\n  B as C,\n} from '../../src/people.ts';\n",
  "import type $A1 from '../../src/people.ts';\n",
  "import type * as People from '../../src/people.ts';\n",
  "export type * from '../../src/people.ts';\n",
  "import type { Rule } from 'eslint';\n",
  'import type { Rule } from "eslint";\n',
  "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\n",
  "import { createElement } from 'react';\nawait import('react-dom/client');\n",
  "import { LineChart } from 'echarts/charts';\nexport { makePlan } from '@vikha/domain/testing';\n",
]) {
  void test(`a type, gone before a test runs, and a package known to read no file reach nothing: ${text.trim()}`, () => {
    assert.deepEqual(testsReaching(makePage({ [SPARE]: text }), TESTS, '3'), [PEOPLE]);
  });
}

for (const [how, text] of [
  ['beside a type', "import { type A, a } from '../../src/people.ts';\n"],
  ['after a type of another file', "import type { A } from '../a.ts';\nimport '../../src/people.ts';\n"],
  ['under the name type', "import type from '../../src/people.ts';\n"],
  [
    'after the words import type',
    "/** An import type row, { a } shown. */\nimport { a } from '../../src/people.ts';\n",
  ],
  ['after the words export type', "// What an export type { says.\nimport { a } from '../../src/people.ts';\n"],
  ['anew by a query', "import { a } from '../../src/people.ts?fresh';\n"],
  ['by a part of its address', 'const at = new URL("../../src/people.ts#name", import.meta.url);\n'],
  ['as it runs', "const { a } = await import('../../src/people.ts');\n"],
  ['by its address', 'const at = new URL(`../../src/people.ts`, import.meta.url);\n'],
] as const) {
  void test(`a file read ${how} is reached`, () => {
    assert.deepEqual(testsReaching(makePage({ [SPARE]: text }), TESTS, '3'), [PEOPLE, SPARE]);
  });
}

for (const text of [
  "import { globSync } from 'node:fs';\n",
  "import { readFile } from 'node:fs/promises';\n",
  'import { readdirSync } from "fs";\n',
  "import 'node:child_process';\n",
  "const { createRequire } = await import('node:module');\n",
  "const { readFileSync } = process.getBuiltinModule('fs');\n",
  "export { build } from 'esbuild';\n",
  "import ts from 'typescript';\n",
  "import { a } from 'react-files';\n",
  "import { a } from 'my-react';\n",
  "import { a } from '#page';\n",
  "import { walk } from '../lint/walk.ts';\n",
  'await import(name);\n',
  'await import( `${folder}/people.ts`);\n',
  "const BUNDLE = '../' + 'src/people.ts';\nawait import(BUNDLE);\n",
  `${DESIGN}await import(BUNDLE);\nawait import(name);\n`,
]) {
  void test(`what a test reads in a way not known here may be any file, so it is always started: ${text.trim()}`, () => {
    const page = makePage({ 'test/spares.ts': text, [SPARE]: "import '../spares.ts';\n" });
    assert.deepEqual(testsReaching(page, TESTS, '3'), [PEOPLE, SPARE]);
  });
}

void test("the design's bundle reads no file of the page, so a test that loads it is not started for that", () => {
  const page = makePage({ [SPARE]: `${DESIGN}await import(BUNDLE);\n` });
  assert.deepEqual(testsReaching(page, TESTS, '3'), [PEOPLE]);
});

void test('a mutant no test reaches gets the tests of the first run, which pass and so let it live', () => {
  assert.deepEqual(testsReaching(makePage({ 'src/lost.ts': mutated('4') }), TESTS, '4'), [PEOPLE, MONEY, PLAN]);
});

void test('when no test reaches any mutated file nothing is named, for a mutant and for the first run', () => {
  const page = new Map([...makePage()].filter(([path]) => [SPARE, 'src/spare.ts', 'src/money.ts'].includes(path)));
  assert.deepEqual([testsReaching(page, [SPARE], '1'), testsReaching(page, [SPARE])], [[], []]);
});

void test('with no mark in the source nothing is named, and a mark in a test is none', () => {
  const plain = { 'src/money.ts': '', 'src/plan.ts': '', 'src/people.ts': '', [SPARE]: mutated('1') };
  const page = makePage({ ...plain, [PEOPLE]: "import 'node:fs';\n" });
  assert.deepEqual([testsReaching(page, TESTS, '1'), testsReaching(page, TESTS)], [[], []]);
});
