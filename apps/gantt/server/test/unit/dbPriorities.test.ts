// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the store of the priorities asks the database: read in the one statement of the lists, a change made in turn with
 * every other and written as a list whole, the tasks it moves with it.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/priorities.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  USUAL_PRIORITIES,
  type PriorityAsked,
  type PriorityChoice,
  type WorkPriority,
  type WorkType,
} from '@vikha/domain';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { PriorityChanging } from '../../src/application/ports.ts';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { prioritiesIn } from '../../src/domain/keptWork.ts';
import { NO_WORKSPACE, RefusedError } from '../../src/domain/recording.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { dropExampleWork } from '../../src/infrastructure/database/exampleWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import {
  makeChoice,
  makePriority,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityMoved,
  makePriorityRemoved,
  makeRanked,
} from '../priorities.ts';
import { scriptedDatabase, upToWhere } from '../scriptedDatabase.ts';
import { makeMoving, makeWorkType } from '../work.ts';

/** The workspace the lists are of. */
const ACME = randomUUID();

/** A priority as the database answers it: the id of its row, its own where it has no word; the example's own «Critical». */
function rowed({ id, ...entry }: WorkPriority): object {
  const isAdded = id === 'critical';
  return { id, ...entry, key: isAdded ? id : `row-${id}`, isFirst: id === 'normal', isExample: isAdded };
}

/** A project's choice as the database answers it, a row each. */
function chosen(project: string, { ids, first, notes }: PriorityChoice): object[] {
  return ids.map((id) => ({ project, id, isFirst: id === first, note: notes[id] ?? null }));
}

/** What «Harbor» chose. */
const CHOICE = makeChoice({ notes: { high: 'A client waits' } });

/** What else the database keeps: «Harbor»'s choice, what its tasks stand in, and the types, «own-type» the example's. */
interface Beside {
  readonly isKept?: boolean;
  readonly choice?: PriorityChoice;
  readonly stands?: UnknownRow[];
  readonly types?: readonly WorkType[];
}

/** The store over a database that keeps these priorities and what stands beside them, and what it was asked. */
function makeStore(
  priorities: readonly WorkPriority[] = makeRanked().priorities,
  { isKept = true, choice = CHOICE, stands = [], types = [] }: Beside = {},
) {
  const typed = types.map((type, position) => ({ ...type, key: type.id, position, isExample: type.id === 'own-type' }));
  const { db, asked } = scriptedDatabase((text) => {
    const choices = chosen('harbor', choice);
    if (text.includes('AS statuses'))
      return [{ statuses: [], types: typed, priorities: priorities.map(rowed), choices }];
    if (text.includes('from "projects"')) return [{ project: 'harbor', code: 'HARB' }];
    if (text.includes('from "tasks"')) return stands;
    return isKept && text.includes('FROM workspaces') ? [{ id: ACME }] : [];
  });
  const at = { db, scope: scopeFor(ACME) };
  return { store: new DbWork(db, at.scope), at, asked };
}

/** Who changes them, and why. */
const why = { by: 'pat', comment: 'agreed', moving: makeMoving() };

/** A statement by its start, with its values but the workspace. */
interface Written {
  readonly step: string;
  readonly values: readonly unknown[];
}

