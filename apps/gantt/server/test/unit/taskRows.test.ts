// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A line of a task's history and a comment as their rows give them back, one an agent made for a person too. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changeOf, commentOf } from '../../src/infrastructure/database/taskRows.ts';

/** The row of a title changed by pm-1, unless told otherwise. */
const makeLineRow = (over: Partial<Parameters<typeof changeOf>[0]> = {}): Parameters<typeof changeOf>[0] => ({
  ...{ task_id: 'task-1', field: 'title', was: 'Cart', becomes: 'Pay', was_means: null, becomes_means: null },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-03 14:05:00', comment: null },
  ...over,
});

/** The row of «Hi» said by pm-1, unless told otherwise. */
const makeCommentRow = (over: Partial<Parameters<typeof commentOf>[0]> = {}): Parameters<typeof commentOf>[0] => ({
  ...{ id: 'c-1', task_id: 'task-1', thread_id: null, said: 'Hi' },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-03 14:05:00' },
  ...over,
});

test('AC3: a line of a day, of a status and of any other field is told as it was kept', () => {
  const who = { by: 'pm-1', at: '2026-12-03T14:05', comment: null };
  const days = (['start', 'due'] as const).map((field) => makeLineRow({ field, was: null, becomes: '2026-12-20' }));
  const means = { was_means: 'todo', becomes_means: 'done' } as const;
  const status = makeLineRow({ field: 'status', was: 'To Do', becomes: 'Done', ...means });
  assert.deepEqual([...days, status, makeLineRow()].map(changeOf), [
    { field: 'start', from: null, to: '2026-12-20', ...who },
    { field: 'due', from: null, to: '2026-12-20', ...who },
    { field: 'status', from: 'To Do', to: 'Done', fromMeans: 'todo', toMeans: 'done', ...who },
    { field: 'title', from: 'Cart', to: 'Pay', ...who },
  ]);
});

test('AC3, AC4: a line and a comment an agent made for a person name both, one of the person’s own the person alone', () => {
  const lines = [makeLineRow({ agent: 'Agent' }), makeLineRow()].map(changeOf);
  const comments = [makeCommentRow({ agent: 'Agent', thread_id: 'c-0' }), makeCommentRow()].map(commentOf);
  assert.deepEqual(
    lines.map((line) => ['agent' in line, line.by, line.agent]),
    [
      [true, 'pm-1', 'Agent'],
      [false, 'pm-1', undefined],
    ],
  );
  assert.deepEqual(comments, [
    { id: 'c-1', at: '2026-12-03T14:05', by: 'pm-1', text: 'Hi', agent: 'Agent', to: 'c-0' },
    { id: 'c-1', at: '2026-12-03T14:05', by: 'pm-1', text: 'Hi' },
  ]);
});
