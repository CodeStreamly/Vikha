// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types of a workspace's tasks on a real PostgreSQL: those every workspace starts with, one changed at
 * a time with its line in the history, two changed at once both kept, each workspace's its own, and one removed never
 * back.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type WorkAsked, type WorkLists } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import {
  makeMoving,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  statusCalled,
  typeCalled,
} from '../work.ts';
import { makeWorkspaceChanging, makeKey, makeWorkspaceDraft } from '../workspaces.ts';
import { queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** Who changes the lists, and why. */
const WHY = { by: makeEmail(), comment: 'agreed', moving: makeMoving() };

/** Changes the lists as they are at that moment; the lists after it. */
type Change = (ask: (held: WorkLists) => WorkAsked) => Promise<WorkLists>;

/** The workspace's store, given the lists every workspace starts with, and a change made in it. */
async function started(db: Kysely<Database>, id: string): Promise<{ readonly store: DbWork; readonly change: Change }> {
  await startWork({ db, scope: scopeFor(id) });
  const store = new DbWork(db, scopeFor(id));
  return { store, change: (ask) => store.change((held, key) => workChanged(held, ask(held), key), WHY) };
}

/** What the workspaces' histories say, oldest first. */
async function linesIn(db: Kysely<Database>): Promise<string[]> {
  const { rows } = await sql<{
    summary: string;
  }>`SELECT summary FROM workspace_log ORDER BY created_at, summary`.execute(db);
  return rows.map(({ summary }) => summary);
}

test('AC1 AC2: an entry added is read back under an id of its own, a type through the statuses chosen', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    const before = await store.read();
    await change(() => makeStatusAdded());
    const own = statusCalled(await store.read(), 'Testing');
    const answered = await change(() => makeTypeAdded({ statuses: ['done', own.id, 'todo'] }));
    const type = typeCalled(answered, 'Research');
    assert.deepEqual([before, answered], [USUAL_KEPT, await store.read()]);
    assert.match(own.id, /^[0-9a-f-]{36}$/u);
    assert.deepEqual([own.means, type.level, type.statuses], ['review', 'task', ['todo', 'done', own.id]]);
    assert.deepEqual(await linesIn(db), ['Added the status «Testing»', 'Added the type «Research»']);
  });
});

test('AC3: a starting status renamed keeps its word, its place and its meaning, and may lose its name again', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    const renamed = await change((held) => makeStatusEdited(statusCalled(held, 'review'), { name: 'Testing' }));
    const meaning = await change((held) =>
      makeStatusEdited(statusCalled(held, 'review'), { name: null, means: 'waiting' }),
    );
    assert.deepEqual(
      [renamed.statuses[2], meaning.statuses[2]],
      [
        { id: 'review', name: 'Testing', means: 'review' },
        { id: 'review', name: null, means: 'waiting' },
      ],
    );
    assert.deepEqual([await store.read(), renamed.statuses.length], [meaning, 6]);
    assert.deepEqual(await linesIn(db), [
      'Renamed the status «review» to «Testing»',
      'Renamed the status «Testing» to «review»: it means «waiting» now',
    ]);
  });
});

test('AC2: a type is given other statuses, then every one again', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { change } = await started(db, id);
    const statusesOf = async (statuses: string[] | null): Promise<unknown> =>
      typeCalled(await change((held) => makeTypeEdited(typeCalled(held, 'bug'), { statuses })), 'bug').statuses;
    assert.deepEqual(
      [await statusesOf(['todo', 'done']), await statusesOf(['todo', 'review', 'done']), await statusesOf(null)],
      [['todo', 'done'], ['todo', 'review', 'done'], null],
    );
  });
});

test('AC2: a type is kept at the level chosen, and an entry changed since it was added tells when', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    await change(() => makeTypeAdded({ level: 'over' }));
    await change((held) => makeStatusEdited(statusCalled(held, 'review'), { name: 'Testing' }));
    await change((held) => makeTypeEdited(typeCalled(held, 'bug'), { name: 'Defect' }));
    const { rows } = await sql<{ name: string }>`SELECT name FROM task_statuses WHERE updated_at IS NOT NULL
      UNION ALL SELECT name FROM task_types WHERE updated_at IS NOT NULL`.execute(db);
    const { level } = typeCalled(await store.read(), 'Research');
    assert.deepEqual([level, rows], ['over', [{ name: 'Testing' }, { name: 'Defect' }]]);
  });
});

test('AC4: a removed status gives its place in the types to the one its tasks get, and the history keeps its name', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    await change((held) => makeTypeEdited(typeCalled(held, 'bug'), { statuses: ['todo', 'review', 'done'] }));
    await change((held) => makeStatusRemoved(statusCalled(held, 'review'), 'progress'));
    const after = await store.read();
    assert.deepEqual(
      [typeCalled(after, 'bug').statuses, after.statuses.map((status) => status.id), (await linesIn(db)).at(-1)],
      [
        ['todo', 'progress', 'done'],
        ['todo', 'progress', 'blocked', 'done', 'canceled'],
        'Removed the status «review»; its tasks go to «progress»',
      ],
    );
  });
});

test('AC5: a refused change keeps nothing, neither in the lists nor in the history', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    await assert.rejects(
      change((held) => makeStatusRemoved(statusCalled(held, 'done'))),
      RefusedError,
    );
    assert.deepEqual([await store.read(), await linesIn(db)], [USUAL_KEPT, []]);
  });
});

