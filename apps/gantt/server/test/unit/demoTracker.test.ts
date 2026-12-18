// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo's invented tracker: the studio's tasks dated from the day the demo was made (here Friday 2026-12-18), the
 * hours logged on its subtasks' working days, its marks, and its projects ranked.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { demoTasks, DemoTracker, studioTasks } from '../../src/infrastructure/demo/tracker.ts';

const MADE = '2026-12-18';

/** The task with this key, made on MADE. */
function taskOf(key: string): ReturnType<typeof demoTasks>[number] | undefined {
  return demoTasks(MADE).find((task) => task.item.key === key);
}

test('a task is dated from the day the demo was made, and its moved due day is in its history', () => {
  const item = taskOf('DEMO-9')?.item;
  assert.deepEqual(
    [item?.start, item?.due, item?.status, item?.cat, item?.created, item?.closed, item?.history],
    [
      '2026-12-08',
      '2026-12-24',
      'In Progress',
      'progress',
      '2026-12-01',
      null,
      [{ field: 'due', from: '2026-12-20', to: '2026-12-24', by: 'acct-pm', at: '2026-12-16' }],
    ],
  );
});

test("a subtask's spent hours are logged evenly on its working days, the weekend skipped", () => {
  const logged = taskOf('DEMO-8')?.logged;
  const days = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'];
  assert.deepEqual(
    logged,
    days.map((date) => ({ person: 'acct-nadia', date, seconds: 7200 })),
  );
});

test('hours that do not split evenly put the rest on the first day, and only days before the demo are logged', () => {
  const logged = taskOf('DEMO-44')?.logged ?? [];
  assert.deepEqual(
    [logged.length, logged[0]?.date, logged[0]?.seconds, logged[1]?.seconds, logged.at(-1)?.date],
    [19, '2026-11-23', 3420, 3410, '2026-12-17'],
  );
});

test('a subtask nobody worked on yet, and a task with no estimate, log nothing', () => {
  assert.deepEqual([taskOf('DEMO-11')?.logged, taskOf('DEMO-6')?.logged], [[], []]);
});

test('a done task closed on its due day; a blocked one says since when and why, and what it blocks', () => {
  const [done, blocked] = [taskOf('DEMO-6')?.item, taskOf('DEMO-14')?.item];
  assert.deepEqual(
    [done?.closed, done?.cat, blocked?.blockedSince, blocked?.blockedNote, blocked?.blocks],
    [
      '2026-12-15',
      'done',
      '2026-12-17',
      "Waiting for the keys of Acme's payment provider; asked their IT on Monday.",
      ['DEMO-16'],
    ],
  );
});

test('an invoice task is marked, a level-of-effort epic too, and a subtask carries its estimate and hours', () => {
  const [invoice, support, subtask] = [taskOf('DEMO-17'), taskOf('DEMO-32'), taskOf('DEMO-13')];
  assert.deepEqual(
    [
      invoice?.item.labels,
      invoice?.item.invoice,
      support?.item.loe,
      subtask?.item.estimate,
      subtask?.item.spent,
      subtask?.project,
    ],
    [['invoice'], true, true, 24, 22, null],
  );
});

test('an epic that is not level of effort, a task that sends no invoice, and a task with no links carry no marks', () => {
  const [epic, task, story] = [taskOf('DEMO-29')?.item, taskOf('DEMO-16')?.item, taskOf('DEMO-2')?.item];
  assert.deepEqual(
    [epic?.loe, task?.invoice, story?.blocks, story?.labels, story?.blockedSince],
    [undefined, undefined, [], [], undefined],
  );
});

test('a task names its assignee by id, so the team gives the name; an unassigned one names nobody', () => {
  assert.deepEqual(taskOf('DEMO-2')?.people, [{ id: 'acct-lee', name: 'acct-lee' }]);
});

test("every task has a unique key, every subtask's parent is a task, and every other task names its project", () => {
  const rows = studioTasks().tasks;
  const keys = rows.map((row) => row.key);
  const orphans = rows.filter((row) => row.parent !== null && !keys.includes(row.parent));
  const homeless = rows.filter((row) => row.type !== 'subtask' && row.project === null);
  assert.deepEqual([new Set(keys).size, keys.length, orphans, homeless], [62, 62, [], []]);
});

test('the tracker pulls nothing, answers the tasks, says it was read now and ranks the website first', async () => {
  const tracker = new DemoTracker(MADE, () => '2026-12-20T09:30');
  await tracker.pull();
  assert.deepEqual(
    [(await tracker.tasks()).length, await tracker.pulledAt(), await tracker.read()],
    [62, '2026-12-20T09:30', { 'Acme — Website': 10, 'Lumen Works — Mobile app': 8, 'Northwind — Data platform': 6 }],
  );
});