/** What is written of the priorities for this change: each statement by its start, with its values. */
async function written(change: PriorityChanging, { store, asked } = makeStore()): Promise<Written[]> {
  await store.rank(change, why);
  return asked
    .filter(({ text }) => /^(?:insert into|delete from|update) "?\w+_priorities/iu.test(text))
    .map(({ text, values }) => ({
      step: /^\w+(?: into| from)? "?\w+/iu.exec(text)?.[0] ?? text,
      values: values.filter((value) => value !== ACME),
    }));
}

test('#808 AC1: a workspace that keeps no priority is read with the three it starts with, and nothing is written', async () => {
  const { store, asked } = makeStore([]);
  const { priorities, priority } = await store.read();
  assert.deepEqual([{ priorities, priority }, asked.length], [USUAL_PRIORITIES, 1]);
});

test('#808 AC1, AC2: the priorities and what each project chose of them are read with the lists', async () => {
  const { priorities, priority, choices } = await makeStore().store.read();
  assert.deepEqual([{ priorities, priority }, [...choices]], [makeRanked(), [['harbor', CHOICE]]]);
});

test('#808 AC2: a project none of whose priorities is marked as a new task’s gives it the workspace’s', async () => {
  const work = await makeStore(undefined, { choice: makeChoice({ ids: ['high', 'normal'], first: '' }) }).store.read();
  assert.equal(work.choices.get('harbor')?.first, '');
  assert.equal(prioritiesIn(work, 'harbor').priority, 'normal');
});

test('#808 AC1: the first change of a workspace writes its whole list, a starting one by its word', async () => {
  const steps = await written((held) => prioritiesChanged(held, makePriorityAdded(), 'new'), makeStore([]));
  assert.deepEqual(
    steps.map(({ step }) => step),
    ['insert into "task_priorities'],
  );
  const values = steps[0]?.values ?? [];
  assert.deepEqual(
    [0, 1, 2, 3].map((at) => values.slice(at * 8 + 1, at * 8 + 8)),
    [
      [null, 'red', null, 0, 'high', false, false],
      [null, 'grey', null, 1, 'normal', true, false],
      [null, 'grey', null, 2, 'low', false, false],
      ['Later', 'blue', null, 3, null, false, false],
    ],
  );
  assert.equal(values.at(-8), 'new');
});

test('#808 AC4: a removed one goes before the rest is written, and from every project that chose it', async () => {
  const { was, ...asked } = makePriorityRemoved({ was: { id: 'high', name: null, color: 'red', note: null } });
  const steps = await written((held) => prioritiesChanged(held, { ...asked, was, to: 'critical' }, 'unused'));
  const told = steps.map(({ step, values }) => [step, values]);
  assert.deepEqual(told, [
    ['DELETE FROM task_priorities', [['row-high']]],
    [
      'insert into "task_priorities',
      [
        ...['row-normal', null, 'grey', null, 0, 'normal', true, false],
        ...['row-low', null, 'grey', null, 1, 'low', false, false],
        ...['critical', 'Critical', 'red', makePriority().note, 2, null, false, true],
      ],
    ],
    ['DELETE FROM project_priorities', [['harbor']]],
    ['insert into "project_priorities', ['harbor', 'low', true, null, 'harbor', 'critical', false, null]],
  ]);
});

test('#808 AC1: another one a new task gets is no longer the former one before it is the new one', async () => {
  const asked = makePriorityEdited(makePriority(), { first: true });
  const steps = await written((held) => prioritiesChanged(held, asked, 'unused'));
  assert.deepEqual(
    steps.map(({ step }) => step),
    ['UPDATE task_priorities', 'insert into "task_priorities'],
  );
});

test('#808 AC1: a first change that gives a new task another one only writes the list, no row being the first yet', async () => {
  const asked = makePriorityEdited(makePriority({ id: 'high', name: null, note: null }), { first: true });
  const steps = await written((held) => prioritiesChanged(held, asked, 'unused'), makeStore([]));
  assert.deepEqual(
    steps.map(({ step, values }) => [step, [0, 1, 2].map((at) => values[at * 8 + 6])]),
    [['insert into "task_priorities', [true, false, false]]],
  );
});

test('#808: what the example adds is marked as its own until a person changes it, its place being no change of it', async () => {
  const marked = async (asked: PriorityAsked, isExample: boolean): Promise<unknown> => {
    const { store, asked: asks } = makeStore();
    await store.rank((held) => prioritiesChanged(held, asked, 'new'), { ...why, isExample });
    const { values = [] } = asks.find(({ text }) => text.startsWith('insert into "task_priorities')) ?? {};
    const rows = Array.from({ length: values.length / 9 }, (_, at) => values.slice(at * 9, at * 9 + 9));
    return rows.filter((row) => row.at(-1) === true).map(([id]) => id);
  };
  assert.deepEqual(
    [
      await marked(makePriorityAdded(), true),
      await marked(makePriorityAdded(), false),
      await marked(makePriorityMoved(['critical']), false),
      await marked(makePriorityEdited(makePriority(), { note: 'Ours' }), false),
    ],
    [['critical', 'new'], ['critical'], ['critical'], []],
  );
});

test('#808: with the example goes the priority it added, a type it added too, and nothing where it added none', async () => {
  const types = [makeWorkType({ id: 'task', name: null, statuses: null }), makeWorkType({ statuses: null })];
  const [there, both, away] = [makeStore(), makeStore(undefined, { types }), makeStore(USUAL_PRIORITIES.priorities)];
  await dropExampleWork(there.at);
  await dropExampleWork(both.at);
  await dropExampleWork(away.at);
  assert.deepEqual(
    [there, both, away].map(({ asked }) =>
      asked.flatMap(({ text, values }) => (/^delete from/iu.test(text) ? [[text.split(' ')[2], values[1]]] : [])),
    ),
    [
      [['"task_priorities"', ['critical']]],
      [
        ['"task_types"', ['own-type']],
        ['"task_priorities"', ['critical']],
      ],
      [],
    ],
  );
});

test('#808: the example’s priority that a task has stays, asked of the database with no task read', async () => {
  const droppedBy = async (...had: (string | null)[]): Promise<unknown[]> => {
    const stands = had.map((priority) => ({ task_type_id: 'a-type', task_status_id: 'a-status', priority }));
    const { at, asked } = makeStore(undefined, { stands });
    await dropExampleWork(at);
    return upToWhere(asked.slice(2));
  };
  const stood = 'select distinct "task_type_id", "task_status_id", "priority" from "tasks"';
  assert.deepEqual(await droppedBy('high', 'critical'), [[stood, [ACME]]]);
  assert.deepEqual(await droppedBy(null, 'high'), [
    [stood, [ACME]],
    ['DELETE FROM "task_priorities"', [ACME, ['critical']]],
  ]);
});

test('#808 AC1: what is written over a row is all that may change in it, never the word it is known by', async () => {
  const { store, asked } = makeStore();
  await store.rank((held) => prioritiesChanged(held, makePriorityMoved(['low']), 'unused'), why);
  assert.deepEqual(
    asked.flatMap(({ text }) => / on conflict .+$/u.exec(text) ?? []),
    [
      ' on conflict ("id") do update set "position" = "excluded"."position", "name" = "excluded"."name", "color" = "excluded"."color", "note" = "excluded"."note", "is_first" = "excluded"."is_first", "is_example" = "excluded"."is_example", "updated_at" = now()',
    ],
  );
});

test('#808 AC2: a change is told which projects are kept in Vikha, read once nobody else can change the lists', async () => {
  const { store, asked } = makeStore();
  const told: string[][] = [];
  await store.rank((held) => {
    told.push([...held.projects]);
    return prioritiesChanged(held, makePriorityMoved(['high']), 'unused');
  }, why);
  const steps = asked.flatMap(({ text }) => /pg_advisory_xact_lock|from "projects"/u.exec(text)?.[0] ?? []);
  assert.deepEqual([told, steps], [[['harbor']], ['pg_advisory_xact_lock', 'from "projects"']]);
});

test('#808 AC5: a change that makes no difference writes nothing, and one in no workspace is refused', async () => {
  const same: PriorityChanging = (held) => prioritiesChanged(held, makePriorityMoved(['high']), 'unused');
  assert.deepEqual(await written(same), []);
  const none = makeStore([], { isKept: false });
  await assert.rejects(none.store.rank(same, why), new RefusedError(NO_WORKSPACE));
});
