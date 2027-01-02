// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task as its row gives it back, one saved before tasks had a priority too, and a line of its history and a comment, one
 * an agent made for a person too.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, type TaskDraft } from '@vikha/domain';
import { test } from 'vitest';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import {
  changedColumns,
  changeOf,
  commentOf,
  knownBy,
  rowOf,
  taskOf,
} from '../../src/infrastructure/database/taskRows.ts';
import { makeChangeMade, makeOwnTask, NOW } from '../ownTasks.ts';
import { makeTaskPlace, makeTaskRow } from '../taskRow.ts';
import { makeChoice } from '../priorities.ts';

/** The row of a title changed by pm-1, unless told otherwise. */
const makeLineRow = (over: Partial<Parameters<typeof changeOf>[0]> = {}): Parameters<typeof changeOf>[0] => ({
  ...{ task_id: 'task-1', field: 'title', was: 'Cart', becomes: 'Pay', was_means: null, becomes_means: null },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-03 14:05:00', comment: null },
  ...{ link_id: null, link_kind: null, link_name: null, link_side: null, stood: null },
  ...over,
});

/** The row of «Hi» said by pm-1, unless told otherwise. */
const makeCommentRow = (over: Partial<Parameters<typeof commentOf>[0]> = {}): Parameters<typeof commentOf>[0] => ({
  ...{ id: 'c-1', task_id: 'task-1', thread_id: null, said: 'Hi' },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-03 14:05:00' },
  ...over,
});

/** The lists every workspace starts with, the row of each entry under its own id with «row-» before it. */
const known = knownBy({
  work: { ...USUAL_KEPT, choices: new Map([['pier', makeChoice()]]) },
  rows: {
    statuses: USUAL_WORK.statuses.map((one, position) => ({
      ...one,
      key: `row-${one.id}`,
      position,
      isExample: false,
    })),
    types: USUAL_WORK.types.map((one, position) => ({
      ...{ ...one, statuses: one.statuses === null ? null : [...one.statuses] },
      ...{ key: `row-${one.id}`, position, isExample: false },
    })),
  },
});

/** The task in this row. */
function taskIn(over: Parameters<typeof makeTaskRow>[0]): OwnTask {
  const keys = {
    keyOf: new Map([['task-1', 'ACME-1']]),
    formerOf: new Map<string, string[]>(),
  };
  return taskOf(makeTaskRow(over), keys, known);
}

/** The form of the task in this row. */
const draftIn = (over: Parameters<typeof makeTaskRow>[0]): TaskDraft => taskIn(over).draft;

test('AC2: a task an agent made for a person names both, one of the person’s own the person alone', () => {
  const made = { by: 'pm-1', at: '2026-12-01T09:00', comment: null };
  const [own, agents] = [makeOwnTask('ACME-1'), makeOwnTask('ACME-1', {}, { made: { ...made, agent: 'Agent' } })];
  assert.deepEqual(
    [own, agents].map((task) => rowOf(task, makeTaskPlace(), NOW).made_agent),
    [null, 'Agent'],
  );
  assert.deepEqual([taskIn({}).made, taskIn({ made_agent: 'Agent' }).made], [made, { ...made, agent: 'Agent' }]);
});

test('#492 AC1, AC2: a priority and labels are written as they are, and read back so', () => {
  const marks = { priority: 'high', labels: ['Launch', 'Site'] };
  const row = rowOf(makeOwnTask('ACME-1', marks), makeTaskPlace(), NOW);
  const { priority, labels } = draftIn(marks);
  assert.deepEqual(
    [
      { priority: row.priority, labels: row.labels },
      { priority, labels },
    ],
    [marks, marks],
  );
});

test('#492 AC1: a task saved with no priority is of the usual one, and of none where its type has none', () => {
  const kinds = ['epic', 'story', 'task', 'bug', 'subtask'];
  assert.deepEqual(
    kinds.map((kind) => draftIn({ task_type_id: `row-${kind}` }).priority),
    [null, 'normal', 'normal', 'normal', null],
  );
});

test('#808 AC1, AC2: a task nobody chose a priority for has the one a new task of its project gets', () => {
  const rows = [
    { project: 'pier' },
    { project: 'pier', priority: 'high' },
    { project: 'pier', task_type_id: 'row-epic' },
  ];
  assert.deepEqual(
    rows.map((over) => draftIn(over).priority),
    ['low', 'high', null],
  );
});

test('#492 AC4: a change writes over the priority and the labels too', () => {
  const columns = Object.keys(changedColumns());
  assert.deepEqual(
    ['priority', 'labels'].map((name) => columns.includes(name)),
    [true, true],
  );
});

test('AC3: the day a person said its work began is written as it is, read back so, and written over by a change', () => {
  const said = makeOwnTask('ACME-1', {}, { beganSaid: '2026-10-05' });
  assert.deepEqual(
    [said, makeOwnTask('ACME-1')].map((task) => rowOf(task, makeTaskPlace(), NOW).began_on),
    ['2026-10-05', null],
  );
  assert.deepEqual([taskIn({ began_on: '2026-10-05' }).beganSaid, taskIn({}).beganSaid], ['2026-10-05', null]);
  assert.equal(Object.keys(changedColumns()).includes('began_on'), true);
});

test('AC3: a line of a day of the work is told as it was kept', () => {
  const row = makeLineRow({ was: null, becomes: '2026-10-05' });
  const line = { from: null, to: '2026-10-05', ...makeChangeMade({ at: '2026-12-03T14:05' }) };
  assert.deepEqual(changeOf({ ...row, field: 'began' }), { field: 'began', ...line });
  assert.deepEqual(changeOf({ ...row, field: 'closed' }), { field: 'closed', ...line });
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
