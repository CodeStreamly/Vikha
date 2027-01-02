// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A server that holds the tasks asks the database only for what differs from what it holds: a change of one
 * task costs about that task, and what is held is always what a server that read them all afresh would hold.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { USUAL_WORK, type WorkAsked, type WorkLists, type WorkStatus } from '@vikha/domain';
import { test } from 'vitest';
import type { PriorityChanging } from '../../src/application/ports.ts';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import type { OwnTasks } from '../../src/domain/ownTasks.ts';
import { heldStoresOver } from '../../src/infrastructure/database/heldStores.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makeChoice, makePriorityAdded, makePriorityGiven, makePriorityRemoved } from '../priorities.ts';
import { makeProjectStep } from '../projects.ts';
import { makeMoving, makeStatusAdded, makeStatusEdited, makeStatusRemoved, statusCalled } from '../work.ts';
import { bytesCounted } from './bytesRead.ts';
import { COPY_WORKSPACE, copyWorkspaceId, withWorkspace } from './databases.ts';
import { blocking, changed, described, harborIn, linked, made, multiplied, relinked } from './savedTasks.ts';

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** As many tasks as a company keeps in a few months. */
const MANY = 800;

/** What a change of one task may bring: the lists of statuses and types twice, the task and what is said of each answer. */
const LITTLE = 24_000;

/** What was brought, told: little, or how much when it is no less than this many bytes. */
const amount = (bytes: number, most = LITTLE): string => (bytes < most ? 'little' : `${String(bytes)} bytes`);

/** «Checkout» called «Pay». */
const RENAMED = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });

/** The tasks of a workspace as a server holds them that read all of them once: each described, and with a comment. */
async function heldMany(db: Kysely<Database>): Promise<DbTasks> {
  const store = await harborIn(db);
  await made(store);
  await multiplied(db, MANY);
  await described(db);
  await store.all();
  return store;
}

/** The stores of a server that holds all the tasks of such a workspace. */
async function holdingMany(db: Kysely<Database>): Promise<ReturnType<ReturnType<typeof heldStoresOver>['of']>> {
  await heldMany(db);
  const stores = heldStoresOver(db).of(await copyWorkspaceId(db));
  await stores.ownTasks.all();
  return stores;
}

/** One task called otherwise through this server, and the plan's tasks read there after it, as a save of the page does. */
async function renamedIn(store: DbTasks): Promise<void> {
  await changed(store, 'ACME-1', RENAMED);
  await store.all();
}

/** Another server's tasks of the same workspace: nothing is read yet. */
const elsewhere = (db: Kysely<Database>): DbTasks => new DbTasks(db, COPY_WORKSPACE);

test('AC1: a task changed among many brings that task alone, as it is saved and as the plan is drawn after it', async () => {
  await withWorkspace(async (db) => {
    const store = await heldMany(db);
    const brought = await bytesOf(() => renamedIn(store));
    assert.equal(amount(brought), 'little');
  });
});

test('AC1: a comment on a task among many brings that task alone', async () => {
  await withWorkspace(async (db) => {
    const store = await heldMany(db);
    const brought = await bytesOf(async () => {
      await store.say(makeSaid());
      await store.all();
    });
    assert.equal(amount(brought), 'little');
  });
});

test('a link made among many tasks and many links brings its two tasks and itself alone', async () => {
  await withWorkspace(async (db) => {
    const store = await heldMany(db);
    const brought = await bytesOf(async () => {
      await linked(store, { kind: 'related', from: 'ACME-1', to: 'ACME-2' });
      await store.all();
    });
    assert.equal(amount(brought), 'little');
  });
});

test('AC2: a task changed through one server is read alone by another that holds them all', async () => {
  await withWorkspace(async (db) => {
    const store = await heldMany(db);
    const other = elsewhere(db);
    await other.all();
    await changed(store, 'ACME-1', RENAMED);
    const brought = await bytesOf(() => other.all());
    const titles = (await other.all()).tasks.map(({ draft }) => draft.title);
    const renamed = titles.filter((title) => title === 'Pay').length;
    assert.deepEqual([amount(brought), titles.length, renamed], ['little', MANY, 1]);
  });
});

