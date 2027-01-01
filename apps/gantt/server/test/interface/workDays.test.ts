// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The days a task's work began and closed over HTTP and over MCP: told on every item of the plan, said by a person or by
 * their agent, refused with the field and the kind, and by the rights the other fields are changed by.
 *
 * @remarks
 * It is 3 Dec 2026, 20:15; Dana is «dev-1» of the plan, and «Harbor» is kept in Vikha.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { DanasClient } from '../grantPeople.ts';
import { makeTaskAdding, makeTaskChanging, PLAN_ALONE } from '../ownTasks.ts';
import { opened, saved, sent, tasking } from '../tasking.ts';
import { makeSigned } from '../taskingAgent.ts';
import { callerOf } from '../workingAgent.ts';

/** What a line of a history of 3 Dec 2026 says of Dana, for this reason. */
const makeLineOf = (comment: string | null = null) => ({ by: 'dev-1', at: '2026-12-03T20:15', comment });

/** The days of its work that a plan's items are asked for. */
const DAYS = z.object({ key: z.string(), began: z.string().nullable(), closed: z.string().nullable() });

/** Dana's client over «Harbor» with one task, made finished with nothing said of its beginning. */
async function withFinished(): Promise<DanasClient> {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding({ state: 'done' }));
  return dana;
}

/** What the tool answers Dana's agent, signed as it is to be. */
const asked = (dana: DanasClient, name: string, args: object): Promise<readonly [boolean, unknown]> =>
  callerOf(dana)(name, { ...makeSigned(name), ...args });

test('AC2: the page is told the day of every item, one taken today and one not begun among them', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding());
  await saved(dana, '', makeTaskAdding());
  await saved(dana, '/HARB-2', makeTaskChanging({ state: 'todo' }, { state: 'progress' }));
  const items = [await opened(dana, 'HARB-1'), await opened(dana, 'HARB-2')].map((item) => DAYS.parse(item));
  assert.deepEqual(items, [
    { key: 'HARB-1', began: null, closed: null },
    { key: 'HARB-2', began: '2026-12-03', closed: null },
  ]);
});

test('AC2: an agent reads the day of a task by read_task and of every item by read_plan', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding({ state: 'review' }));
  const [, one] = await asked(dana, 'read_task', { task: 'HARB-1' });
  const [, all] = await callerOf(dana)('read_plan', {});
  const plan = z.object({ plan: z.object({ items: z.array(DAYS) }) }).parse(all);
  const task = { key: 'HARB-1', began: '2026-12-03', closed: null };
  assert.deepEqual(DAYS.parse(z.object({ task: z.unknown() }).parse(one).task), task);
  assert.deepEqual(
    plan.plan.items.find(({ key }) => key === 'HARB-1'),
    task,
  );
});

test('AC3: the page says both days of a finished task, and null gives them back, each a line of its history', async () => {
  const dana = await withFinished();
  const [days, none] = [
    { began: '2026-10-05', closed: '2026-10-09' },
    { began: null, closed: null },
  ];
  const said = await saved(dana, '/HARB-1', makeTaskChanging({ began: null, closed: '2026-12-03' }, days, 'agreed'));
  const back = await saved(dana, '/HARB-1', makeTaskChanging(days, none));
  assert.deepEqual([said['began'], said['closed']], ['2026-10-05', '2026-10-09']);
  assert.deepEqual([back['began'], back['closed']], [null, '2026-12-03']);
  assert.deepEqual(back['history'], [
    { field: 'began', from: null, to: '2026-10-05', ...makeLineOf('agreed') },
    { field: 'closed', from: '2026-12-03', to: '2026-10-09', ...makeLineOf('agreed') },
    { field: 'began', from: '2026-10-05', to: null, ...makeLineOf() },
    { field: 'closed', from: '2026-10-09', to: '2026-12-03', ...makeLineOf() },
  ]);
  assert.deepEqual(await opened(dana, 'HARB-1'), back);
});

test('AC3: an agent says both days as it finishes a task, signed as its own', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding());
  const days = { began: '2026-10-05', closed: '2026-10-09' };
  const [isError, answer] = await asked(dana, 'change_task', { task: 'harb-1', status: 'Done', ...days });
  const { task } = z.object({ task: z.looseObject({ history: z.array(z.unknown()) }) }).parse(answer);
  assert.deepEqual([isError, task['began'], task['closed']], [false, '2026-10-05', '2026-10-09']);
  assert.deepEqual(task.history.slice(1), [
    { field: 'began', from: null, to: '2026-10-05', ...makeLineOf('agreed'), agent: 'Agent' },
    { field: 'closed', from: null, to: '2026-10-09', ...makeLineOf('agreed'), agent: 'Agent' },
  ]);
});

test('AC3: a day that cannot be is refused to the page by its field and its kind, and to an agent in words', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding());
  const error = 'The task is still open: finish or cancel it first, then say the day it closed';
  const change = makeTaskChanging({ closed: null }, { closed: '2026-12-01' });
  assert.deepEqual(await sent(dana, '/HARB-1', change), [422, { error, field: 'closed', kind: 'open' }]);
  const told = await asked(dana, 'change_task', { task: 'HARB-1', closed: '2026-12-01' });
  assert.deepEqual(told, [true, `closed: ${error}`]);
  assert.deepEqual((await opened(dana, 'HARB-1'))?.['history'], []);
});

test('AC3: a day is changed over the one it was read as, else the task is answered as it is now', async () => {
  const dana = await withFinished();
  const change = makeTaskChanging({ closed: '2026-12-01' }, { closed: '2026-10-09' });
  const [status, answer] = await sent(dana, '/HARB-1', change);
  assert.deepEqual([status, answer], [409, { ...z.looseObject({}).parse(answer), task: await opened(dana, 'HARB-1') }]);
});

test('AC3: one who may change the plan and not the tasks says no day of a task, and says one of a milestone', async () => {
  const dana = await withFinished();
  await saved(dana, '', makeTaskAdding({ kind: 'epic', state: 'done' }));
  await dana.setDana({ role: 'member', access: PLAN_ALONE });
  const change = makeTaskChanging({ began: null }, { began: '2026-10-05' });
  const [task, milestone] = [await sent(dana, '/HARB-1', change), await sent(dana, '/HARB-2', change)];
  assert.deepEqual([task[0], milestone[0]], [403, 200]);
  assert.equal((await opened(dana, 'HARB-1'))?.['began'], null);
});
