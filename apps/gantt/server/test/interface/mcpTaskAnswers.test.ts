// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent is answered with when it saves a task kept in Vikha: what the save kept alone when it asks for that, the
 * task whole when it does not.
 *
 * @remarks
 * Every save of these tests is made in one minute, so nothing of an answer can be told by its time.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { CALLED, KEY } from '../agent.ts';
import { callWith, readCall } from '../authorizing.ts';
import type { DanasClient } from '../grantPeople.ts';
import { HARBOR, tasking } from '../tasking.ts';
import { AGREED, answerOf, harborAgent, makeFullTask, makeSigned, shortOf, wholeTask } from '../taskingAgent.ts';
import { callerOf, type Calling } from '../workingAgent.ts';

/** The day and the minute every save is made at. */
const [TODAY, NOW] = ['2026-12-03', '2026-12-03T20:15'];

/** A task read whole, by how much was said and done on it. */
const MUCH = z.looseObject({ comments: z.array(z.unknown()), history: z.array(z.unknown()) });

/** «Harbor» of four tasks, the last one saying all a task can. */
async function harborFull(client?: DanasClient): Promise<Calling> {
  const call = await harborAgent(client ?? (await tasking()));
  await answerOf(call, 'create_task', makeFullTask());
  return call;
}

/** An agent in a workspace with a status «On hold» of its own, and the calls of the owner who added it. */
async function withHeld(): Promise<Readonly<Record<'call' | 'owner', Calling>>> {
  const dana = await tasking();
  const owner = callerOf(dana, KEY);
  await owner('add_status', { name: 'On hold', means: 'waiting', ...AGREED });
  return { call: await harborAgent(dana), owner };
}

/** What a change of these fields is answered with in short. */
function changed(call: Calling, task: string, said: object): Promise<unknown> {
  return shortOf(call, 'change_task', { task, ...said });
}

/** How many characters a client is sent for this call when it asks for the short answer, every piece of it counted. */
async function lengthOf(client: DanasClient, name: string, args: object): Promise<number> {
  const asked = { ...makeSigned(name), ...args, answer: 'short' };
  const [, answered] = await readCall(await client.fetch(callWith('secret-2', name, asked)));
  const { content } = z.object({ result: CALLED }).parse(answered).result;
  return content.reduce((length, { text }) => length + text.length, 0);
}

/** Say fifty things on the task and change its day two hundred times. */
async function fill(call: Calling, task: string): Promise<void> {
  for (let said = 0; said < 50; said += 1) await answerOf(call, 'comment_task', { task, text: 'Ready?'.repeat(20) });
  for (let day = 0; day < 200; day += 1) await changed(call, task, { due: day % 2 === 0 ? '2026-12-20' : null });
}

test.each<[string, object, string | null]>([
  ['that answers one', { to: 'said-1' }, 'said-1'],
  ['that answers an answer', { to: 'said-2' }, 'said-1'],
  ['that answers one there is not', { to: 'said-99' }, null],
  ['that answers none', {}, null],
])(
  'AC1: a comment %s is told by its task, its id and minute, and the thread it is in, nothing else',
  async (...row) => {
    const [, asked, to] = row;
    const call = await harborAgent(await tasking());
    await answerOf(call, 'comment_task', { task: 'HARB-2', text: 'Ready?' });
    await answerOf(call, 'comment_task', { task: 'HARB-2', text: 'Yes', to: 'said-1' });
    assert.deepEqual(await shortOf(call, 'comment_task', { task: 'harb-2', text: 'Good', ...asked }), {
      task: { key: 'HARB-2', title: 'Cart' },
      comment: { id: 'said-3', at: NOW, to },
    });
  },
);

test.each<[string, object, object, string[]?]>([
  ['a field by what it is now', { title: ' Pay ' }, { title: 'Pay' }],
  [
    'the days a task began and closed as set by Vikha',
    { status: 'Done' },
    { status: 'Done', began: TODAY, closed: TODAY },
    ['began', 'closed'],
  ],
  [
    'the day a task closed as asked',
    { status: 'Done', began: '2026-12-01', closed: '2026-12-02' },
    { status: 'Done', began: '2026-12-01', closed: '2026-12-02' },
  ],
  [
    'the day a task is blocked since as set by Vikha',
    { status: 'Blocked', blockedNote: 'Bank' },
    { status: 'Blocked', blockedNote: 'Bank', blockedSince: TODAY },
    ['blockedSince'],
  ],
  [
    'a long text only as changed',
    { description: 'One card', criteria: ['It is charged'], due: '2026-12-20' },
    { due: '2026-12-20', description: 'changed', criteria: 'changed' },
  ],
  ['a long text taken away as none', { description: null }, { description: null }],
  [
    'the key a task got in another project as set by Vikha',
    { project: 'Pier' },
    { project: 'pier', key: 'PIER-1' },
    ['key'],
  ],
  [
    'who took a task back for the agents as set by Vikha',
    { agents: null },
    { agents: null, agentsBy: null },
    ['agentsBy'],
  ],
  ['no field when all of it was so before', { title: 'Book', priority: 'high' }, {}],
])('AC2: a change says %s', async (_name, said, fields, byVikha) => {
  const answer = await changed(await harborFull(), 'HARB-4', said);
  const { task } = z.object({ task: z.looseObject({}) }).parse(answer);
  assert.deepEqual([task['changed'], task['byVikha']], [fields, byVikha]);
});

