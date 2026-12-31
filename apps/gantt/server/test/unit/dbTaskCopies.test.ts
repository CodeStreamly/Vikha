// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the lasting copy of the tasks asks the database (#235): the settings judged with the workspace's row held before
 * anything is written, and the tasks packed, written, read and unpacked a piece at a time.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/taskCopies.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import type { PullFound, Taking } from '../../src/application/taskCopyPorts.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbTaskCopies } from '../../src/infrastructure/database/taskCopies.ts';
import type { Packing } from '../../src/infrastructure/database/taskPacking.ts';
import { makePull } from '../memoryTaskCopies.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** What the workspace's settings say its tracker is read for. */
const { tracker: TRACKER } = makeWorkspaceSettings();

/** The row of the last pull, with why those since failed. */
function makeRow(failure: string | null = null): Record<string, unknown> {
  return { pull: 4, as_of: '2026-12-03T19:40', is_part: false, state: '{"schema":3}', failure };
}

/** Packing that says how many tasks it had open at once, at most. */
function makePacking() {
  const open = { now: 0, most: 0 };
  const opened = async <T>(value: T): Promise<T> => {
    open.now += 1;
    open.most = Math.max(open.most, open.now);
    await Promise.resolve();
    open.now -= 1;
    return value;
  };
  const packing: Packing = {
    pack: (text) => opened(Buffer.from(text)),
    unpack: (body) => opened(body.toString()),
  };
  return { open, packing };
}

/** The keys of this many tasks, in the order of their text. */
function keysOf(count: number): string[] {
  return Array.from({ length: count }, (_, n) => `ACME-${String(n + 1).padStart(4, '0')}`);
}

/** What the database is asked, by the words that tell one statement from another. */
function kindOf(text: string): string {
  const kinds = ['for share', 'insert into tracker_pulls', 'delete from tracker_tasks', 'insert into tracker_tasks'];
  return kinds.find((kind) => text.toLowerCase().includes(kind)) ?? text;
}

/** The store over a database whose workspace reads this tracker (null: there is none), and what it was asked. */
function makeStore(tracker: unknown = TRACKER, next: { pull: number }[] = [{ pull: 5 }]) {
  const { packing, open } = makePacking();
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('FOR SHARE')) return tracker === null ? [] : [{ tracker }];
    return text.includes('INTO tracker_pulls') ? next : [];
  });
  const store = new DbTaskCopies(db, scopeFor(randomUUID()), packing);
  return { store, open, asked, kinds: () => asked.map(({ text }) => kindOf(text)) };
}

/** The store over a database that keeps this many tasks. */
function makeKept(count: number) {
  const { packing, open } = makePacking();
  const rows = keysOf(count).map((key) => ({ key, task_key: key, body: Buffer.from(key) }));
  const { db, asked } = scriptedDatabase((text) => {
    if (text.includes('"tracker_pulls"')) return [makeRow()];
    const from = rows.findIndex(({ key }) => key > String(asked.at(-1)?.values[2]));
    if (!text.includes('limit')) return rows;
    return from < 0 ? [] : rows.slice(from, from + 500);
  });
  return { store: new DbTaskCopies(db, scopeFor(randomUUID()), packing), open, asked };
}

/** What is taken from a copy: how many tasks came in each piece, and what the last pull left. */
function makeTaking(): { readonly pieces: number[]; readonly begin: (found: PullFound) => Taking<PullFound> } {
  const pieces: number[] = [];
  return {
    pieces,
    begin: (found) => ({
      take: (tasks) => {
        pieces.push(tasks.length);
      },
      done: () => found,
    }),
  };
}

test('a pull is judged by the settings with the row held first, then written: its number, what went, its tasks', async () => {
  const { store, kinds } = makeStore();
  assert.equal(await store.keep(makePull(['ACME-1'], { before: 4, readFor: TRACKER })), 5);
  assert.deepEqual(kinds(), [
    'for share',
    'insert into tracker_pulls',
    'delete from tracker_tasks',
    'insert into tracker_tasks',
  ]);
});

test('of many tasks some hundreds are written at once, a few are packed at once, each read when its piece comes', async () => {
  const { store, open, kinds } = makeStore();
  const writtenBefore: number[] = [];
  const bodyOf = (key: string): string => {
    writtenBefore.push(kinds().filter((kind) => kind === 'insert into tracker_tasks').length);
    return key;
  };
  await store.keep(makePull(keysOf(1001), { readFor: TRACKER, bodyOf }));
  assert.deepEqual(
    [open.most, kinds().length, writtenBefore[499], writtenBefore[500], writtenBefore[999], writtenBefore[1000]],
    [4, 6, 0, 1, 1, 2],
  );
});

test('of many tasks some hundreds are read at once, and a few are unpacked at once', async () => {
  const { store, open, asked } = makeKept(1001);
  const { pieces, begin } = makeTaking();
  const found = await store.after(0, begin);
  assert.deepEqual([open.most, pieces, asked.length, found.keys.length], [4, [500, 500, 1], 5, 1001]);
});

test('a last piece that is full is followed by one that is empty, and nothing is asked after it', async () => {
  const { store, asked } = makeKept(500);
  const { pieces, begin } = makeTaking();
  await store.after(0, begin);
  assert.deepEqual([pieces, asked.length], [[500, 0], 4]);
});

test('a pull read for what the settings say no more keeps nothing, whether it changed the tasks or not', async () => {
  const { store, kinds } = makeStore({ ...TRACKER, projects: ['LUM'] });
  const readFor = TRACKER;
  assert.equal(await store.keep(makePull(['ACME-1'], { before: 4, readFor })), 'elsewhere');
  await store.tell({ before: 4, readFor, went: { failure: 'signIn' } });
  assert.deepEqual(kinds(), ['for share', 'for share']);
});

test('a pull that brought no task keeps what went, and writes none', async () => {
  const { store, kinds } = makeStore();
  assert.equal(await store.keep(makePull(['ACME-1'], { before: 4, readFor: TRACKER, brought: [] })), 5);
  assert.deepEqual(kinds(), ['for share', 'insert into tracker_pulls', 'delete from tracker_tasks']);
});

test('a pull after another than the last one kept writes no task', async () => {
  const { store, kinds } = makeStore(TRACKER, []);
  assert.equal(await store.keep(makePull(['ACME-1'], { before: 3, readFor: TRACKER })), 'behind');
  assert.deepEqual(kinds(), ['for share', 'insert into tracker_pulls']);
});

test('a pull of a workspace kept no more is refused in words, and nothing is written', async () => {
  const { store, kinds } = makeStore(null);
  await assert.rejects(store.keep(makePull(['ACME-1'], { readFor: TRACKER })), { name: 'RefusedError' });
  assert.deepEqual(kinds(), ['for share']);
});

test('how the last pull went is read without what it left; a reason a later release tells is some other one', async () => {
  const { db, asked } = scriptedDatabase(() => [makeRow('quota')]);
  const last = await new DbTaskCopies(db, scopeFor(randomUUID())).last();
  assert.deepEqual(last, { pull: 4, asOf: '2026-12-03T19:40', isPart: false, failure: 'other' });
  assert.deepEqual([asked.length, asked[0]?.text.includes('state')], [1, false]);
});
