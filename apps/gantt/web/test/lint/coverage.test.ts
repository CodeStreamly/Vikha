// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's coverage check: each file under its floor is named with the metric, then the total; the floors in
 * `coverage.json` (pinned by the server's `test/architecture/coverage.test.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { belowFloors, checkPage, verdict } from '../../lint/coverage.ts';
import floors from '../../lint/coverage.json' with { type: 'json' };

/** One file's LCOV record: its path, then lines, branches and functions as found and hit. */
function makeRecord(path: string, counts: readonly [number, number, number, number, number, number]): string {
  const [lf, lh, brf, brh, fnf, fnh] = counts;
  return `TN:\nSF:/page/${path}\nFNF:${String(fnf)}\nFNH:${String(fnh)}\nBRF:${String(brf)}\nBRH:${String(brh)}\nLF:${String(lf)}\nLH:${String(lh)}\nend_of_record\n`;
}

void test('every file at or above its floor leaves nothing to report', () => {
  const lcov = makeRecord('src/a.ts', [10, 9, 10, 9, 10, 9]) + makeRecord('src/domain/b.ts', [4, 4, 2, 2, 1, 1]);
  assert.deepEqual(belowFloors({ lcov, root: '/page' }, floors), []);
});

void test('a file under 90 per cent is named with each metric it misses, even when the total holds', () => {
  const lcov = makeRecord('src/a.ts', [100, 100, 100, 100, 100, 100]) + makeRecord('src/b.ts', [10, 4, 4, 2, 2, 2]);
  assert.deepEqual(belowFloors({ lcov, root: '/page' }, floors), [
    'src/b.ts lines 40.0 % < 90 %',
    'src/b.ts branches 50.0 % < 90 %',
  ]);
});

void test('a domain file is held to 100 per cent, where another file at the same coverage passes', () => {
  const lcov =
    makeRecord('src/domain/plan.ts', [20, 19, 0, 0, 0, 0]) +
    makeRecord('src/infrastructure/http.ts', [20, 19, 0, 0, 0, 0]);
  assert.deepEqual(belowFloors({ lcov, root: '/page' }, floors), ['src/domain/plan.ts lines 95.0 % < 100 %']);
});

void test('a total under 90 per cent is reported after the files', () => {
  const lcov = makeRecord('src/a.ts', [10, 8, 0, 0, 0, 0]) + makeRecord('src/b.ts', [10, 8, 0, 0, 0, 0]);
  assert.deepEqual(belowFloors({ lcov, root: '/page' }, floors), [
    'src/a.ts lines 80.0 % < 90 %',
    'src/b.ts lines 80.0 % < 90 %',
    'total lines 80.0 % < 90 %',
  ]);
});

void test('a file with no branch and no function meets both, and an empty report has nothing under its floor', () => {
  assert.deepEqual(
    [
      belowFloors({ lcov: makeRecord('src/types.ts', [0, 0, 0, 0, 0, 0]), root: '/page' }, floors),
      belowFloors({ lcov: '', root: '/page' }, floors),
    ],
    [[], []],
  );
});

void test('a file no test loads, as Node lists it with --test-coverage-include-all, falls under the floor', () => {
  const lcov = makeRecord('src/a.ts', [100, 100, 0, 0, 0, 0]) + makeRecord('src/lost.ts', [3, 0, 0, 0, 0, 0]);
  assert.deepEqual(belowFloors({ lcov, root: '/page' }, floors), ['src/lost.ts lines 0.0 % < 90 %']);
});

void test('the verdict passes a report at its floors and names what falls short', () => {
  assert.deepEqual(
    [
      verdict({ lcov: makeRecord('src/a.ts', [10, 10, 0, 0, 0, 0]), root: '/page' }, floors),
      verdict({ lcov: makeRecord('src/b.ts', [10, 0, 0, 0, 0, 0]), root: '/page' }, floors),
    ],
    [
      { text: 'coverage: every file meets its floor\n', isMet: true },
      {
        text: 'coverage under the floor:\nsrc/b.ts lines 0.0 % < 90 %\ntotal lines 0.0 % < 90 %\n',
        isMet: false,
      },
    ],
  );
});

void test("the page's check reads the report its test run wrote under reports/coverage", () => {
  const reports = new Map([['/page/reports/coverage/lcov.info', makeRecord('src/b.ts', [10, 0, 0, 0, 0, 0])]]);
  const read = (path: string): string => reports.get(path) ?? '';
  assert.deepEqual(checkPage('/page', floors, read), {
    text: 'coverage under the floor:\nsrc/b.ts lines 0.0 % < 90 %\ntotal lines 0.0 % < 90 %\n',
    isMet: false,
  });
});