test('AC5: a server that starts reads the tasks once, though it saves one before it draws the plan', async () => {
  await withWorkspace(async (db) => {
    await heldMany(db);
    const once = await bytesOf(() => elsewhere(db).all());
    const both = await bytesOf(() => renamedIn(elsewhere(db)));
    assert.equal(amount(both, once + LITTLE), 'little');
  });
});

/** A change of the workspace's priorities, kept by this store. */
const rankedIn = (work: DbWork, change: PriorityChanging): Promise<WorkLists> =>
  work.rank(change, { by: makeEmail(), comment: '', moving: makeMoving() });

/** A change of the workspace's priorities, kept by a server that holds none of its tasks. */
const ranked = (db: Kysely<Database>, change: PriorityChanging): Promise<unknown> =>
  rankedIn(new DbWork(db, COPY_WORKSPACE), change);

test('#808: a priority added and removed among many tasks brings none of those this server holds', async () => {
  await withWorkspace(async (db) => {
    const { ownTasks, work } = await holdingMany(db);
    const later = { id: '', name: 'Later', color: 'blue', note: null } as const;
    const brought = await bytesOf(async () => {
      await rankedIn(work, (held, id) => prioritiesChanged(held, makePriorityAdded(), id));
      await rankedIn(work, (held, id) => {
        const was = { ...later, id: held.work.priorities.at(-1)?.id ?? '' };
        return prioritiesChanged(held, makePriorityRemoved({ was }), id);
      });
      await ownTasks.all();
    });
    assert.equal(amount(brought), 'little');
  });
});

/** A change of the workspace's statuses, kept by this store. */
const workedIn = (work: DbWork, asked: WorkAsked): Promise<WorkLists> =>
  work.change((held, id) => workChanged(held, asked, id), {
    ...{ by: makeEmail(), comment: '', moving: makeMoving() },
  });

/** A change of the workspace's statuses, kept by a server that holds none of its tasks. */
const worked = (db: Kysely<Database>, asked: WorkAsked): Promise<unknown> =>
  workedIn(new DbWork(db, COPY_WORKSPACE), asked);

test('AC1: a status removed among many tasks brings none of those this server holds', async () => {
  await withWorkspace(async (db) => {
    const { ownTasks, work } = await holdingMany(db);
    const testing = statusCalled(await workedIn(work, makeStatusAdded()), 'Testing');
    const brought = await bytesOf(async () => {
      await workedIn(work, makeStatusRemoved(testing));
      await ownTasks.all();
    });
    assert.equal(amount(brought), 'little');
  });
});

test('AC1: a project given another name among many tasks brings none of them', async () => {
  await withWorkspace(async (db) => {
    await heldMany(db);
    const renamed = { project: makeHarbor({ name: 'Harbor site' }), step: makeProjectStep() };
    const brought = await bytesOf(() =>
      new DbProjects(db, COPY_WORKSPACE).change({ id: 'harbor', seen: 1 }, () => renamed),
    );
    assert.equal(amount(brought), 'little');
  });
});

/** The status a task starts with, once it means that the task is finished. */
const READY: WorkStatus = { id: 'todo', name: 'Ready', means: 'done' };

/** «Harbor» given `high` and `low`, its three tasks taking the second. */
const GIVEN: PriorityChanging = (held) => {
  const moves = [{ from: 'normal', to: 'low', n: 3 }];
  const asked = makePriorityGiven({ priorities: makeChoice(), moves });
  return choiceGiven(held, asked, { id: 'harbor', name: 'Harbor', isSeen: () => true });
};

/** `low` removed, its tasks taking `high`. */
const REMOVED = makePriorityRemoved({ was: { id: 'low', name: null, color: 'grey', note: null }, n: 3 });

