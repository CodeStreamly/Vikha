// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/max-test-lines`: a test holds at most 30 counted lines, any other function of a test file 40, a
 * group of tests any number.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleTable, texts } from './probe.ts';

/** A function of `lines` lines in all: its opening line, `lines - 2` statements, and its closing line. */
function body(lines: number): string {
  return `() => {\n${'  run();\n'.repeat(lines - 2)}}`;
}

/** Snippets the rule reports, by what they hold. */
const REPORTED: [string, string, string[]][] = [
  ['a test of 31 lines', `test('a', ${body(31)});\n`, ['1:long']],
  ['a focused test of 31 lines', `it.only('a', ${body(31)});\n`, ['1:long']],
  ['a helper of 41 lines', `const helper = ${body(41)};\n`, ['1:long']],
  ['a callback of another call of 41 lines', `run(${body(41)});\n`, ['1:long']],
  ['a function passed to a test that is not its body', `test('a', ${body(41)}, () => {});\n`, ['1:long']],
];

/** Snippets the rule leaves alone, by what they hold. */
const ALLOWED: [string, string][] = [
  ['a test of 30 lines', `test('a', ${body(30)});\n`],
  ['a helper of 40 lines', `const helper = ${body(40)};\n`],
  ['a describe group of 60 lines', `describe('a', ${body(60)});\n`],
  ['a focused suite of 60 lines', `suite.only('a', ${body(60)});\n`],
  [
    'a test running subtests, 60 lines',
    `test('a', async (t) => {\n  await t.test('b', () => {});\n${'  run();\n'.repeat(58)}});\n`,
  ],
  [
    'a test whose extra lines are blank or comments',
    `test('a', () => {\n${'  run();\n'.repeat(27)}\n\n  // one\n  /* two\n   three */\n  run(); /* tail */\n});\n`,
  ],
  [
    'a comment closed after code on its last line',
    `test('a', () => {\n${'  run();\n'.repeat(27)}  /* a\n  */ run();\n});\n`,
  ],
];

ruleTable('max-test-lines', REPORTED, ALLOWED);

void test('the message names the lines and the limit', () => {
  assert.deepEqual(texts('max-test-lines', `test('a', ${body(32)});\n`), [
    'This function holds 32 lines, more than its 30: split it, or move setup into a fixture.',
  ]);
});
