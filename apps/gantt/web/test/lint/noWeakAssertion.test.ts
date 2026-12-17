// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-weak-assertion`: a test does not rest on a truthiness check or a snapshot alone.
 */
import { ruleTable } from './probe.ts';

/** Tests the rule reports, by their only assertions. */
const REPORTED: [string, string, string[]][] = [
  ['a test asserting only truthiness', "test('a', () => {\n  assert(x);\n});\n", ['1:weak']],
  ['a test asserting only with ok', "test('a', () => {\n  assert.ok(xs.length > 0);\n});\n", ['1:weak']],
  ['a test asserting only with t.assert.ok', "test('a', (t) => {\n  t.assert.ok(x);\n});\n", ['1:weak']],
  ['a test asserting only a snapshot', "test('a', (t) => {\n  t.assert.snapshot(x);\n});\n", ['1:weak']],
  ['a test asserting only that a value is defined', "it('a', () => {\n  expect(x).toBeDefined();\n});\n", ['1:weak']],
  ['a test asserting only truthiness with expect', "it('a', () => {\n  expect(x).toBeTruthy();\n});\n", ['1:weak']],
  ['a test asserting only a stored snapshot', "it('a', () => {\n  expect(x).toMatchSnapshot();\n});\n", ['1:weak']],
  ['a test with an expect and no matcher', "it('a', () => {\n  expect(x);\n});\n", ['1:weak']],
  ['a test with two weak assertions', "test('a', () => {\n  assert.ok(x);\n  assert(y);\n});\n", ['1:weak']],
  [
    'a subtest asserting only truthiness',
    "test('a', async (t) => {\n  await t.test('b', () => assert.ok(x));\n});\n",
    ['2:weak'],
  ],
];

/** Tests the rule leaves alone, by their assertions. */
const ALLOWED: [string, string][] = [
  ['a test comparing a value', "test('a', () => {\n  assert.equal(x, 1);\n});\n"],
  [
    'a guard before the comparison that matters',
    "test('a', () => {\n  assert.ok(x);\n  assert.deepEqual(x.ids, [1]);\n});\n",
  ],
  ['a test matching a pattern', "test('a', () => {\n  assert.match(x, /a/);\n});\n"],
  ['a test asserting a throw', "test('a', () => {\n  assert.throws(run, /no/);\n});\n"],
  ['a test calling an assert helper', "test('a', () => {\n  assertSaved(x);\n});\n"],
  ['a test with an exact expect', "it('a', () => {\n  expect(x).toBe(1);\n});\n"],
  ['a group of subtests', "test('a', async (t) => {\n  await t.test('b', () => assert.equal(x, 1));\n});\n"],
  ['a test asserting nothing, which another rule holds', "test('a', () => {});\n"],
  ['a test calling a computed assertion', "test('a', () => {\n  assert[how](x, 1);\n});\n"],
];

ruleTable('no-weak-assertion', REPORTED, ALLOWED);
