/**
 * The rule `vikha/no-assertionless-test`: every `node:test` test reaches an assertion of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** Tests the rule reports, by what they do. */
const REPORTED: [string, string, string[]][] = [
  ['an empty test', "test('a', () => {});\n", ['1:none']],
  ['a test that only calls the code', "it('a', () => {\n  run();\n});\n", ['1:none']],
  ['a test written as a function expression', "test('a', function () {});\n", ['1:none']],
  ['a focused test that asserts nothing', "test.only('a', () => {});\n", ['1:none']],
  ['a test calling a helper that does not assert', "test('a', () => {\n  assertion.check();\n});\n", ['1:none']],
  ['a test calling through a computed member', "test('a', () => {\n  checks[0]();\n});\n", ['1:none']],
  ['a test calling a method of a result', "test('a', () => {\n  load().check();\n});\n", ['1:none']],
  ['a subtest that asserts nothing', "test('a', async (t) => {\n  await t.test('b', () => {});\n});\n", ['2:none']],
  [
    'a test whose only assertion sits in its subtest',
    "test('a', async (t) => {\n  await t.test('b', () => {});\n  assert.ok(1);\n});\n",
    ['2:none'],
  ],
];

/** Tests and calls the rule leaves alone, by what they are. */
const ALLOWED: [string, string][] = [
  ['a test calling assert', "test('a', () => {\n  assert(1);\n});\n"],
  ['a test calling assert.equal', "test('a', () => {\n  assert.equal(1, 1);\n});\n"],
  ['a test calling t.assert.ok', "test('a', (t) => {\n  t.assert.ok(1);\n});\n"],
  ['a test calling an expect helper', "it('a', () => {\n  expectSaved();\n});\n"],
  ['a test calling an assert helper on an object', "test('a', () => {\n  checks.assertSaved();\n});\n"],
  ['a test asserting inside a callback', "test('a', () => {\n  [1].forEach((n) => assert.ok(n));\n});\n"],
  ['a group of subtests', "test('a', async (t) => {\n  await t.test('b', () => assert.ok(1));\n});\n"],
  ['a skipped test', "test.skip('a', () => {});\n"],
  ['a test left for later', "it.todo('a', () => {});\n"],
  ['a test with no function', "test('a');\n"],
  ['a call that is no test', "run('a', () => {});\n"],
  ['an unknown member of test', "test.describe('a', () => {});\n"],
  ['a focus on something else', "other.only('a', () => {});\n"],
  ['a computed member of test', "test[mode]('a', () => {});\n"],
  ['a member of a member', "suite.test.only('a', () => {});\n"],
  ['a called callee', "make()('a', () => {});\n"],
];

for (const [what, code, expected] of REPORTED) {
  void test(`reports ${what}`, () => {
    assert.deepEqual(findings('no-assertionless-test', code), expected);
  });
}

for (const [what, code] of ALLOWED) {
  void test(`leaves ${what} alone`, () => {
    assert.deepEqual(findings('no-assertionless-test', code), []);
  });
}
