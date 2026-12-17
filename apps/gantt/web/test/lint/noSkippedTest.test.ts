// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-skipped-test`: no test or suite is focused, skipped, a placeholder or run on a condition.
 */
import { ruleTable } from './probe.ts';

/** Tests and suites the rule reports, by what they do. */
const REPORTED: [string, string, string[]][] = [
  ['a focused test', "test.only('a', () => {});\n", ['1:focused']],
  ['a focused suite', "describe.only('a', () => {});\n", ['1:focused']],
  ['a skipped test', "it.skip('a', () => {});\n", ['1:skipped']],
  ['a test left for later', "test.todo('a');\n", ['1:skipped']],
  ['a test skipped on a condition', "test.skipIf(ci)('a', () => {});\n", ['1:skipped']],
  ['a test run on a condition', "it.runIf(ci)('a', () => {});\n", ['1:skipped']],
  ['a skipped suite', "suite.skip('a', () => {});\n", ['1:skipped']],
  ['a test focused by its options', "test('a', { only: true }, () => {});\n", ['1:focused']],
  ['a test skipped by its options', "test('a', { skip: 'not now' }, () => {});\n", ['1:skipped']],
  ['a test left for later by its options', "it('a', { todo: true }, () => {});\n", ['1:skipped']],
  ['a subtest skipped from inside its test', "test('a', (t) => {\n  t.skip();\n});\n", ['2:skipped']],
  ['a placeholder called from inside its test', "test('a', (t) => {\n  t.todo();\n});\n", ['2:skipped']],
  ['a test skipped by a quoted option', "test('a', { 'skip': true }, () => {});\n", ['1:skipped']],
];

/** Calls the rule leaves alone, by what they are. */
const ALLOWED: [string, string][] = [
  ['a test', "test('a', () => {});\n"],
  ['a test with a timeout', "test('a', { timeout: 5 }, () => {});\n"],
  ['a test whose options turn skipping off', "test('a', { skip: false }, () => {});\n"],
  ['a focus on something else', "other.only('a', () => {});\n"],
  ['a skip of something else', 'rows.skip(2);\n'],
  ['a computed member of test', "test[mode]('a', () => {});\n"],
  ['an options object of a call that is no test', "run('a', { only: true });\n"],
  ['options spread from a value', "test('a', { ...options }, () => {});\n"],
  ['an option under a computed key', "test('a', { [key]: true }, () => {});\n"],
  ['a diagnostic on the test context', "test('a', (t) => {\n  t.diagnostic('x');\n});\n"],
  ['a skip on another value inside a test', "test('a', (t) => {\n  rows.skip(2);\n});\n"],
];

ruleTable('no-skipped-test', REPORTED, ALLOWED);
