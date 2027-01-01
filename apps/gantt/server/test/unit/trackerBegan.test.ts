// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the work of a tracker's task began, as its history tells it: what it was made as and its moves, each status by
 * what the workspace's match says it means.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Beginning } from '../../src/domain/tasks.ts';
import type { RawFields, RawHistory } from '../../src/infrastructure/atlassian/raw.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import { makeChange, makeFields } from '../factories.ts';

/** A change of the status on this day. */
function moved(day: string, fromString: string, toString: string): RawHistory {
  return { created: `${day}T09:00:00.000+0200`, items: [makeChange({ fromString, toString })] };
}

/** How the work began on a task made on 1 Dec 2026 that stands in this status now, on a site of this match. */
function beginningOf(status: RawFields['status'], histories: RawHistory[], statuses = USUAL_SHAPE.statuses): Beginning {
  const fields = makeFields({ status, created: '2026-12-01T08:00:00.000+0200' });
  return taskOf({ key: 'AC-1', fields, changelog: { histories } }, { ...USUAL_SHAPE, statuses }).beginning;
}

/** A status Jira calls this, of this category. */
function makeStatus(name: string, key = 'indeterminate'): RawFields['status'] {
  return { name, statusCategory: { key } };
}

test('AC2: a tracker’s task was made as what it first left, and each change of its status is a move, the oldest first', () => {
  const histories = [
    moved('2026-12-08', 'In Progress', 'Blocked'),
    moved('2026-12-04', 'To Do', 'In Progress'),
    { created: '2026-12-05T09:00:00.000+0200', items: [makeChange({ field: 'priority', toString: 'High' })] },
  ];
  assert.deepEqual(beginningOf(makeStatus('Blocked'), histories), {
    made: '2026-12-01',
    madeAs: 'todo',
    moves: [
      { on: '2026-12-04', from: 'todo', to: 'progress' },
      { on: '2026-12-08', from: 'progress', to: 'blocked' },
    ],
    said: null,
  });
});

/** What a task that never moved stands in, what it was made as, and the category of the status. */
const STANDING = [
  ['To Do', 'todo', 'new'],
  ['In Progress', 'progress', 'indeterminate'],
  ['Ready For QA', 'review', 'indeterminate'],
  ['Blocked', 'blocked', 'indeterminate'],
  ['Done', 'done', 'done'],
  ['Cancelled', 'canceled', 'done'],
  ['Crafting', 'progress', 'indeterminate'],
  ['Asked', 'todo', 'new'],
] as const;

test.each(STANDING)('AC2: a task that never moved and stands in «%s» was made as %s', (name, means, category) => {
  assert.equal(beginningOf(makeStatus(name, category), []).madeAs, means);
});

test('AC2: a status the site calls its own way means what the workspace’s match says, not what its name does', () => {
  const statuses = { Queue: 'To Do', Crafting: 'In Progress', Done: 'Blocked' } as const;
  const histories = [moved('2026-12-03', 'Queue', 'Done'), moved('2026-12-06', 'Done', 'Crafting')];
  assert.deepEqual(beginningOf(makeStatus('Crafting'), histories, statuses).moves, [
    { on: '2026-12-03', from: 'todo', to: 'blocked' },
    { on: '2026-12-06', from: 'blocked', to: 'progress' },
  ]);
});

test('AC2: where the site’s list was not read, a status nothing matches is known as work while the task stands in it', () => {
  const histories = [moved('2026-12-03', 'Queue', 'Crafting'), moved('2026-12-06', 'Crafting', 'Polishing')];
  assert.deepEqual(beginningOf(makeStatus('Polishing'), histories).moves, [
    { on: '2026-12-03', from: 'todo', to: 'todo' },
    { on: '2026-12-06', from: 'todo', to: 'progress' },
  ]);
});

test('AC2: where the site’s list was not read, the status a task came back to meant then what it means now', () => {
  const histories = [
    moved('2026-12-03', 'To Do', 'Crafting'),
    moved('2026-12-05', 'Crafting', 'To Do'),
    moved('2026-12-08', 'To Do', 'Crafting'),
  ];
  assert.deepEqual(
    beginningOf(makeStatus('Crafting'), histories).moves.map(({ to }) => to),
    ['progress', 'todo', 'progress'],
  );
});

test('AC2: a change with no day or no names, and a task with no day it was made, tell only what they say', () => {
  const nameless = { created: '2026-12-04T09:00:00.000+0200', items: [{ field: 'status', toString: undefined }] };
  const dayless = { items: [makeChange({ fromString: 'To Do', toString: 'Done' })] };
  const task = taskOf({ key: 'AC-1', changelog: { histories: [nameless, dayless] } });
  assert.deepEqual(task.beginning, {
    made: null,
    madeAs: 'todo',
    moves: [{ on: '2026-12-04', from: 'todo', to: 'todo' }],
    said: null,
  });
});
