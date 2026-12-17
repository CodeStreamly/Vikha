// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-duplicate-title`: two tests of one file, or two subtests of one test, never share a title.
 */
import { ruleTable } from './probe.ts';

/** Tests the rule reports, by how their titles repeat. */
const REPORTED: [string, string, string[]][] = [
  ['two tests with one title', "test('a', () => {});\ntest('a', () => {});\n", ['2:duplicate']],
  ['a test and an it with one title', "test('a', () => {});\nit('a', () => {});\n", ['2:duplicate']],
  ['a title in a template with no value', "test('a', () => {});\ntest(`a`, () => {});\n", ['2:duplicate']],
  [
    'two subtests of one test with one title',
    "test('a', async (t) => {\n  await t.test('b', () => {});\n  await t.test('b', () => {});\n});\n",
    ['3:duplicate'],
  ],
  [
    'a title used three times',
    "test('a', () => {});\ntest('a', () => {});\ntest('a', () => {});\n",
    ['2:duplicate', '3:duplicate'],
  ],
];

/** Tests the rule leaves alone, by their titles. */
const ALLOWED: [string, string][] = [
  ['tests with their own titles', "test('a', () => {});\ntest('b', () => {});\n"],
  ['a subtest named like its test', "test('a', async (t) => {\n  await t.test('a', () => {});\n});\n"],
  [
    'subtests of two tests sharing a title',
    "test('a', async (t) => {\n  await t.test('c', () => {});\n});\ntest('b', async (t) => {\n  await t.test('c', () => {});\n});\n",
  ],
  ['titles made in a loop', 'for (const x of xs) {\n  test(`reports ${x}`, () => {});\n}\n'],
  ['a title held in a value', 'test(title, () => {});\ntest(title, () => {});\n'],
  ['calls that are no tests', "run('a');\nrun('a');\n"],
  ['titles written as numbers', 'test(1, () => {});\ntest(1, () => {});\n'],
];

ruleTable('no-duplicate-title', REPORTED, ALLOWED);
