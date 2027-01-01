// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The defaults of the priorities' test data written out, and an override that changes only its field. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  makeKept,
  makeLevels,
  makePrioritiesHeld,
  makePriority,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityGiven,
  makePriorityMoved,
  makePriorityRemoved,
  makeTasksOf,
} from '../priorities.ts';

test('the lists held are the usual ones with «Critical» last and no project that chose', () => {
  const { statuses, types, priorities, priority, choices } = makeKept();
  assert.deepEqual(
    [statuses.length, types.length, priorities.map(({ id }) => id), priority, [...choices]],
    [6, 5, ['high', 'normal', 'low', 'critical'], 'normal', []],
  );
  assert.equal(makeKept({ priority: 'low' }).priority, 'low');
});

test('a change is made to the tasks given, each of its priority', () => {
  const held = makePrioritiesHeld(makeTasksOf('high', 'low'), { priority: 'low' });
  assert.deepEqual(
    [held.tasks.map(({ key, draft }) => [key, draft.project, draft.priority]), held.work.priority],
    [
      [
        ['ACME-1', 'harbor', 'high'],
        ['ACME-2', 'harbor', 'low'],
      ],
      'low',
    ],
  );
});

test('the priorities of a number are named by it, over «Harbor» alone', () => {
  const { priorities, priority } = makeLevels(3);
  assert.deepEqual(
    [priorities.map(({ id, name }) => [id, name]), priority, [...makePrioritiesHeld().projects]],
    [
      [
        ['level-1', 'Level 1'],
        ['level-2', 'Level 2'],
        ['level-3', 'Level 3'],
      ],
      'level-1',
      ['harbor'],
    ],
  );
});

test('each act says what the page sends of it', () => {
  const { id, ...rest } = makePriority();
  assert.deepEqual(
    [makePriorityAdded(), makePriorityEdited(makePriority(), { color: 'blue' }), makePriorityMoved(['low'])],
    [
      { action: 'priority.add', entry: { name: 'Later', color: 'blue', note: null } },
      { action: 'priority.edit', was: { id, ...rest }, entry: { ...rest, color: 'blue' } },
      { action: 'priority.move', order: ['low'], seen: ['high', 'normal', 'low', 'critical'] },
    ],
  );
  assert.deepEqual(
    [makePriorityRemoved(), makePriorityGiven()],
    [
      { action: 'priority.remove', was: makePriority(), to: 'high', n: 0 },
      { action: 'priority.give', seen: null, priorities: null, moves: [] },
    ],
  );
});
