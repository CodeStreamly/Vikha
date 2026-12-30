// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The coverage floors are the owner's decision, held in one file and read by every package.
 *
 * @remarks
 * Every file at least 90 % of its lines, statements, functions and branches, every file of a domain at 100 %
 * (`.claude/rules/tests/coverage.md`), and so is every file about sign-in and rights, by its name or by the tag it
 * carries (`.claude/rules/security/sign-in-and-rights-are-proved.md`). Lowering a floor means changing
 * `apps/gantt/web/lint/coverage.json` and this test, in plain sight; a package that stops reading the file, or checks
 * only its total, fails here.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'vitest';
import { z } from 'zod';
import server from '../../vitest.config.ts';
import { REPOSITORY } from '../support.ts';

/** The page's package manifest, whose test script runs the per-file check. */
const PAGE = new URL('apps/gantt/web/package.json', REPOSITORY);

/** The thresholds a package's Vitest config sets, read from its default export. */
const THRESHOLDS = z.object({
  default: z.object({ test: z.object({ coverage: z.object({ thresholds: z.unknown() }) }) }),
});

/** The floors file every package reads. */
const floors = z
  .object({ file: z.number(), domain: z.number(), strict: z.number() })
  .parse(JSON.parse(readFileSync(new URL('apps/gantt/web/lint/coverage.json', REPOSITORY), 'utf8')));

/** The names of the files about sign-in and rights, as globs from a package's folder. */
const { patterns } = z
  .object({ patterns: z.array(z.string()) })
  .parse(JSON.parse(readFileSync(new URL('apps/gantt/web/lint/mutation.json', REPOSITORY), 'utf8')));

/** The server's files that carry the tag of a guard, from its folder. */
const tagged = globSync('src/**/*.ts').filter((file) => readFileSync(file, 'utf8').includes('@security '));

test('every file is held to 90 per cent, every domain file and every file about sign-in and rights to 100', () => {
  assert.deepEqual(floors, { file: 90, domain: 100, strict: 100 });
});

test('the server holds each file to 90 per cent, and each of its domain and about sign-in and rights to 100', () => {
  const ninety = { lines: 90, statements: 90, functions: 90, branches: 90 };
  const whole = { ...{ lines: 100, statements: 100, functions: 100, branches: 100 }, perFile: true };
  assert.deepEqual(server.test?.coverage?.thresholds, {
    ...{ ...ninety, perFile: ninety },
    ...Object.fromEntries(['src/domain/**', ...patterns, ...tagged].map((file) => [file, whole])),
  });
});

test('a file with the tag of a guard is found by it, whatever its name', () => {
  assert.equal(tagged.includes('src/interface/loneSession.ts'), true);
});

test('the shared domain holds each of its files to 100 per cent', async () => {
  const domain = THRESHOLDS.parse(await import(new URL('packages/domain/vitest.config.ts', REPOSITORY).href));
  assert.deepEqual(domain.default.test.coverage.thresholds, {
    lines: 100,
    statements: 100,
    functions: 100,
    branches: 100,
    perFile: true,
  });
});

test("the page's test script lists every file, runs the per-file check even after a red test and sets no total floor", () => {
  const script = z.object({ scripts: z.object({ test: z.string() }) }).parse(JSON.parse(readFileSync(PAGE, 'utf8')))
    .scripts.test;
  assert.deepEqual(
    [
      script.endsWith('; tests=$?; node lint/coverageCheck.ts && exit $tests'),
      script.includes(' --test-coverage-include-all '),
      /--test-coverage-(lines|branches|functions)/u.test(script),
    ],
    [true, true, false],
  );
});
