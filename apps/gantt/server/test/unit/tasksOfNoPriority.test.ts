// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept before a workspace had priorities of its own, whose rows name none: each was shown with the one a new
 * task got, and keeps it when a new task gets another from now on, with nothing told of it in its history.
 *
 * @remarks
 * The database is a script here, a workspace and two tasks as 0.24.1 left them: «Checkout» of no priority and «Delivery»
 * of `high`, both of «Harbor». The real one is in `test/integration/priorities.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { USUAL_PRIORITIES, type WorkPriority } from '@vikha/domain';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { PriorityChanging } from '../../src/application/ports.ts';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import {
  makeChoice,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityGiven,
  makePriorityMoved,
  makePriorityRemoved,
} from '../priorities.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeTaskRow } from '../taskRow.ts';
import { makeMoving } from '../work.ts';

/** An entry of a list as the database answers it, known by this word. */
const listed = (id: string): UnknownRow => ({ id, key: `row-${id}`, ...{ position: 0, name: null, isExample: false } });

/** The lists of a workspace that changed none of its priorities. */
const LISTS = {
  statuses: [{ ...listed('todo'), means: 'todo' }],
  types: [
    { ...listed('task'), level: 'task', statuses: null },
    { ...listed('epic'), level: 'over', statuses: null },
  ],
  ...{ priorities: [], choices: [] },
};

/** What a statement with these words is answered with; nothing for any other. */
const ANSWERS: readonly (readonly [words: string, rows: UnknownRow[]])[] = [
  ['AS statuses', [LISTS]],
  ['from "projects"', [{ project: 'harbor', code: 'HARB' }]],
  ['FROM workspaces', [{ id: 'acme' }]],
  ['WITH kept AS', ['task-1', 'task-2'].map((id) => ({ id, version: '1' }))],
  [
    'from "tasks"',
    [
      { ...makeTaskRow(), placed: '1' },
      { ...makeTaskRow({ id: 'task-2', title: 'Delivery', priority: 'high' }), placed: '2' },
    ],
  ],
  ['from "task_keys"', ['1', '2'].map((n) => ({ task_id: `task-${n}`, task_key: `HARB-${n}`, is_present: true }))],
];

/** What the change writes of the tasks: who keeps the former priority and which, and how many lines their histories get. */
async function kept(change: PriorityChanging): Promise<{ readonly former: unknown[]; readonly lines: number }> {
  const { db, asked } = scriptedDatabase((text) => ANSWERS.find(([words]) => text.includes(words))?.[1] ?? []);
  const acme = randomUUID();
  await new DbWork(db, scopeFor(acme)).rank(change, { by: 'pat', comment: 'agreed', moving: makeMoving() });
  const former = asked.filter(({ text }) => text.startsWith('UPDATE tasks SET priority = former.priority'));
  assert.ok(former.every(({ text }) => text.includes('AND tasks.priority IS NULL')));
  return {
    former: former.map(({ values }) => values.filter((value) => value !== acme)),
    lines: asked.filter(({ text }) => text.startsWith('insert into "task_log"')).length,
  };
}

/** The starting priority known by this word. */
const starting = (word: string): WorkPriority =>
  USUAL_PRIORITIES.priorities.find(({ id }) => id === word) ?? assert.fail(`no priority ${word}`);

/** The tasks of «Harbor» on the level of a task that name none keep `normal`. */
const KEPT = { former: [[['harbor'], ['normal'], ['row-task']]], lines: 0 };

test.each<readonly [string, PriorityChanging]>([
  [
    'another one is made the first',
    (held) => prioritiesChanged(held, makePriorityEdited(starting('high'), { first: true }), 'new'),
  ],
  ['one is added as the first', (held) => prioritiesChanged(held, makePriorityAdded({ first: true }), 'new')],
  [
    'their project is given another first',
    (held) => {
      const priorities = makeChoice({ ids: ['high', 'normal', 'low'], first: 'high' });
      return choiceGiven(held, makePriorityGiven({ priorities }), { id: 'harbor', name: 'Harbor', isSeen: () => true });
    },
  ],
])('AC4: a task of no priority keeps the former first one when %s', async (_, change) => {
  assert.deepEqual(await kept(change), KEPT);
});

test('a change that leaves a new task its priority writes nothing of the tasks', async () => {
  const moved = makePriorityMoved(['low'], { seen: ['high', 'normal', 'low'] });
  assert.deepEqual(await kept((held) => prioritiesChanged(held, moved, 'new')), { former: [], lines: 0 });
});

test('AC4: a task of no priority is one of those the first one is removed from, and gets what they get, with a line', async () => {
  const gone = makePriorityRemoved({ was: starting('normal'), to: 'low', n: 1 });
  assert.deepEqual(await kept((held) => prioritiesChanged(held, gone, 'new')), { former: [], lines: 1 });
});
