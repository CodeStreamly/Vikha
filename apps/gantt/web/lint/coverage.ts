// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's coverage floors, per file and in total, read from the LCOV report the test run writes.
 *
 * @remarks
 * Node's test runner holds coverage only in total, so a file at 40 % hides behind a total of 99 %; this check reads
 * each file's record instead. The floors come from `coverage.json` (every file at `file`, every file of a `domain/`
 * folder at `domain`, every file about sign-in and rights at `strict`: one a pattern of `mutation.json` names, or one
 * of `src/` that carries the tag of a guard); a file with nothing to count in a metric (no branch, no function) meets
 * it. A file no test loads is in the report too, at zero, since the test run passes `--test-coverage-include-all`. The
 * page's test script runs it as `lint/coverageCheck.ts`, which reads the report from the disk.
 */
import { join, matchesGlob, relative } from 'node:path';

/** The floors a file is held to, and the names of the files about sign-in and rights. */
interface Floors {
  readonly file: number;
  readonly domain: number;
  readonly strict: number;
  readonly patterns: readonly string[];
}

/** One metric of a file: how many there are and how many ran. */
interface Count {
  readonly found: number;
  readonly hit: number;
}

/** A file's metrics in the LCOV report. */
interface Metrics {
  readonly lines: Count;
  readonly branches: Count;
  readonly functions: Count;
}

/** A file's record in the LCOV report. */
interface Record extends Metrics {
  readonly path: string;
}

/** The number an LCOV block gives a key, or 0 when the key is missing. */
const value = (block: string, key: string): number => Number(new RegExp(`^${key}:(\\d+)$`, 'mu').exec(block)?.[1] ?? 0);

/** Each file's record in an LCOV report. */
function records(lcov: string): Record[] {
  return lcov
    .split('end_of_record')
    .map((block) => block.trim())
    .filter((block) => /^SF:/mu.test(block))
    .map((block) => ({
      path: /^SF:(.*)$/mu.exec(block)?.[1] ?? '',
      lines: { found: value(block, 'LF'), hit: value(block, 'LH') },
      branches: { found: value(block, 'BRF'), hit: value(block, 'BRH') },
      functions: { found: value(block, 'FNF'), hit: value(block, 'FNH') },
    }));
}

/** The share of a metric that ran, in per cent; nothing to count is full. */
const percent = ({ found, hit }: Count): number => (found === 0 ? 100 : (hit * 100) / found);

/** Each metric of a record under its floor, as `<name> <metric> <per cent> % < <floor> %`. */
function shortfalls(name: string, record: Metrics, floor: number): string[] {
  return (['lines', 'branches', 'functions'] as const)
    .filter((metric) => percent(record[metric]) < floor)
    .map((metric) => `${name} ${metric} ${percent(record[metric]).toFixed(1)} % < ${String(floor)} %`);
}

/** Two counts added. */
const sum = (a: Count, b: Count): Count => ({ found: a.found + b.found, hit: a.hit + b.hit });

/** A coverage report to check: the LCOV text, the folder its paths start from, and how a file's own text is read. */
interface Report {
  readonly lcov: string;
  readonly root: string;
  readonly read: (path: string) => string;
}

/** The floor one file is held to: the strict one by its name or the tag it carries, else its folder's. */
function floorOf(name: string, text: string, held: Floors): number {
  const isGuard = name.startsWith('src/') && text.includes('@security ');
  if (isGuard || held.patterns.some((pattern) => matchesGlob(name, pattern))) return held.strict;
  return name.includes('/domain/') ? held.domain : held.file;
}

/** Every shortfall of a report against the floors: each file under its floor, then the total. */
export function belowFloors(report: Report, held: Floors): string[] {
  const files = records(report.lcov);
  const none: Count = { found: 0, hit: 0 };
  const total = files.reduce<Metrics>(
    (all, file) => ({
      lines: sum(all.lines, file.lines),
      branches: sum(all.branches, file.branches),
      functions: sum(all.functions, file.functions),
    }),
    { lines: none, branches: none, functions: none },
  );
  const named = files.map((file) => ({ name: relative(report.root, file.path), file }));
  const perFile = named.flatMap(({ name, file }) =>
    shortfalls(name, file, floorOf(name, report.read(file.path), held)),
  );
  return [...perFile, ...shortfalls('total', total, held.file)];
}

/** The report checked against the floors: what to print, and whether every floor holds. */
export function verdict(report: Report, held: Floors): { readonly text: string; readonly isMet: boolean } {
  const found = belowFloors(report, held);
  return found.length === 0
    ? { text: 'coverage: every file meets its floor\n', isMet: true }
    : { text: `coverage under the floor:\n${found.join('\n')}\n`, isMet: false };
}

/**
 * The report the page's test run wrote under `<page>/reports/coverage/lcov.info`, checked against the floors.
 *
 * @remarks
 * The files are read through `read` (`readFileSync` when the check runs), so the page's tests reach no disk.
 */
export function checkPage(
  page: string,
  held: Floors,
  read: (path: string) => string,
): { readonly text: string; readonly isMet: boolean } {
  return verdict({ lcov: read(join(page, 'reports/coverage/lcov.info')), root: page, read }, held);
}