/** Take the one link by meaning away, or put it back. */
async function related(db: Kysely<Database>, store: DbTasks, isThere: boolean): Promise<void> {
  const { rows } = await sql<{ id: string }>`SELECT id FROM kept_links WHERE kind = 'related'`.execute(db);
  await relinked(store, rows[0]?.id ?? '', isThere);
}

/** Every way what is kept of the tasks may change, by its name: through the stores, and row by row. */
const WAYS: readonly (readonly [way: string, change: (db: Kysely<Database>, store: DbTasks) => Promise<unknown>])[] = [
  ['a task made', (_, store) => made(store, makeTaskAdding({ title: 'Third' }))],
  ['a project given its priorities', (db) => ranked(db, GIVEN)],
  ['a priority removed', (db) => ranked(db, (held, id) => prioritiesChanged(held, REMOVED, id))],
  ['a task changed', (_, store) => changed(store, 'ACME-1', RENAMED)],
  ['a comment', (_, store) => store.say(makeSaid())],
  [
    'an answer to it',
    async (_, store) => {
      const [first] = (await store.all()).tasks.flatMap(({ comments }) => comments);
      await store.say(makeSaid({ to: first?.id }));
    },
  ],
  ['a status added', (db) => worked(db, makeStatusAdded({ name: 'Later', means: 'todo' }))],
  ['a status that means something else', (db) => worked(db, makeStatusEdited(statusCalled(USUAL_WORK, 'todo'), READY))],
  ['a status removed', (db) => worked(db, makeStatusRemoved(READY, 'review'))],
  ['a row of a task', (db) => sql`UPDATE tasks SET repo = 'acme/harbor' WHERE title = 'Second'`.execute(db)],
  ['a key', (db) => sql`UPDATE task_keys SET task_key = 'ACME-9' WHERE task_key = 'ACME-2'`.execute(db)],
  ['a link made', (_, store) => linked(store, { kind: 'related', from: 'ACME-1', to: 'ACME-3' })],
  ['a link taken away', (db, store) => related(db, store, false)],
  ['the link put back', (db, store) => related(db, store, true)],
  ['a link removed', (db) => sql`DELETE FROM kept_links WHERE kind = 'related'`.execute(db)],
  ['a line of a history', (db) => sql`UPDATE task_log SET comment = 'agreed'`.execute(db)],
  ['a comment removed', (db) => sql`DELETE FROM task_comments WHERE thread_id IS NOT NULL`.execute(db)],
  ['a task removed', (db) => sql`DELETE FROM tasks WHERE title = 'Second'`.execute(db)],
];

test('AC4: after each way a task may change, what a server holds is what one that reads all afresh finds', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    await blocking(store, await made(store, makeTaskAdding({ title: 'Second' })), ['ACME-1']);
    const [held, fresh]: [OwnTasks[], OwnTasks[]] = [[await store.all()], []];
    for (const [, change] of WAYS) {
      await change(db, store);
      held.push(await store.all());
      fresh.push(await elsewhere(db).all());
    }
    const distinct = new Set(held.map((one) => JSON.stringify(one)));
    assert.deepEqual([held.slice(1), distinct.size], [fresh, WAYS.length + 1]);
  });
});

test('AC3: nothing of a save refused, nor of one not finished or undone elsewhere, is held', async () => {
  await withWorkspace(async (db) => {
    const store = await harborIn(db);
    await made(store);
    const before = await store.all();
    const refused = store.change(
      () => {
        throw new RangeError('refused');
      },
      { address: 'acme', tracker: new Set() },
    );
    await assert.rejects(refused, { message: 'refused' });
    const during: OwnTasks[] = [];
    const undone = db.transaction().execute(async (trx) => {
      await sql`UPDATE tasks SET title = 'Pay'`.execute(trx);
      during.push(await store.all());
      throw new RangeError('undone');
    });
    await assert.rejects(undone, { message: 'undone' });
    assert.deepEqual([during, await store.all()], [[before], before]);
  });
});