test('AC2: a change is answered with the key, the title and the status as they are now, nothing else', async () => {
  const dana = await tasking();
  const call = await harborAgent(dana);
  const first = await changed(call, 'harb-2', { title: 'Pay' });
  await changed(callerOf(dana, KEY), 'HARB-2', { title: 'Checkout' });
  const second = await changed(call, 'HARB-2', { due: '2026-12-20' });
  const now = { key: 'HARB-2', status: 'To Do' };
  assert.deepEqual(
    [first, second],
    [
      { task: { ...now, title: 'Pay', changed: { title: 'Pay' } } },
      { task: { ...now, title: 'Checkout', changed: { due: '2026-12-20' } } },
    ],
  );
});

test('AC2: what a task loses by its new type, and what the start of its work fixes, is set by Vikha', async () => {
  const call = await harborFull();
  const over = await changed(call, 'HARB-4', { type: 'epic' });
  const sub = await changed(call, 'HARB-3', { estimate: 8, status: 'In Progress' });
  const [lost, kept] = [
    ['priority', 'labels', 'criteria', 'repo', 'components', 'agents', 'agentsBy'],
    { estimate: 8, remaining: 8, estimateAt: TODAY, began: TODAY },
  ];
  const none = Object.fromEntries(lost.map((field) => [field, null]));
  assert.deepEqual(
    [over, sub],
    [
      { task: { key: 'HARB-4', title: 'Book', status: 'To Do', changed: { type: 'epic', ...none }, byVikha: lost } },
      {
        task: {
          ...{ key: 'HARB-3', title: 'Form', status: 'In Progress' },
          ...{ changed: { status: 'In Progress', ...kept }, byVikha: ['remaining', 'estimateAt', 'began'] },
        },
      },
    ],
  );
});

test('AC2: a status and a type the workspace named itself are said by that name too, as a task read says them', async () => {
  const { call, owner } = await withHeld();
  await owner('add_type', { name: 'Research', level: 'task', statuses: null, ...AGREED });
  const held = { status: 'In Progress', statusName: 'On hold' };
  const both = await changed(call, 'HARB-2', { status: 'on hold', type: 'Research' });
  const { status, statusName, type, kindName } = await wholeTask(call, 'HARB-2');
  const changes = { type: 'task', kindName: 'Research', ...held, began: TODAY };
  assert.deepEqual(both, {
    task: { key: 'HARB-2', title: 'Cart', ...held, changed: changes, byVikha: ['began'] },
  });
  assert.deepEqual({ status, statusName }, held);
  assert.deepEqual([type, kindName], ['task', 'Research']);
});

test('AC2, AC3: a task is told in short by what the workspace calls its status, one that came to mean something else too', async () => {
  const { call, owner } = await withHeld();
  await owner('change_status', { status: 'review', means: 'waiting', ...AGREED });
  const [review, held] = ['In Review', 'On hold'].map((statusName) => ({ status: 'In Progress', statusName }));
  const made = await shortOf(call, 'create_task', { title: 'Pay', project: 'Harbor', status: 'on hold' });
  const moved = await changed(call, 'HARB-4', { status: 'In Review' });
  const task = { key: 'HARB-4', title: 'Pay' };
  assert.deepEqual(
    [made, moved],
    [{ task: { ...task, ...held, parent: null } }, { task: { ...task, ...review, changed: review } }],
  );
});

test('AC2: a priority the workspace named itself is said by that name too, as a task read says it', async () => {
  const dana = await tasking();
  const call = await harborAgent(dana);
  await callerOf(dana, KEY)('add_priority', { name: 'Critical', color: 'red', ...AGREED });
  const own = await changed(call, 'HARB-2', { priority: 'critical' });
  const { priority, priorityName } = await wholeTask(call, 'HARB-2');
  const usual = await changed(call, 'HARB-2', { priority: null });
  const now = { key: 'HARB-2', title: 'Cart', status: 'To Do' };
  assert.deepEqual(
    [own, usual],
    [
      { task: { ...now, changed: { priority: 'new-1', priorityName: 'Critical' } } },
      { task: { ...now, changed: { priority: 'normal' } } },
    ],
  );
  assert.deepEqual([priority, priorityName], ['new-1', 'Critical']);
});

