// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose rights an agent's tasks go by (#28): its person's, narrowed to what the client was let in for, a task they do
 * not see told as one there is none of; and whom a save is signed by, whatever the agent says.
 *
 * @remarks
 * The first task is a milestone of «Harbor» and the second a task under it, made with the workspace's key.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { KEY } from '../agent.ts';
import type { DanasClient } from '../grantPeople.ts';
import { PLAN_ALONE, TASKS_ALONE } from '../ownTasks.ts';
import { tasking } from '../tasking.ts';
import { AGREED, makeSigned } from '../taskingAgent.ts';
import { callerOf } from '../workingAgent.ts';

/** What a client let in only to read is told when it saves. */
const READ_ONLY =
  'This client may only read: the person who connected it can let it record changes in Settings → Connections';

/** What the client is told of a right its person does not have. */
const lacking = (level: string): string =>
  `The person who allowed this client may not ${level} the tasks of this workspace`;

/** What it is told of a task or a project that is not there for its person. */
const unseen = (named: string): string => `No task or project «${named}» among those that may be seen`;

/** Whose the tasks of this level are not. */
const notTheirs = (called: string): string => `You may not change the ${called} of this workspace`;

/** Dana's client over «Harbor» with a milestone and a task under it, made with the workspace's key. */
async function harbor(rights: 'read' | 'propose' = 'propose'): Promise<DanasClient> {
  const dana = await tasking(undefined, rights);
  const call = callerOf(dana, KEY);
  await call('create_task', { title: 'Launch', project: 'Harbor', type: 'epic', ...AGREED });
  await call('create_task', { title: 'Cart', project: 'Harbor', parent: 'HARB-1', ...AGREED });
  return dana;
}

/** What each tool answers the client: done, or why not; the milestone's three first, then the task's. */
async function answers(client: DanasClient): Promise<unknown[]> {
  const call = callerOf(client);
  const told: unknown[] = [];
  for (const [task, type] of [
    ['HARB-1', 'epic'],
    ['HARB-2', 'bug'],
  ] as const) {
    for (const [name, args] of [
      ['read_task', { task }],
      ['create_task', { title: 'New', project: 'harbor', type }],
      ['change_task', { task, title: 'Renamed' }],
      ['comment_task', { task, text: 'Hi' }],
    ] as const) {
      const [isError, answer] = await call(name, { ...makeSigned(name), ...args });
      told.push(isError ? answer : 'done');
    }
  }
  return told;
}

/** Four answers of the tools: read, made, changed, commented on. */
const each = (read: string, save: string): string[] => [read, save, save, save];

test('AC6: a client that may only read reads a task and saves none', async () => {
  assert.deepEqual(await answers(await harbor('read')), [...each('done', READ_ONLY), ...each('done', READ_ONLY)]);
});

test.each<[string, Partial<WorkspaceMember>, string[], string[]]>([
  [
    'who may change the tasks alone saves no milestone',
    { role: 'member', access: TASKS_ALONE },
    each('done', notTheirs('milestones')),
    each('done', 'done'),
  ],
  [
    'who may change the plan alone saves milestones alone',
    { role: 'member', access: PLAN_ALONE },
    each('done', 'done'),
    each('done', notTheirs('tasks')),
  ],
  [
    'who may only see both saves nothing',
    { role: 'manager', access: { areas: { tasks: 'view', chart: 'view' } } },
    each('done', lacking('edit')),
    each('done', lacking('edit')),
  ],
  [
    'who may see the tasks and not the plan reads them',
    { role: 'manager', access: { areas: { tasks: 'view', chart: 'none' } } },
    each('done', lacking('edit')),
    each('done', lacking('edit')),
  ],
  [
    'who may see the plan and not the tasks reads them too',
    { role: 'manager', access: { areas: { tasks: 'none', chart: 'view' } } },
    each('done', lacking('edit')),
    each('done', lacking('edit')),
  ],
  [
    'who may see neither reads nothing',
    { role: 'manager', access: { areas: { tasks: 'none', chart: 'none' } } },
    each(lacking('view'), lacking('edit')),
    each(lacking('view'), lacking('edit')),
  ],
])('AC6: the client of one %s', async (_name, member, milestone, task) => {
  const dana = await harbor();
  await dana.setDana(member);
  assert.deepEqual(await answers(dana), [...milestone, ...task]);
});

test('AC2: one who reaches the tasks and not the plan reads the statuses and types a task is made with', async () => {
  const dana = await tasking({ role: 'manager', access: { areas: { chart: 'none' } } });
  const [isError, lists] = await callerOf(dana)('read_statuses_and_types');
  assert.deepEqual([isError, Object.keys(z.looseObject({}).parse(lists))], [false, ['statuses', 'types']]);
});

test('AC6: a project one does not see and its tasks are told as ones there are none of', async () => {
  const dana = await harbor();
  await dana.setDana({ role: 'manager', access: { projects: ['pier'] } });
  const call = callerOf(dana);
  const made = (project: string) => call('create_task', { title: 'New', project, ...AGREED });
  const none = (project: string): [boolean, string] => [
    true,
    `No project, or more than one, is called «${project}». Those that keep their tasks in Vikha: «Pier» (pier)`,
  ];
  assert.deepEqual([await made('harbor'), await made('quay')], [none('harbor'), none('quay')]);
  assert.deepEqual(
    [
      await call('read_task', { task: 'HARB-1' }),
      await call('read_task', { task: 'HARB-9' }),
      await call('change_task', { task: 'HARB-2', title: 'Renamed', ...AGREED }),
      await call('comment_task', { task: 'HARB-2', text: 'Hi', by: AGREED.by }),
    ],
    ['HARB-1', 'HARB-9', 'HARB-2', 'HARB-2'].map((key) => [true, unseen(key)]),
  );
  const [isError, refused] = await call('create_task', { title: 'New', project: 'pier', parent: 'HARB-1', ...AGREED });
  assert.deepEqual([isError, refused], [true, unseen('HARB-1')]);
});

/** Who the last comment and the last line of a task are signed by. */
const SIGNED = z.object({
  task: z.object({ history: z.array(z.object({ by: z.string() })), comments: z.array(z.object({ by: z.string() })) }),
});

test('AC3, AC4: a save by the workspace’s key is signed by the person it names, one of the plan', async () => {
  const call = callerOf(await harbor(), KEY);
  await call('change_task', { task: 'HARB-2', title: 'Pay', ...AGREED });
  const [, answer] = await call('comment_task', { task: 'HARB-2', text: 'Hi', by: 'dev-1' });
  const { task } = SIGNED.parse(answer);
  assert.deepEqual([task.history, task.comments], [[{ by: 'pm-1' }], [{ by: 'dev-1' }]]);
  assert.deepEqual(await call('comment_task', { task: 'HARB-2', text: 'Hi', by: 'nobody' }), [
    true,
    'who enters it is not a person of the plan',
  ]);
});
