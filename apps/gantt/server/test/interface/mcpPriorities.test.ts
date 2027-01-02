// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities over MCP: an agent reads what each project works with and when to choose each, gives a task one of
 * them, and changes the list and a project's choice for its person by the page's own rules and rights.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { ranked, rankedTasks, rankingAgent } from '../ranking.ts';
import { WHY } from '../workingAgent.ts';
import { makeChoice } from '../priorities.ts';

/** «Harbor» given `high` and `low`, with its own words for the first. */
const CHOSEN = {
  ...{ project: 'Harbor', priorities: ['High', 'Low'], first: 'low' },
  ...{ notes: [{ priority: 'high', note: 'A client waits' }], ...WHY },
};

test('#808 AC6: an agent reads the priorities with their tasks, and what a project chose with its own words first', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high', 'low', 'high');
  await call('change_priority', { priority: 'low', note: 'When there is time', ...WHY });
  await call('choose_priorities', CHOSEN);
  const [isError, answer] = await call('read_statuses_and_types');
  const [high, normal, low] = USUAL_PRIORITIES.priorities;
  const later = { ...low, note: 'When there is time' };
  assert.equal(isError, false);
  assert.partialDeepStrictEqual(answer, {
    ...{
      priorities: [
        { ...high, tasks: 2 },
        { ...normal, tasks: 0 },
        { ...later, tasks: 1 },
      ],
      priority: 'normal',
    },
    projects: [
      { id: 'harbor', name: 'Harbor', priorities: [{ ...high, note: 'A client waits' }, later], priority: 'low' },
    ],
  });
});

test('#808 AC6: a task is given a priority by its name, and one its project does not work with names those it does', async () => {
  const { dana, call } = await rankingAgent();
  await call('choose_priorities', CHOSEN);
  const task = { project: 'harbor', title: 'Checkout', type: 'task', ...WHY };
  const answers = [
    await call('create_task', { ...task, priority: 'HIGH' }),
    await call('create_task', { ...task, priority: 'normal' }),
    await call('change_task', { task: 'HARB-1', priority: 'Normal', ...WHY }),
  ];
  const refused = 'No priority of this project is called «normal». There are: «High» (high), «Low» (low)';
  assert.deepEqual(
    [answers.map(([isError]) => isError), answers[1]?.[1], answers[2]?.[1], (await ranked(dana))['tasks']],
    [[false, true, true], refused, refused.replace('«normal»', '«Normal»'), { 'HARB-1': 'high' }],
  );
});

test('#808 AC6: an agent changes the list for its person, the tasks moved in its name', async () => {
  const { dana, call } = await rankingAgent();
  await call('add_priority', { name: 'Critical', color: 'red', note: 'The shop cannot sell', ...WHY });
  await call('order_priorities', { order: ['critical'], ...WHY });
  await rankedTasks(dana, 'new-1');
  const asked = await call('remove_priority', { priority: 'Critical', ...WHY });
  const [isError, answer] = await call('remove_priority', { priority: 'Critical', to: 'high', ...WHY });
  const { priorities, tasks, history } = await ranked(dana);
  assert.deepEqual([asked[0], isError], [true, false]);
  assert.match(String(asked[1]), /^The priority «Critical» has tasks \(1\): ask the person /u);
  assert.partialDeepStrictEqual(answer, { priorities: [{ id: 'high', tasks: 1 }, {}, {}], projects: [] });
  assert.deepEqual([priorities, tasks], [USUAL_PRIORITIES.priorities, { 'HARB-1': 'high' }]);
  assert.partialDeepStrictEqual(history, { 'HARB-1': [{ from: 'Critical', to: 'high', by: 'dev-1', agent: 'Agent' }] });
});

test('#808 AC6: a project is given its priorities by an agent, its tasks waiting for the person’s answer', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'normal');
  const asked = await call('choose_priorities', CHOSEN);
  const [isError, answer] = await call('choose_priorities', { ...CHOSEN, moves: [{ from: 'normal', to: 'low' }] });
  assert.deepEqual([asked[0], isError], [true, false]);
  assert.match(String(asked[1]), /«Normal» \(1\): ask the person /u);
  assert.partialDeepStrictEqual(answer, {
    project: { id: 'harbor', priorities: makeChoice({ notes: { high: 'A client waits' } }) },
  });
  assert.deepEqual((await ranked(dana))['tasks'], { 'HARB-1': 'low' });
});

test('#808 AC7: an agent of one who may not change the list or the project reads them and changes neither', async () => {
  const [barred, limited, viewer] = [
    await rankingAgent({ role: 'manager' }),
    await rankingAgent({ role: 'manager', access: { projects: ['harbor'], areas: { settings: 'edit' } } }),
    await rankingAgent({ role: 'member' }),
  ];
  const adding = { name: 'Later', color: 'blue', ...WHY };
  assert.deepEqual(
    [
      await barred.call('add_priority', adding),
      await limited.call('add_priority', adding),
      await viewer.call('choose_priorities', CHOSEN),
      (await viewer.call('read_statuses_and_types'))[0],
    ],
    [
      [true, 'The person who allowed this client may not edit the settings of this workspace'],
      [true, "Only a person who sees every project changes the workspace's settings"],
      [true, 'The person who allowed this client may not change the priorities of a project of this workspace'],
      false,
    ],
  );
  assert.deepEqual((await ranked(barred.dana))['priorities'], USUAL_PRIORITIES.priorities);
});

test('#808 AC7: a project the person does not see is told as none there is', async () => {
  const { call } = await rankingAgent({ role: 'manager', access: { projects: ['pier'] } });
  const [isError, words] = await call('choose_priorities', CHOSEN);
  assert.deepEqual([isError, String(words).includes('Harbor')], [true, true]);
  assert.doesNotMatch(String(words), /priorit/u);
});

test('#808 AC7: the agent of a client reads neither the priorities nor what a project chose of them', async () => {
  const { dana, call } = await rankingAgent();
  await call('choose_priorities', CHOSEN);
  await dana.setDana({ role: 'client', access: { projects: ['harbor'] } });
  const [isError, answer] = await call('read_statuses_and_types');
  const told = Object.keys(z.record(z.string(), z.unknown()).parse(answer));
  assert.deepEqual([isError, told], [false, ['statuses', 'types', 'links']]);
});
