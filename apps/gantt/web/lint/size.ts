// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The size limits the page and the plugin share, as ESLint errors.
 *
 * @remarks
 * A file of code holds at most 250 lines, a presentation component 150, a test file 300 and a fixture 200; a function
 * 40 lines (blank and comment lines skipped), complexity 8, blocks nested 3 deep, 3 parameters and 3 nested callbacks.
 * In a test file a test holds at most 30 lines and a group of tests is not held (`vikha/max-test-lines`). Vendored
 * code and declaration files are left out. `scripts/checks/size.py` holds the same file limits for every language.
 */
import type { Linter } from 'eslint';
import { vikha } from './plugin.ts';

/** What no size limit applies to: vendored code and declaration files. */
const LEFT_OUT = ['vendor/**', '**/*.d.ts', '**/*.d.mts'];

/** The longest file of each kind, in lines, blank and comment lines included. */
const FILE_LINES = { code: 250, presentation: 150, test: 300, fixture: 200 } as const;

/** A `max-lines` setting that counts every line. */
function maxLines(max: number): Linter.RuleEntry {
  return ['error', { max, skipBlankLines: false, skipComments: false }];
}

/** The limits on every function, and the length of a file of code. */
const CODE_RULES: Linter.RulesRecord = {
  'max-lines': maxLines(FILE_LINES.code),
  'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
  complexity: ['error', 8],
  'max-depth': ['error', 3],
  'max-params': ['error', 3],
  'max-nested-callbacks': ['error', 3],
};

/** One block of size rules over some files. */
function sizeBlock(files: string[], rules: Linter.RulesRecord): Linter.Config {
  return { files, ignores: LEFT_OUT, plugins: { vikha }, rules };
}

/** Code: the file and function limits. */
export function codeSize(files: string[]): Linter.Config[] {
  return [sizeBlock(files, CODE_RULES)];
}

/** A presentation component or a fixture: a shorter file than code, the other limits as they are. */
export function shorterFiles(files: string[], kind: 'presentation' | 'fixture'): Linter.Config[] {
  return [sizeBlock(files, { 'max-lines': maxLines(FILE_LINES[kind]) })];
}

/** Tests: a longer file, a test of at most 30 lines and a group held by nothing, instead of the function length. */
export function testSize(files: string[]): Linter.Config[] {
  return [
    sizeBlock(files, {
      'max-lines': maxLines(FILE_LINES.test),
      'max-lines-per-function': 'off',
      'vikha/max-test-lines': 'error',
    }),
  ];
}