test('the keys a task blocks, said the way before links, leave alone a link its person is told no key of', async () => {
  const dana = await tasking();
  const call = await harborAgent(dana);
  for (const project of ['Pier', 'Harbor']) await answerOf(call, 'create_task', { title: 'Mooring', project });
  await changed(call, 'HARB-2', { blocks: ['PIER-1'] });
  await dana.setDana(HARBOR);
  const answer = await changed(call, 'HARB-2', { blocks: ['harb-4'] });
  const told = { key: 'HARB-2', title: 'Cart', status: 'To Do', changed: {} };
  const made = [{ id: 'link-2', link: 'HARB-4 waits for the end of HARB-2' }];
  assert.deepEqual(answer, { task: told, linked: { made, removed: [] } });
});

test('a task made with the keys it blocks, said the way before links, is answered with the links that say so', async () => {
  const call = await harborAgent(await tasking());
  const made = await shortOf(call, 'create_task', { title: 'Mooring', project: 'Harbor', blocks: ['harb-2'] });
  assert.deepEqual(made, {
    task: { key: 'HARB-4', title: 'Mooring', status: 'To Do', parent: null },
    linked: { made: [{ id: 'link-1', link: 'HARB-2 waits for the end of HARB-4' }], removed: [] },
  });
});

test('AC3: a task made is answered with the key it was given, its title, its status and its parent, nothing else', async () => {
  const call = await harborAgent(await tasking());
  const under = await shortOf(call, 'create_task', { ...makeFullTask(), parent: 'harb-1', status: 'In Review' });
  const alone = await shortOf(call, 'create_task', { title: ' Pay ', project: 'Pier' });
  assert.deepEqual(
    [under, alone],
    [
      { task: { key: 'HARB-4', title: 'Book', status: 'In Review', parent: 'HARB-1' } },
      { task: { key: 'PIER-1', title: 'Pay', status: 'To Do', parent: null } },
    ],
  );
});

test('AC4: on a task much was said and done on, a save is answered in a thousand characters, its longest title told', async () => {
  const dana = await tasking();
  const call = await harborFull(dana);
  await changed(call, 'HARB-4', { title: 'T'.repeat(500) });
  await fill(call, 'HARB-4');
  const [task, title, description] = ['HARB-4', 'T'.repeat(500), 'D'.repeat(10_000)];
  const made = { ...makeFullTask(), title, description, criteria: ['C'.repeat(1000)], parent: task };
  const lengths = [
    await lengthOf(dana, 'comment_task', { task, text: 'Ready?' }),
    await lengthOf(dana, 'change_task', { task, description }),
    await lengthOf(dana, 'change_task', { task, type: 'epic' }),
    await lengthOf(dana, 'create_task', made),
  ];
  const { comments, history } = MUCH.parse(await wholeTask(call, task));
  assert.deepEqual([comments.length, history.length > 200, lengths.filter((one) => one > 1000)], [51, true, []]);
});

test.each<[string, string, object, string]>([
  ['made', 'create_task', makeFullTask(), 'HARB-4'],
  ['changed', 'change_task', { task: 'harb-2', title: 'Pay', status: 'Done' }, 'HARB-2'],
  ['commented on', 'comment_task', { task: 'harb-2', text: 'Ready?' }, 'HARB-2'],
])('a task %s is answered with whole, as a read tells it, unless the short answer is asked for', async (...row) => {
  const [, name, said, task] = row;
  const [call, another] = [await harborAgent(await tasking()), await harborAgent(await tasking())];
  const answers = [await answerOf(call, name, said), await answerOf(another, name, { ...said, answer: 'whole' })];
  const read = { task: await wholeTask(call, task) };
  assert.deepEqual(answers, [read, read]);
});

test('an answer asked for by any other word is refused, and nothing is kept', async () => {
  const call = await harborAgent(await tasking());
  const before = await wholeTask(call, 'HARB-2');
  const [isError, why] = await call('comment_task', { task: 'HARB-2', text: 'Hi', by: AGREED.by, answer: 'brief' });
  assert.deepEqual([isError, String(why).startsWith('Input validation error')], [true, true]);
  assert.deepEqual(await wholeTask(call, 'HARB-2'), before);
});

test('AC6: a save refused is told why however it is to be answered, and nothing of it is kept', async () => {
  const call = await harborFull();
  const before = await wholeTask(call, 'HARB-2');
  const [asked, answer] = [{ task: 'HARB-2', title: ' ', due: '2026-12-20', ...AGREED }, 'short'];
  const refused = [
    await call('comment_task', { task: 'HARB-9', text: 'Ready?', by: AGREED.by, answer }),
    await call('change_task', { ...asked, answer }),
    await call('change_task', { task: 'HARB-2', answer, ...AGREED }),
    await call('create_task', { title: 'Pay', project: 'Harbor', parent: 'HARB-3', answer, ...AGREED }),
  ];
  assert.deepEqual(refused, [
    [true, 'No task or project «HARB-9» among those that may be seen'],
    [true, 'title: It is required'],
    [true, 'Name at least one field or link to change'],
    [true, 'parent: A task of this level cannot stand there: the task over it or the tasks under it do not allow it'],
  ]);
  assert.deepEqual(await wholeTask(call, 'HARB-2'), before);
  assert.equal((await call('read_task', { task: 'HARB-5' }))[0], true);
});
