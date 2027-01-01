// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks pulled from a tracker in a real PostgreSQL (#235): what a pull left is read back as it was, from the pull
 * asked on, by its own workspace alone; of two pulls after the same one only the first is kept; one that left the
 * tasks as they were raises no number; one read for what the settings say no more is not kept.
 */
import assert from 'node:assert/strict';
import { NoResultError, sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { CopiedTask, PullBrought, PullFound } from '../../src/application/taskCopyPorts.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTaskCopies } from '../../src/infrastructure/database/taskCopies.ts';
import { makePull } from '../memoryTaskCopies.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated } from './databases.ts';
import { connectTrackers, TRACKED, withTracked } from './trackedWorkspaces.ts';
import { untilWaiting } from './waiting.ts';

/** A pull of these tasks read for what the settings say, with these differences. */
function makeKept(keys: readonly string[] = ['ACME-1', 'LUM-1'], over: Partial<PullBrought> = {}): PullBrought {
  return makePull(keys, { readFor: TRACKED, ...over });
}

/** A pull of this many tasks, after this one. */
function makePullOf(count: number, before: number): PullBrought {
  return makeKept(
    Array.from({ length: count }, (_, n) => `ACME-${String(n + 1)}`),
    { before },
  );
}

/** What the last pull left, and the tasks brought after this one. */
async function takenAfter(store: DbTaskCopies, pull: number): Promise<PullFound & { readonly tasks: CopiedTask[] }> {
  const tasks: CopiedTask[] = [];
  const last = await store.after(pull, (found) => ({
    take: (some) => {
      tasks.push(...some);
    },
    done: () => found,
  }));
  return { ...last, tasks };
}

/** The keys of the tasks brought after this pull, sorted: they come as they are unpacked, several at once. */
async function broughtAfter(store: DbTaskCopies, pull: number): Promise<string[]> {
  return (await takenAfter(store, pull)).tasks.map(({ key }) => key).toSorted();
}

/** The store of the only workspace. */
function storeOf(db: Kysely<Database>): DbTaskCopies {
  return new DbTaskCopies(db, COPY_WORKSPACE);
}

test('what a pull left is read back as it was, any letter and a zero character of a name with it', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    const body = JSON.stringify({ key: 'ACME-1', summary: 'Größe \u0000 ✓' });
    const state = JSON.stringify({ projects: { 10001: 'Acme \u0000 Shop' } });
    assert.deepEqual(
      [await store.last(), await store.keep(makeKept(['ACME-1'], { state, bodyOf: () => body }))],
      [null, 1],
    );
    const last = { pull: 1, asOf: '2026-12-03T19:40', isPart: false, failure: null };
    assert.deepEqual(
      [await store.last(), await takenAfter(store, 0)],
      [last, { ...last, state, keys: ['ACME-1'], tasks: [{ key: 'ACME-1', body }] }],
    );
  });
});

test('after a pull come the tasks brought since, the key of every task, and the state of the last', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    await store.keep(makeKept());
    const next = { before: 1, brought: ['ACME-2'], state: '{"schema":4}' };
    assert.equal(await store.keep(makeKept(['ACME-1', 'ACME-2'], next)), 2);
    const { state, keys, pull } = await takenAfter(store, 1);
    assert.deepEqual([state, keys, pull], ['{"schema":4}', ['ACME-1', 'ACME-2'], 2]);
    assert.deepEqual(
      [await broughtAfter(store, 0), await broughtAfter(store, 1), await broughtAfter(store, 2)],
      [['ACME-1', 'ACME-2'], ['ACME-2'], []],
    );
  });
});

test('of two pulls after the same one the first is kept, and the second is told so and writes nothing', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    await store.keep(makeKept());
    const kept = await Promise.all(['ACME-7', 'ACME-8'].map((key) => store.keep(makeKept([key], { before: 1 }))));
    const { keys, pull } = await takenAfter(store, 0);
    assert.deepEqual([kept.toSorted(), pull], [[2, 'behind'], 2]);
    assert.deepEqual(keys, [['ACME-7'], ['ACME-8']][kept.indexOf(2)]);
  });
});

