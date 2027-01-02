// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the migrations ask of the database as a server starts: no lock where none is pending; a lock waited for a few
 * seconds, then all of it taken back and tried again, so whoever else asks for the table is never held up for long.
 *
 * @remarks
 * The database is a script here; two servers at once and a lock held by somebody on the real one are in
 * `test/integration/migrationLocks.test.ts`.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { StoreAwayError } from '../../src/application/ports.ts';
import { migrate } from '../../src/infrastructure/database/migrating.ts';
import { folderWith } from '../migrationFolders.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** A pause takes its time on the test's clock and no other. */
vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number) => {
    vi.advanceTimersByTime(ms);
    return Promise.resolve();
  },
}));

vi.mock('node:fs', async (original) => (await import('../filesInAnyOrder.ts')).inAnyOrder(original));

/** Two migrations, the second altering a table others use. */
const [FIRST, SECOND] = ['20260101000000_a', '20260102000000_b'];

/** Their folder. */
const folder = (): string =>
  folderWith({ [`${FIRST}.sql`]: 'CREATE TABLE a (x int)', [`${SECOND}.sql`]: 'ALTER TABLE a ADD y int' });

/** What is asked to know which migrations the database ran. */
const READ = [
  `SELECT to_regclass('schema_migrations') IS NOT NULL AS "isThere"`,
  'select "version" from "schema_migrations" order by "version"',
];

/** What is asked before each file. */
const BEFORE_FILE = "SET LOCAL lock_timeout = '3s'; SET LOCAL statement_timeout = 0";

/** What is asked to keep that a file was applied. */
const KEPT = 'insert into "schema_migrations" ("version") values ($1)';

/** The failure of a statement that was not given its lock in time, as the pool tells it. */
function notGiven(): Error {
  const refused = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
  return new StoreAwayError('The database is busy', { cause: refused });
}

/** The statement that alters the table others use. */
const isAltering = (text: string): boolean => text.startsWith('ALTER');

/**
 * A database that ran these migrations (null: none ever, so it keeps no history), where the statement that alters a
 * table fails with each of these in turn before it is done.
 */