test('an entry saved as it is held keeps no row and no line', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    await change((held) => makeTypeEdited(typeCalled(held, 'bug'), { statuses: ['todo', 'done'] }));
    const before = await store.read();
    const answered = await change((held) => {
      const bug = typeCalled(held, 'bug');
      return makeTypeEdited(bug, { statuses: bug.statuses?.toReversed() ?? null });
    });
    await change((held) => makeStatusEdited(statusCalled(held, 'review'), {}));
    const { rows } = await sql`SELECT word FROM task_statuses WHERE updated_at IS NOT NULL`.execute(db);
    assert.deepEqual([answered, await store.read(), rows, (await linesIn(db)).length], [before, before, [], 1]);
  });
});

test('AC5: a name whose capital is one letter to the database and two to the app is kept or refused, never an error', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    await change(() => makeStatusAdded({ name: 'iptal' }));
    await change(() => makeStatusAdded({ name: '\u0130ptal' }));
    await assert.rejects(
      change(() => makeStatusAdded({ name: 'IPTAL' })),
      RefusedError,
    );
    const names = (await store.read()).statuses.flatMap(({ name }) => name ?? []);
    assert.deepEqual(names, ['iptal', '\u0130ptal']);
  });
});

test('two people changing two entries at once both keep theirs', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    const read = await store.read();
    await Promise.all([
      change(() => makeStatusEdited(statusCalled(read, 'review'), { name: 'Testing' })),
      change(() => makeTypeEdited(typeCalled(read, 'bug'), { name: 'Defect' })),
      change(() => makeStatusAdded({ name: 'Shipped', means: 'done' })),
      change(() => makeStatusAdded({ name: 'Ideas', means: 'backlog' })),
    ]);
    const { statuses, types } = await store.read();
    assert.deepEqual(
      [...statuses, ...types].flatMap(({ name }) => name ?? []),
      ['Ideas', 'Testing', 'Shipped', 'Defect'],
    );
  });
});

test('two people changing one entry at once: one is kept, the other is told to look again', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { store, change } = await started(db, id);
    const read = statusCalled(await store.read(), 'review');
    const refusals = ['Testing', 'Checking'].map((name) =>
      change(() => makeStatusEdited(read, { name })).then(
        () => null,
        (error: unknown) => error,
      ),
    );
    const refused = (await Promise.all(refusals)).filter((refusal) => refusal !== null);
    assert.deepEqual([refused.length, refused[0] instanceof ConflictError, (await linesIn(db)).length], [1, true, 1]);
  });
});

test('the lists of two workspaces are apart, and the delete of one takes its own alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [await started(db, acme), await started(db, lumen)];
    await ours.change(() => makeTypeAdded({ statuses: ['todo', 'done'] }));
    await ours.change((held) => makeStatusEdited(statusCalled(held, 'review'), { name: 'Testing' }));
    const left = await theirs.store.read();
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    const { rows } = await sql<{ left: string }>`SELECT concat_ws(',', (SELECT count(*) FROM task_statuses),
      (SELECT count(*) FROM task_types), (SELECT count(*) FROM task_type_statuses)) AS left`.execute(db);
    assert.deepEqual([left, await theirs.store.read(), rows], [USUAL_KEPT, USUAL_KEPT, [{ left: '6,5,0' }]]);
  });
});

test('a workspace is made with the starting lists, and what it replaced stays away through its later saves', async () => {
  await withMigrated(async (db) => {
    const workspaces = new DbWorkspaces(db, new Sealer(makeKey()));
    const first = await workspaces.keepFirst(makeWorkspaceDraft());
    assert.ok(first !== null);
    const store = new DbWork(db, scopeFor(first.id));
    const change: Change = (ask) => store.change((held, key) => workChanged(held, ask(held), key), WHY);
    const made = await store.read();
    await change(() => makeStatusAdded({ name: 'Ideas', means: 'backlog' }));
    await change(() => makeStatusAdded({ name: 'Aired', means: 'done' }));
    await change(() => makeTypeAdded());
    for (const { id } of USUAL_WORK.statuses) await change((held) => makeStatusRemoved(statusCalled(held, id)));
    for (const word of ['story', 'task', 'bug']) await change((held) => makeTypeRemoved(typeCalled(held, word)));
    await workspaces.change(first.id, makeWorkspaceChanging({}, { ...WHY, summary: 'Renamed' }));
    const beside = await workspaces.keepBeside(makeWorkspaceDraft(), 'beside');
    const { statuses, types } = await store.read();
    assert.deepEqual(
      [made, statuses.map(({ name }) => name), types.map(({ id, name }) => name ?? id)],
      [USUAL_KEPT, ['Ideas', 'Aired'], ['epic', 'Research', 'subtask']],
    );
    assert.deepEqual(await new DbWork(db, scopeFor(beside.id)).read(), USUAL_KEPT);
  });
});

test('a change takes as many queries beside one more entry as beside twenty, and the lists are read in one', async () => {
  await withWorkspace(async (db, _url, id) => {
    const { change } = await started(db, id);
    const read = (): Promise<number> => queriesOf(db, (counted) => new DbWork(counted, scopeFor(id)).read());
    const typed = (name: string): Promise<number> =>
      queriesOf(db, (counted) =>
        new DbWork(counted, scopeFor(id)).change((held, key) => {
          const statuses = held.statuses.map((status) => status.id);
          return workChanged(held, makeTypeAdded({ name, statuses }), key);
        }, WHY),
      );
    const one = [await read(), await typed('First')];
    for (let more = 0; more < 20; more += 1) await change(() => makeStatusAdded({ name: `More ${String(more)}` }));
    assert.deepEqual(
      [one, [await read(), await typed('Second')]],
      [
        [1, 9],
        [1, 9],
      ],
    );
  });
});
