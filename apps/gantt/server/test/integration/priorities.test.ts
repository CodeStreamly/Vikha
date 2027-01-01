// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's own priorities on a real PostgreSQL: nothing kept until the first change, the list and a project's
 * choice kept with the tasks they move in one step, and a refusal keeping nothing.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, type PriorityAsked, type PriorityGiving } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { PriorityChanging } from '../../src/application/ports.ts';
import { KEEPING, prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { USUAL_KEPT, type KeptWork } from '../../src/domain/keptWork.ts';
import { ListChangedError } from '../../src/domain/conflict.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import type { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeEmail } from '../factories.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import {
  makeChoice,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityGiven,
  makePriorityRemoved,
} from '../priorities.ts';
import { makeMoving } from '../work.ts';
import { COPY_WORKSPACE, queriesOf, withWorkspace } from './databases.ts';
import { harborIn, made, multiplied } from './savedTasks.ts';

/** Who changes the priorities, and why. */
const WHY = { by: makeEmail(), comment: 'agreed', moving: makeMoving() };

/** Changes the priorities as this asks, and gives «Harbor» its own. */
interface Ranking {
  readonly store: DbWork;
  readonly ask: (asked: PriorityAsked) => Promise<KeptWork>;
  readonly give: (asked: Partial<PriorityGiving>) => Promise<KeptWork>;
}

/** The priorities of the copy's workspace, changed through their store. */
function ranking(db: Kysely<Database>): Ranking {
  const store = new DbWork(db, COPY_WORKSPACE);
  const harbor = { id: 'harbor', name: 'Harbor', isSeen: () => true };
  return {
    store,
    ask: (asked) => store.rank((held, id) => prioritiesChanged(held, asked, id), WHY),
    give: (asked) => store.rank((held) => choiceGiven(held, makePriorityGiven(asked), harbor), WHY),
  };
}

/** How many rows the two tables of the priorities hold. */
async function rowsIn(db: Kysely<Database>): Promise<number[]> {
  const { rows } = await sql<{
    list: number;
    chosen: number;
  }>`SELECT (SELECT count(*)::int FROM task_priorities) AS list,
    (SELECT count(*)::int FROM project_priorities) AS chosen`.execute(db);
  return rows.flatMap(({ list, chosen }) => [list, chosen]);
}

/** «Harbor» in a workspace of its own, with one task of this priority. */
const withTask = (priority: string, use: (db: Kysely<Database>, tasks: DbTasks) => Promise<void>): Promise<void> =>
  withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await made(tasks, makeTaskAdding({ priority }));
    await use(db, tasks);
  });

/** Each task's priority, and what its history says of it. */
async function tasksOf(store: DbTasks): Promise<unknown[]> {
  const { tasks } = await store.all();
  return tasks
    .toSorted((one, other) => one.key.localeCompare(other.key))
    .map(({ draft, history }) => [draft.priority, history.map(({ from, to }) => [from, to])]);
}

test('#808 AC1: nothing is kept until the first change, which keeps the whole list under the ids tasks have', async () => {
  await withTask('high', async (db, tasks) => {
    const { store, ask } = ranking(db);
    const [before, rows] = [await store.read(), await rowsIn(db)];
    const after = await ask(makePriorityAdded({ note: 'Any day' }));
    const { id, ...later } = after.priorities.at(-1) ?? assert.fail('no priority');
    assert.deepEqual([before, rows, await rowsIn(db)], [USUAL_KEPT, [0, 0], [4, 0]]);
    assert.deepEqual([after.priorities.slice(0, 3), after.priority], [USUAL_PRIORITIES.priorities, 'normal']);
    assert.match(id, /^[0-9a-f-]{36}$/u);
    assert.deepEqual([later, await store.read()], [{ name: 'Later', color: 'blue', note: 'Any day' }, after]);
    assert.deepEqual(await tasksOf(tasks), [['high', []]]);
  });
});

test('#808 AC1: a priority is renamed, the places are swapped, and a name given up is taken by another', async () => {
  await withWorkspace(async (db) => {
    const { store, ask } = ranking(db);
    const [high, normal, low] = USUAL_PRIORITIES.priorities;
    assert.ok(high !== undefined && normal !== undefined && low !== undefined);
    await ask(makePriorityEdited(high, { name: 'Urgent' }));
    await ask({ action: 'priority.move', order: ['low', 'normal', 'high'], seen: ['high', 'normal', 'low'] });
    await ask(makePriorityRemoved({ was: { ...high, name: 'Urgent' }, to: 'low' }));
    await ask(makePriorityEdited(normal, { name: 'Urgent', first: true }));
    const { priorities, priority } = await store.read();
    assert.deepEqual([priorities, priority], [[low, { ...normal, name: 'Urgent' }], 'normal']);
  });
});

