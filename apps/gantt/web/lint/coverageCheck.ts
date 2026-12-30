// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's coverage check as its test script runs it, from the page's folder: it prints every file under its floor
 * and exits non-zero.
 *
 * @remarks
 * It reads the LCOV report the test run wrote, which lists every file of `src/` and `lint/` (a file no test loads at
 * zero, by `--test-coverage-include-all`); the rules and the reading are `coverage.ts`'s, the floors `coverage.json`'s,
 * the names of the files about sign-in and rights `mutation.json`'s. Its own run, the exit code included, is checked by
 * `scripts/checks/tests/test_page_coverage.py`, so Stryker leaves it out (`stryker.lint.config.json`).
 */
import { readFileSync } from 'node:fs';
import { checkPage } from './coverage.ts';
import floors from './coverage.json' with { type: 'json' };
import strict from './mutation.json' with { type: 'json' };

const held = { ...floors, patterns: strict.patterns };
const { text, isMet } = checkPage(process.cwd(), held, (path) => readFileSync(path, 'utf8'));
process.stdout.write(text);
process.exitCode = isMet ? 0 : 1;