test('a pull that waits for a save of the settings is judged by what it saved, and keeps nothing', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    await store.keep(makeKept());
    const { keeping } = await db.transaction().execute(async (trx) => {
      await connectTrackers(trx, { ...TRACKED, projects: ['LUM'] });
      const started = store.keep(makeKept(['ACME-9'], { before: 1 }));
      await untilWaiting(trx);
      return { keeping: started };
    });
    assert.deepEqual([await keeping, (await takenAfter(store, 0)).keys], ['elsewhere', ['ACME-1', 'LUM-1']]);
  });
});

test('a pull that failed and one that changed nothing raise no number, and cost a longer one nothing', async () => {
  await withTracked(async (db) => {
    const [store, readFor] = [storeOf(db), TRACKED];
    await store.tell({ before: 0, readFor, went: { failure: 'signIn' } });
    const never = await store.last();
    await store.keep(makeKept());
    await store.tell({ before: 1, readFor, went: { failure: 'busy' } });
    const failed = await store.last();
    await store.tell({ before: 1, readFor, went: { asOf: '2026-12-03T19:55', isPart: true } });
    const done = await store.last();
    await store.tell({ before: 0, readFor, went: { failure: 'silent' } });
    assert.deepEqual(
      [never, failed, done, await store.last(), await store.keep(makeKept(['ACME-1'], { before: 1 }))],
      [
        { pull: 0, asOf: '', isPart: false, failure: 'signIn' },
        { pull: 1, asOf: '2026-12-03T19:40', isPart: false, failure: 'busy' },
        { pull: 1, asOf: '2026-12-03T19:55', isPart: true, failure: null },
        { pull: 1, asOf: '2026-12-03T19:55', isPart: true, failure: null },
        2,
      ],
    );
  });
});

test('a workspace none of whose pulls left anything has nothing to take', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    await store.tell({ before: 0, readFor: TRACKED, went: { failure: 'signIn' } });
    await assert.rejects(takenAfter(store, 0), NoResultError);
  });
});

test('a pull that left no task leaves none kept', async () => {
  await withTracked(async (db) => {
    const store = storeOf(db);
    await store.keep(makeKept());
    await store.keep(makeKept([], { before: 1 }));
    const { tasks, keys } = await takenAfter(store, 0);
    assert.deepEqual([tasks, keys], [[], []]);
  });
});

test('each workspace has its own pulls, a write of one touches no other, and they go with it', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    await connectTrackers(db);
    const [ours, theirs] = [new DbTaskCopies(db, scopeFor(acme)), new DbTaskCopies(db, scopeFor(lumen))];
    await ours.keep(makeKept());
    await theirs.keep(makeKept(['LUM-1'], { state: '{"schema":"theirs"}' }));
    await ours.keep(makeKept([], { before: 1 }));
    await ours.tell({ before: 2, readFor: TRACKED, went: { failure: 'busy' } });
    const { state, keys, failure } = await takenAfter(theirs, 0);
    assert.deepEqual([state, keys, failure], ['{"schema":"theirs"}', ['LUM-1'], null]);
    await sql`DELETE FROM workspaces WHERE id = ${lumen}::uuid`.execute(db);
    const { rows } = await sql`SELECT (SELECT count(*)::int FROM tracker_pulls) AS pulls,
      (SELECT count(*)::int FROM tracker_tasks) AS tasks`.execute(db);
    assert.deepEqual([rows, await theirs.last()], [[{ pulls: 1, tasks: 0 }], null]);
  });
});

test('in a copy that holds no workspace nothing is kept, and a write is refused', async () => {
  await withMigrated(async (db) => {
    const store = new DbTaskCopies(db, scopeFor(null));
    assert.equal(await store.last(), null);
    await assert.rejects(store.keep(makeKept()), /^RefusedError/u);
  });
});

test('one task and twenty are kept and read in the same number of queries, and more than a thousand in pieces', async () => {
  await withTracked(async (db) => {
    const keep = (before: number, count: number): Promise<number> =>
      queriesOf(db, (counting) => storeOf(counting).keep(makePullOf(count, before)));
    const read = (): Promise<number> => queriesOf(db, (counting) => takenAfter(storeOf(counting), 0));
    const one = [await keep(0, 1), await read()];
    assert.deepEqual(
      [one, [await keep(1, 20), await read()], [await keep(2, 1001), await read()]],
      [
        [4, 3],
        [4, 3],
        [6, 5],
      ],
    );
    assert.equal((await broughtAfter(storeOf(db), 2)).length, 1001);
  });
});