test('#808 AC4: the tasks of a priority removed get the one named, each with a line of what it was called', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    const { ask } = ranking(db);
    const added = (await ask(makePriorityAdded())).priorities.at(-1) ?? assert.fail('no priority');
    await made(tasks, makeTaskAdding({ priority: added.id }));
    await made(tasks, makeTaskAdding({ priority: 'low' }));
    const { priorities } = await ask(makePriorityRemoved({ was: added, to: 'high', n: 1 }));
    assert.deepEqual(priorities, USUAL_PRIORITIES.priorities);
    assert.deepEqual(await tasksOf(tasks), [
      ['high', [['Later', 'high']]],
      ['low', []],
    ]);
  });
});

test('#808 AC5: the tasks nobody chose a priority for keep the one they were shown with, and are told nothing', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await made(tasks);
    await sql`UPDATE tasks SET priority = NULL`.execute(db);
    const [high] = USUAL_PRIORITIES.priorities;
    assert.ok(high !== undefined);
    await ranking(db).ask(makePriorityEdited(high, { first: true }));
    const { rows } = await sql<{ priority: string }>`SELECT priority FROM tasks`.execute(db);
    assert.deepEqual([rows, await tasksOf(tasks)], [[{ priority: 'normal' }], [['normal', []]]]);
  });
});

test('#808 AC4, AC5: such a task keeps it under its project’s own first one too, and goes with the others when it is removed', async () => {
  await withWorkspace(async (db) => {
    const tasks = await harborIn(db);
    await made(tasks);
    const { ask, give } = ranking(db);
    const shown: unknown[] = [];
    const again = async (change: Promise<KeptWork>): Promise<void> => {
      await change;
      shown.push(await tasksOf(tasks));
      await sql`UPDATE tasks SET priority = NULL`.execute(db);
    };
    await sql`UPDATE tasks SET priority = NULL`.execute(db);
    const choice = makeChoice({ ids: ['high', 'normal', 'low'], first: 'high' });
    await again(give({ priorities: choice }));
    await again(give({ seen: choice, priorities: null }));
    const [, normal] = USUAL_PRIORITIES.priorities;
    assert.ok(normal !== undefined);
    await again(ask(makePriorityRemoved({ was: normal, to: 'low', n: 1 })));
    assert.deepEqual(shown, [[['normal', []]], [['high', []]], [['low', [['normal', 'low']]]]]);
  });
});

test('#808 AC2: a project is given its choice with its words, and all of them again keeps no row of it', async () => {
  await withTask('normal', async (db, tasks) => {
    const { store, give } = ranking(db);
    const choice = makeChoice({ notes: { high: 'A client waits' } });
    const given = await give({ priorities: choice, moves: [{ from: 'normal', to: 'low', n: 1 }] });
    assert.deepEqual([given, given.choices], [await store.read(), new Map([['harbor', choice]])]);
    assert.deepEqual([await tasksOf(tasks), await rowsIn(db)], [[['low', [['normal', 'low']]]], [0, 2]]);
    const again = await give({ seen: choice });
    assert.deepEqual([again, await rowsIn(db)], [USUAL_KEPT, [0, 0]]);
  });
});

test('#808 AC2: a change is told the projects kept in Vikha then, a deleted one no more', async () => {
  await withWorkspace(async (db) => {
    await harborIn(db);
    const { store } = ranking(db);
    const told: string[][] = [];
    const telling: PriorityChanging = ({ work, projects }) => {
      told.push([...projects]);
      return { work, gets: KEEPING, summary: null };
    };
    await store.rank(telling, WHY);
    await sql`DELETE FROM projects WHERE project = 'harbor'`.execute(db);
    await store.rank(telling, WHY);
    assert.deepEqual(told, [['harbor'], []]);
  });
});

test('#808 AC5: a change refused keeps nothing, and neither does one that changes nothing', async () => {
  await withTask('normal', async (db, tasks) => {
    const { give, ask } = ranking(db);
    const moves = [{ from: 'normal', to: 'low', n: 2 }];
    await assert.rejects(give({ priorities: makeChoice(), moves }), ListChangedError);
    await ask({ action: 'priority.move', order: ['high', 'normal', 'low'], seen: ['high', 'normal', 'low'] });
    const { rows } = await sql`SELECT summary FROM workspace_log`.execute(db);
    assert.deepEqual([rows, await rowsIn(db), await tasksOf(tasks)], [[], [0, 0], [['normal', []]]]);
  });
});

test('#808: a removal and a choice take as many queries over two tasks as over twenty', async () => {
  const counted = (many: number): Promise<number[]> =>
    withWorkspace(async (db) => {
      const tasks = await harborIn(db);
      await made(tasks);
      await multiplied(db, many);
      const { priorities } = await ranking(db).store.read();
      const was = priorities[1] ?? assert.fail('no priority');
      const moves = [{ from: 'normal', to: 'low', n: many }];
      return [
        await queriesOf(db, (over) => ranking(over).store.read()),
        await queriesOf(db, (over) => ranking(over).give({ priorities: makeChoice(), moves })),
        await queriesOf(db, (over) => ranking(over).ask(makePriorityRemoved({ was, to: 'low', n: 0 }))),
      ];
    });
  const [two, twenty] = [await counted(2), await counted(20)];
  assert.deepEqual(twenty, two);
  assert.equal(two[0], 1);
});
