// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-comment-in-test`: the function a test runs holds no comment of any kind.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** Snippets and what the rule reports in each, by what they hold. */
const CASES: [string, string, string[]][] = [
  ['reports a line comment in a test', "test('a', () => {\n  // why\n  f();\n});\n", ['2:comment']],
  ['reports a TSDoc block in a test', "it('a', () => {\n  /** Why. */\n  f();\n});\n", ['2:comment']],
  ['reports a comment in a test left for later', "it.todo('a', () => {\n  // why\n});\n", ['2:comment']],
  ['reports a comment in a skipped test', "test.skip('a', () => {\n  // why\n});\n", ['2:comment']],
  [
    'reports a comment in a subtest once',
    "test('a', async (t) => {\n  await t.test('b', () => {\n    // why\n  });\n});\n",
    ['3:comment'],
  ],
  ['passes a comment between tests', "test('a', () => {});\n/** Why. */\ntest('b', () => {});\n", []],
  ['passes a test with no function', "test('a');\n", []],
  ['passes a comment in a function that is no test', 'run(() => {\n  // why\n});\n', []],
];

for (const [spec, code, expected] of CASES) {
  void test(spec, () => {
    assert.deepEqual(findings('no-comment-in-test', code), expected);
  });
}
