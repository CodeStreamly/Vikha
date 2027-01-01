// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a status, a type or a priority read by an agent before it goes, a page of them with a mark of the reading,
 * and the removal that takes the mark in place of their keys, with an answer of its own for some (#821).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeTaskAdding } from '../ownTasks.ts';
import { ranked, rankedTasks, rankingAgent } from '../ranking.ts';
import { saved } from '../tasking.ts';
import { WHY, type Calling } from '../workingAgent.ts';

/** What a reading answers. */
const READING = z.looseObject({
  ...{ tasks: z.number(), page: z.number(), pages: z.number(), mark: z.string() },
  shown: z.array(z.looseObject({ key: z.string() })),
});

/** What the agent reads of the tasks that have this. */
async function having(call: Calling, asked: Readonly<Record<string, unknown>>): Promise<z.infer<typeof READING>> {
  const [isError, answer] = await call('read_tasks_having', asked);
  assert.equal(isError, false, String(answer));
  return READING.parse(answer);
}

/** The keys a reading shows. */
const keysOf = ({ shown }: z.infer<typeof READING>): string[] => shown.map(({ key }) => key);

test('#821 AC1: an agent reads which tasks have a priority: how many, whose, and of which project', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high', 'low');
  await saved(dana, '', makeTaskAdding({ project: 'pier', priority: 'high', assignee: 'dev-1' }));
  const [all, harbor] = [
    await having(call, { list: 'priorities', entry: 'High' }),
    await having(call, { list: 'priorities', entry: 'high', project: 'Harbor' }),
  ];
  assert.partialDeepStrictEqual(all, {
    ...{ entry: { id: 'high', name: null }, tasks: 2, tracked: 0, page: 1, pages: 1 },
    shown: [
      { key: 'HARB-1', title: 'Checkout', project: 'harbor', assignee: null, kind: 'task', state: 'todo' },
      { key: 'PIER-1', project: 'pier', assignee: 'dev-1', priority: 'high' },
    ],
  });
  assert.deepEqual([keysOf(harbor), harbor.mark === all.mark], [['HARB-1'], false]);
});

test('#821 AC1 AC5: the tasks a tracker keeps are counted apart, since no removal moves them', async () => {
  const { dana, call } = await rankingAgent();
  await saved(dana, '', makeTaskAdding({ kind: 'epic', parent: null }));
  const read = await having(call, { list: 'types', entry: 'epic' });
  assert.deepEqual([keysOf(read), read.tasks], [['HARB-1'], 1]);
  assert.ok(Number(read['tracked']) > 0);
});

test('#821 AC1: a long list is read a page at a time, under one mark', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, ...Array.from({ length: 101 }, () => 'low'));
  const [first, last, beyond] = [
    await having(call, { list: 'priorities', entry: 'low' }),
    await having(call, { list: 'priorities', entry: 'low', page: 2 }),
    await having(call, { list: 'priorities', entry: 'low', page: 3 }),
  ];
  assert.deepEqual(
    [first, last, beyond].map((read) => [read.tasks, read.page, read.pages, read.shown.length, read.mark]),
    [
      [101, 1, 2, 100, first.mark],
      [101, 2, 2, 1, first.mark],
      [101, 3, 2, 0, first.mark],
    ],
  );
});

test('#821 AC2 AC5: an agent removes a status by the mark of its reading, one task going its own way', async () => {
  const { dana, call } = await rankingAgent();
  for (const state of ['review', 'review']) await saved(dana, '', makeTaskAdding({ state }));
  const { mark } = await having(call, { list: 'statuses', entry: 'In Review' });
  const each = [{ task: 'HARB-2', to: 'Done' }];
  const [isError] = await call('remove_status', { status: 'review', to: 'In Progress', each, mark, ...WHY });
  assert.equal(isError, false);
  const [progress, done] = [
    await having(call, { list: 'statuses', entry: 'progress', project: 'harbor' }),
    await having(call, { list: 'statuses', entry: 'done', project: 'harbor' }),
  ];
  assert.deepEqual([keysOf(progress), keysOf(done)], [['HARB-1'], ['HARB-2']]);
});

