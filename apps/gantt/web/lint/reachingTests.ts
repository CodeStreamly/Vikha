// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The test files the page's mutation run starts for the mutant Stryker has active, printed for its command.
 *
 * @remarks
 * Run from the page's folder, or from Stryker's copy of it, with the glob of the tests to choose from. It ends with an
 * error when it can name none, and the command then starts them all (`stryker.config.json`). The choice is
 * `reach.ts`'s. Its own run is checked by `scripts/checks/tests/test_page_reaching_tests.py`, so Stryker leaves it out
 * (`stryker.lint.config.json`).
 */
import { globSync, readFileSync } from 'node:fs';
import { testsReaching } from './reach.ts';

const files = new Map(globSync('{src,test,vendor}/**/*.{ts,mjs}').map((path) => [path, readFileSync(path, 'utf8')]));
const tests = globSync(process.argv.slice(2)).sort();
const found = testsReaching(files, tests, process.env['__STRYKER_ACTIVE_MUTANT__']);
process.stdout.write(found.join(' '));
process.exitCode = found.length > 0 ? 0 : 1;
