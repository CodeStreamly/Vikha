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
import { test } from 'vitest';
import type { TasksHeld, TasksWritten } from '../../src/domain/ownTasks.ts';
import { makeMoved } from '../ownTasks.ts';
import { AT_ACME, makeMoveRow, scriptedTasks } from '../scriptedTasks.ts';

test('a change is told everything done to a task before it, and nothing of another task', async () => {
  const told: ReturnType<TasksHeld['historyOf']>[] = [];
  const change = ({ tasks, historyOf }: TasksHeld): TasksWritten => {
    told.push(...tasks.map(({ key }) => historyOf(key)));
    return { about: 'HARB-1', tasks: [], lines: [] };
  };
  await scriptedTasks({ lines: [makeMoveRow()] }).store.change(change, AT_ACME);
  assert.deepEqual(told, [[makeMoved('todo', 'progress', '2026-12-02T10:00')], []]);
});