function databaseWith(done: readonly string[] | null, ...failures: Error[]): ReturnType<typeof scriptedDatabase> {
  return scriptedDatabase((text) => {
    if (text.includes('to_regclass')) return [{ isThere: done !== null }];
    if (text.startsWith('select "version"')) return (done ?? []).map((version) => ({ version }));
    const failure = isAltering(text) ? failures.shift() : undefined;
    if (failure !== undefined) throw failure;
    return [];
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * What a start stops with, the seconds it took, and what it asked: a statement may take its time on the clock, in
 * seconds, and is then answered, or refused as one not given its lock.
 */
async function stoppedBy(
  took: (text: string) => number,
  isRefused: (text: string) => boolean,
): Promise<readonly [Error, number, string[]]> {
  const { db, asked } = scriptedDatabase((text) => {
    vi.advanceTimersByTime(took(text) * 1000);
    if (isRefused(text)) throw notGiven();
    return text.includes('to_regclass') ? [{ isThere: false }] : [];
  });
  const since = performance.now();
  const error = await migrate(db, folder()).then(
    () => new Error('applied'),
    (failure: unknown) => (failure instanceof Error ? failure : new Error('no error')),
  );
  return [error, (performance.now() - since) / 1000, asked.map(({ text }) => text)];
}

/** What a start that is never given its table ends with: whether it says so, its tries at the table, and its seconds. */
async function neverGiven(...times: Parameters<typeof stoppedBy>): Promise<readonly [boolean, number, number]> {
  const [error, seconds, asked] = await stoppedBy(...times);
  const isTold = error.message.startsWith('The migrations were not given a lock');
  return [isTold, asked.filter(isAltering).length, seconds];
}

/** The statement that asks for the turn of one server at a time. */
const isTurn = (text: string): boolean => text.startsWith('SELECT pg_advisory_xact_lock');

test('a start whose turn never comes says that another server applies the migrations, and names nothing to end', async () => {
  const [error, , asked] = await stoppedBy((text) => (isTurn(text) ? 30 : 0), isTurn);
  assert.match(
    error.message,
    /^Another server is still applying the migrations.* start this one again when it is done/u,
  );
  assert.deepEqual(error.cause, notGiven());
  assert.deepEqual([asked.filter(isTurn).length, asked.some(isAltering)], [7, false]);
});

test('a start whose table is never given stops within two minutes, all of its tries made', async () => {
  assert.deepEqual(await neverGiven((text) => (isAltering(text) ? 3 : 0), isAltering), [true, 7, 84]);
});

test.each([
  [12, 5, 90],
  [16, 5, 110],
  [20, 4, 99],
])(
  'one whose files before the refused one take %i seconds stops within two minutes too, after %i tries',
  async (first, tries, ended) => {
    const took = (text: string): number => (text.startsWith('CREATE TABLE a') ? first : Number(isAltering(text)) * 3);
    assert.deepEqual(await neverGiven(took, isAltering), [true, tries, ended]);
  },
);

/** Whether the statement asks for the turn and is among the first this many that do. */
function firstTurns(count: number): (text: string) => boolean {
  let left = count;
  return (text) => {
    left -= Number(isTurn(text));
    return isTurn(text) && left >= 0;
  };
}

test.each([
  ['was three times not given at all', 30, 0, firstTurns(3), 7, 391],
  ['came after 29 seconds at each try', 29, 20, firstTurns(0), 4, 215],
])(
  'a table is asked for as often as if nobody else had started when the turn %s',
  async (_when, turn, first, isLate, tries, ended) => {
    const took = (text: string): number => {
      if (isTurn(text)) return turn;
      return text.startsWith('CREATE TABLE a') ? first : Number(isAltering(text)) * 3;
    };
    assert.deepEqual(await neverGiven(took, (text) => isLate(text) || isAltering(text)), [true, tries, ended]);
  },
);

test('a turn is asked for as often as ever when a table was refused before it', async () => {
  const isFirst = firstTurns(3);
  const isRefused = (text: string): boolean => (isTurn(text) ? !isFirst(text) : isAltering(text));
  const [error, , asked] = await stoppedBy(() => 0, isRefused);
  assert.match(error.message, /^Another server is still applying the migrations/u);
  assert.deepEqual([asked.filter(isAltering).length, asked.filter(isTurn).length], [3, 10]);
});

test('a turn that fails for another reason is told as it is, and not as another server at work', async () => {
  const refused = new StoreAwayError('The database is away: it went down');
  const { db, asked } = scriptedDatabase((text) => {
    if (isTurn(text)) throw refused;
    return text.includes('to_regclass') ? [{ isThere: false }] : [];
  });
  await assert.rejects(migrate(db, folder()), refused);
  assert.equal(asked.filter(({ text }) => isTurn(text)).length, 1);
});

test('a start with nothing pending only reads which migrations ran, and takes no lock', async () => {
  const { db, asked } = databaseWith([FIRST, SECOND]);
  const applied = await migrate(db, folder());
  assert.deepEqual([applied, asked.map(({ text }) => text)], [[], READ]);
});

test('before each file the wait for a lock is made short again, whatever the file before it left, and no statement is cut', async () => {
  const { db, asked } = databaseWith([]);
  const applied = await migrate(db, folder());
  const texts = asked.map(({ text }) => text);
  assert.deepEqual(applied, [FIRST, SECOND]);
  assert.deepEqual(texts.slice(texts.findLastIndex((text) => text.startsWith('select')) + 1), [
    ...[BEFORE_FILE, 'CREATE TABLE a (x int)', KEPT],
    ...[BEFORE_FILE, 'ALTER TABLE a ADD y int', KEPT],
  ]);
});

test('the turn of one server at a time is waited for longer than a table, and what ran is read again in it', async () => {
  const { db, asked } = databaseWith(null);
  await migrate(db, folder());
  const [there = '', ran = ''] = READ;
  assert.deepEqual(
    asked.slice(0, 6).map(({ text }) => text),
    [
      there,
      "SET LOCAL lock_timeout = '30s'",
      'SELECT pg_advisory_xact_lock($1)',
      'CREATE TABLE IF NOT EXISTS schema_migrations ( version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
      ran,
      BEFORE_FILE,
    ],
  );
});

test('a migration not given its lock is taken back whole, and all of it is tried again after a pause', async () => {
  const { db, asked } = databaseWith([], notGiven(), notGiven());
  const applied = await migrate(db, folder(), [0, 0]);
  const files = asked.map(({ text }) => text).filter((text) => text === 'CREATE TABLE a (x int)' || isAltering(text));
  assert.deepEqual([applied, files.length], [[FIRST, SECOND], 6]);
});

test('one never given its lock stops the start in words that say what to do, and is not taken for a database away', async () => {
  const last = notGiven();
  const { db } = databaseWith([FIRST], notGiven(), last);
  await assert.rejects(migrate(db, folder(), [0]), (error: Error) => {
    assert.deepEqual([error instanceof StoreAwayError, error.cause], [false, last]);
    assert.match(error.message, /^The migrations were not given a lock .* start it again/u);
    return true;
  });
});

test('a migration the database refuses is not tried again', async () => {
  const refused = new Error('column "y" already exists');
  const { db, asked } = databaseWith([FIRST], refused);
  const told = { message: `The migration ${SECOND} did not run: column "y" already exists`, cause: refused };
  await assert.rejects(migrate(db, folder(), [0]), told);
  assert.equal(asked.filter(({ text }) => isAltering(text)).length, 1);
});
