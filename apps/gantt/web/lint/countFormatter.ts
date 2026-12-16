// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The ESLint formatter of every lint stage: ESLint's own `stylish` report, then one line that counts what was linted.
 *
 * @remarks
 * `scripts/quality.sh` shows after each stage the last line of its log that counts something
 * (`scripts/checks/stage_report.py`). `stylish` prints nothing when every file is clean, so a stage that linted no
 * file would look the same as one that linted them all; the count tells them apart.
 */
import { ESLint } from 'eslint';

/** The `stylish` report of the results, ending with `N files linted, M problems`. */
export default async function countFormatter(results: ESLint.LintResult[]): Promise<string> {
  const stylish = await new ESLint().loadFormatter('stylish');
  const problems = results.reduce((sum, result) => sum + result.errorCount + result.warningCount, 0);
  return `${await stylish.format(results)}${String(results.length)} files linted, ${String(problems)} problems\n`;
}
