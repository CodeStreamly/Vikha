// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of the tasks kept in Vikha is told of each: everything done to it before, by which the days of its work
 * are counted, and nothing of another task.
 *
 * @remarks
 * The database is a script here, two tasks of «Harbor» of which the first was taken into work; the real one is in
 * `test/integration/taskDaysSaid.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { UnknownRow } from 'kysely';
import { test } from 'vitest';
import type { TasksHeld, TasksWritten } from '../../src/domain/ownTasks.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { makeMoved } from '../ownTasks.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeTaskRow } from '../taskRow.ts';

/** The row of a list's only entry, known by this word. */
const makeEntry = (id: string, more: UnknownRow): UnknownRow => ({
  ...{ id, key: `row-${id}`, position: 0 },
  ...{ name: null, isExample: false },
  ...more,
});

/** The row of the move of this task into work on 2 Dec 2026, by pm-1. */
const makeMoveRow = (task: string): UnknownRow => ({
  ...{ task_id: task, field: 'status', was: 'To Do', becomes: 'In Progress' },
  ...{ was_means: 'todo', becomes_means: 'progress' },
  ...{ by_person: 'pm-1', agent: null, at: '2026-12-02 10:00:00', comment: null },
});

/** What a statement is answered with by the words it has; nothing where it has none of them. */
function answered(text: string): UnknownRow[] {
  const [todo, task] = [makeEntry('todo', { means: 'todo' }), makeEntry('task', { level: 'task', statuses: null })];
  const ids = ['task-1', 'task-2'];
  const rows: readonly (readonly [words: string, rows: UnknownRow[]])[] = [
    ['AS statuses', [{ statuses: [todo], types: [task], priorities: [], choices: [] }]],
    ['FROM workspaces', [{ id: 'acme' }]],
    ['WITH kept AS', ids.map((id) => ({ id, version: '1' }))],
    ['from "tasks"', ids.map((id, at) => ({ ...makeTaskRow({ id }), placed: String(at) }))],
    ['from "task_keys"', ids.map((id) => ({ task_id: id, task_key: id.replace('task', 'HARB'), is_present: true }))],
    ['from "task_log"', [makeMoveRow('task-1')]],
  ];
  return rows.find(([words]) => text.includes(words))?.[1] ?? [];
}

test('a change is told everything done to a task before it, and nothing of another task', async () => {
  const told: ReturnType<TasksHeld['historyOf']>[] = [];
  const store = new DbTasks(scriptedDatabase(answered).db, scopeFor(randomUUID()));
  const change = ({ tasks, historyOf }: TasksHeld): TasksWritten => {
    told.push(...tasks.map(({ key }) => historyOf(key)));
    return { about: 'HARB-1', tasks: [], lines: [] };
  };
  await store.change(change, { address: 'acme', tracker: new Set() });
  assert.deepEqual(told, [[makeMoved('todo', 'progress', '2026-12-02T10:00')], []]);
});