test('#821 AC4: an agent removes a type with a status said for a task its new type has none for', async () => {
  const { dana, call } = await rankingAgent();
  await call('add_type', { name: 'Shoot', level: 'task', statuses: ['To Do', 'In Progress', 'Done'], ...WHY });
  for (const state of ['blocked', 'blocked']) await saved(dana, '', makeTaskAdding({ kind: 'bug', state }));
  const { mark } = await having(call, { list: 'types', entry: 'bug' });
  const each = [{ task: 'HARB-2', to: 'Shoot', status: 'To Do' }];
  const wrong = [{ task: 'HARB-2', to: 'Shoot', status: 'In Review' }];
  const refused = await call('remove_type', { type: 'bug', to: 'Shoot', each: wrong, mark, ...WHY });
  const [isError] = await call('remove_type', { type: 'bug', to: 'Shoot', each, mark, ...WHY });
  const words = /^No status of «Shoot» is called «In Review». There are: «To Do» /u;
  assert.deepEqual([refused[0], isError], [true, false]);
  assert.match(String(refused[1]), words);
  const { shown } = await having(call, { list: 'types', entry: 'Shoot' });
  assert.deepEqual(
    shown.map(({ key, state }) => [key, state]),
    [
      ['HARB-1', 'progress'],
      ['HARB-2', 'todo'],
    ],
  );
});

test('#821 AC2: an agent gives some tasks another priority, of the workspace’s and of a project’s alike', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'normal', 'normal', 'high', 'high');
  const normal = await having(call, { list: 'priorities', entry: 'normal', project: 'harbor' });
  const moves = [{ from: 'normal', to: 'low', each: [{ task: 'HARB-2', to: 'high' }], mark: normal.mark }];
  const chosen = await call('choose_priorities', { project: 'Harbor', priorities: ['high', 'low'], moves, ...WHY });
  const high = await having(call, { list: 'priorities', entry: 'high' });
  const each = [{ task: 'HARB-3', to: 'low' }];
  const removed = await call('remove_priority', { priority: 'high', to: 'low', each, mark: high.mark, ...WHY });
  assert.deepEqual([chosen[0], removed[0]], [false, false]);
  assert.deepEqual((await ranked(dana))['tasks'], {
    'HARB-1': 'low',
    'HARB-2': 'low',
    'HARB-3': 'low',
    'HARB-4': 'low',
  });
});

test('#821 AC6: a removal by a mark is refused once other tasks have the entry, and nothing is kept', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high');
  const { mark } = await having(call, { list: 'priorities', entry: 'high' });
  await rankedTasks(dana, 'high');
  const [isError, words] = await call('remove_priority', { priority: 'high', to: 'low', mark, ...WHY });
  assert.deepEqual([isError, (await ranked(dana))['tasks']], [true, { 'HARB-1': 'high', 'HARB-2': 'high' }]);
  assert.match(String(words), /^The tasks that have it changed since /u);
});

test('#821 AC2: answers for single tasks go with a mark, one for each, and for a task that has the entry', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high', 'low');
  const { mark } = await having(call, { list: 'priorities', entry: 'high' });
  const asked = { priority: 'high', to: 'low', ...WHY };
  const own = { task: 'HARB-1', to: 'normal' };
  const answers = [
    await call('remove_priority', { ...asked, each: [own] }),
    await call('remove_priority', { ...asked, each: [own, { ...own, to: 'low' }], mark }),
    await call('remove_priority', { ...asked, each: [{ ...own, task: 'HARB-2' }], mark }),
    await call('remove_priority', { ...asked, each: [{ ...own, to: 'high' }], mark }),
  ];
  assert.deepEqual(
    answers.map(([isError]) => isError),
    answers.map(() => true),
  );
  const words = [
    /^An answer for single tasks goes with the mark of the reading that showed them/u,
    /^HARB-1 has two answers/u,
    /^HARB-2 does not have it/u,
    /^No priority its tasks may get is called «high»/u,
  ];
  assert.deepEqual(
    words.map((one, at) => one.test(String(answers[at]?.[1]))),
    [true, true, true, true],
  );
});

test('#821 AC7: the tasks are read by one who may remove what they have', async () => {
  const { call } = await rankingAgent({ role: 'member' });
  const barred = await call('read_tasks_having', { list: 'priorities', entry: 'high' });
  const words = 'The person who allowed this client may not edit the statuses, types and priorities of this workspace';
  assert.deepEqual(barred, [true, words]);
});

test('#821 AC7: of the tasks of a project the person does not see nothing is told, not even how many', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high');
  await saved(dana, '', makeTaskAdding({ project: 'pier', priority: 'high' }));
  await dana.setDana({ role: 'manager', access: { projects: ['harbor'] } });
  const asked = { list: 'priorities', entry: 'high' };
  const [all, harbor] = [await having(call, asked), await having(call, { ...asked, project: 'Harbor' })];
  assert.deepEqual([keysOf(all), all.tasks, all.mark], [['HARB-1'], 1, harbor.mark]);
  const [isError, told] = await call('read_tasks_having', { ...asked, project: 'Pier' });
  assert.deepEqual([isError, String(told).includes('HARB')], [true, false]);
});
