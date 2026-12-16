// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The lint stages' formatter: the stylish report, then the count of files linted and problems found.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ESLint } from 'eslint';
import countFormatter from '../../lint/countFormatter.ts';

/** A result for one file with the given counts and no messages. */
function makeLintResult(errorCount: number, warningCount: number): ESLint.LintResult {
  return {
    filePath: '/repo/a.ts',
    messages: [],
    suppressedMessages: [],
    errorCount,
    fatalErrorCount: 0,
    warningCount,
    fixableErrorCount: 0,
    fixableWarningCount: 0,
    usedDeprecatedRules: [],
  };
}

void test('clean files end with how many were linted', async () => {
  assert.equal(await countFormatter([makeLintResult(0, 0), makeLintResult(0, 0)]), '2 files linted, 0 problems\n');
});

void test('errors and warnings are counted across the files', async () => {
  assert.ok(
    (await countFormatter([makeLintResult(1, 2), makeLintResult(3, 0)])).endsWith('2 files linted, 6 problems\n'),
  );
});
