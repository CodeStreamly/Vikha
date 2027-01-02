// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tasks found over MCP by words and by what they are, a short line each: what an agent is answered, page by page, and
 * what it is told when nothing is found or a name is not known.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { KEY } from '../agent.ts';
import { makeFindable, makeSearched, makeTwoSites, makeUsual } from '../finding.ts';
import { danasPlanClient, toldBy } from '../grantPeople.ts';
import { makeMilestone } from '../planning.ts';
import { rankedTasks, rankingAgent } from '../ranking.ts';
import { tasking } from '../tasking.ts';
import { AGREED, answerOf, harborAgent, makeFullTask } from '../taskingAgent.ts';
import { told } from '../toolWords.ts';
import { callerOf, WHY, type Calling } from '../workingAgent.ts';

/** A page of an answer, by what these tests ask of it. */
const PAGE = z.object({
  total: z.number(),
  next: z.object({ skip: z.number() }).optional(),
  tasks: z.array(z.object({ key: z.string() })),
});

/** Dana's agent over this plan; she manages every project unless only these are hers to see. */
async function finding(plan = makeTwoSites(), projects: 'all' | string[] = 'all'): Promise<Calling> {
  return callerOf(await danasPlanClient(plan, { role: 'manager', access: { projects } }));
}

/** «Checkout» of the site as a line of the answer, under this key. */
const makeLine = (key: string, over: object = {}): object => ({
  ...{ key, title: 'Checkout', status: 'To Do', type: 'task' },
  ...over,
});

test('AC1: an agent is answered a line for each task its words are in, the closest first', async () => {
  const call = await harborAgent(await tasking());
  await answerOf(call, 'create_task', makeFullTask());
  await answerOf(call, 'comment_task', { task: 'HARB-2', text: 'Ready for the launch' });
  const found = await answerOf(call, 'find_tasks', { words: 'LAUNCH', projects: ['Harbor'] });
  assert.deepEqual(found, {
    total: 3,
    tasks: [
      makeLine('HARB-1', { title: 'Launch', type: 'epic' }),
      makeLine('HARB-4', { title: 'Book', labels: ['Launch'] }),
      makeLine('HARB-2', { title: 'Cart' }),
    ],
  });
});

test('AC1: a line says its status and type as the workspace calls them, who does it and what it waits on', async () => {
  const held = makeFindable('HARB-2', {
    ...{ statusName: 'Design review', kindName: 'Research', labels: ['Launch'] },
    ...{ assignee: 'dev-1', blockedBy: ['HARB-1'] },
  });
  const call = await finding(makeSearched([makeFindable('HARB-1', { labels: [] }), held]));
  const line = makeLine('HARB-2', {
    ...{ status: 'Design review', type: 'Research', labels: ['Launch'] },
    ...{ assigneeName: 'Dana Reed', waitsOn: ['HARB-1'] },
  });
  assert.deepEqual(await answerOf(call, 'find_tasks', {}), { total: 2, tasks: [makeLine('HARB-1'), line] });
});

test('AC1: a line says a status that came to mean something else by the word it is asked for by', async () => {
  const dana = await tasking();
  const call = await harborAgent(dana);
  await callerOf(dana, KEY)('change_status', { status: 'review', means: 'waiting', ...AGREED });
  await answerOf(call, 'change_task', { task: 'HARB-2', status: 'In Review' });
  const line = makeLine('HARB-2', { title: 'Cart', status: 'In Review' });
  assert.deepEqual(await answerOf(call, 'find_tasks', { statuses: ['In Review'] }), { total: 1, tasks: [line] });
});

/** «Launch», the bug under it that Dana does, labelled «Launch» too, and a task of nobody's. */
const makeLaunch = (): GanttPlan =>
  makeSearched([
    makeMilestone({ key: 'HARB-1' }),
    makeFindable('HARB-2', {
      ...{ type: 'bug', kind: 'bug', epic: 'HARB-1' },
      ...{ assignee: 'dev-1', labels: ['Launch'] },
    }),
    makeFindable('HARB-3', { blockedBy: ['HARB-2'] }),
  ]);

test.each<[string, object, string[]]>([
  ['a project', { projects: ['Site'] }, ['HARB-1', 'HARB-2', 'HARB-3']],
  ['a status', { statuses: ['to do'] }, ['HARB-2', 'HARB-3']],
  ['a type', { types: ['Bug'] }, ['HARB-2']],
  ['a label', { labels: ['launch'] }, ['HARB-2']],
  ['a priority', { priorities: ['Normal'] }, ['HARB-2', 'HARB-3']],
  ['a milestone', { epics: ['Launch'] }, ['HARB-2']],
  ['a person', { people: ['Dana Reed'] }, ['HARB-2']],
  ['those that wait on nothing', { waitsOnNothing: true }, ['HARB-1', 'HARB-2']],
  ['two of these together', { statuses: ['To Do'], waitsOnNothing: true }, ['HARB-2']],
])('AC2: an agent asks by %s', async (_by, ask, keys) => {
  const { total, tasks } = PAGE.parse(await answerOf(await finding(makeLaunch()), 'find_tasks', ask));
  assert.deepEqual([total, tasks.map(({ key }) => key)], [keys.length, keys]);
});

test('AC2: an agent asks by the name the workspace gave a priority, and gets the tasks in the order of its own list', async () => {
  const { dana, call } = await rankingAgent();
  await rankedTasks(dana, 'high', 'low', 'normal');
  await call('change_priority', { priority: 'low', name: 'Must', ...WHY });
  await call('order_priorities', { order: ['normal', 'Must'], ...WHY });
  const keys = async (ask: object): Promise<string[]> => {
    const { tasks } = PAGE.parse(await answerOf(call, 'find_tasks', { projects: ['Harbor'], ...ask }));
    return tasks.map(({ key }) => key);
  };
  assert.deepEqual(
    [await keys({}), await keys({ priorities: ['must'] }), await keys({ priorities: ['low', 'High'] })],
    [['HARB-3', 'HARB-2', 'HARB-1'], ['HARB-2'], ['HARB-2', 'HARB-1']],
  );
});

test('AC3: an agent is told how many there are and how to ask for the next ones, twenty at a time', async () => {
  const call = await finding(makeSearched(makeUsual(45)));
  const page = async (ask: object): Promise<unknown[]> => {
    const { total, next, tasks } = PAGE.parse(await answerOf(call, 'find_tasks', { words: 'card', ...ask }));
    return [total, next, tasks.length, tasks[0]?.key];
  };
  const first = await page({});
  assert.deepEqual(
    [first, await page({ skip: 20 }), await page({ skip: 40 })],
    [
      [45, { skip: 20 }, 20, 'HARB-100'],
      [45, { skip: 40 }, 20, 'HARB-120'],
      [45, undefined, 5, 'HARB-140'],
    ],
  );
  assert.deepEqual(await answerOf(call, 'find_tasks', { words: 'card', skip: 45 }), { total: 45, tasks: [] });
});

test('AC3: fifty tasks like those of a team at work are answered in under 10,000 characters', async () => {
  const client = await danasPlanClient(makeSearched(makeUsual(60)), { role: 'manager' });
  const text = await toldBy(client, 'find_tasks', { limit: 50 });
  assert.deepEqual([text.length < 10_000, text.split('"key"').length], [true, 51], String(text.length));
});

test('AC4: an agent of one who sees the site alone is told nothing of a task of the pier', async () => {
  const call = await finding(makeTwoSites(), ['site']);
  const held = makeLine('HARB-1', { assigneeName: 'Dana Reed', waitsOn: ['HARB-2', 'a task closed to you'] });
  assert.deepEqual(await answerOf(call, 'find_tasks', { words: 'checkout' }), {
    total: 2,
    tasks: [held, makeLine('HARB-2', { title: 'Cart of the checkout' })],
  });
  assert.deepEqual(await answerOf(call, 'find_tasks', { words: 'mooring of quay' }), {
    ...{ total: 0, nothing: 'Nothing is found: no task that may be seen holds «mooring», «quay»' },
    tasks: [],
  });
});

test.each<[string, Partial<WorkspaceMember>, number]>([
  ['a manager', { role: 'manager' }, 4],
  ['a manager of the site alone', { role: 'manager', access: { projects: ['site'] } }, 2],
  ['a member of the team', { role: 'member' }, 4],
  ['a member let into the pier alone', { role: 'member', access: { projects: ['pier'] } }, 2],
])('AC4: for %s an agent finds the tasks it reads on the plan, and no other', async (_who, dana, count) => {
  const call = callerOf(await danasPlanClient(makeTwoSites(), dana));
  const [, read] = await call('read_plan');
  const onPlan = z.object({ plan: z.object({ items: PAGE.shape.tasks }) }).parse(read).plan.items;
  const { total, tasks } = PAGE.parse(await answerOf(call, 'find_tasks', {}));
  assert.deepEqual([total, tasks.map(({ key }) => key).sort()], [count, onPlan.map(({ key }) => key).sort()]);
});

test('AC4: an agent is told in the same words of a name that is not known and of one it may not see', async () => {
  const call = await finding(makeTwoSites(), ['site']);
  const found = (names: string[]): Promise<unknown> => answerOf(call, 'find_tasks', { epics: names });
  const unknown = ['PIER-1', 'PIER-9'].map((name) => `No milestone «${name}» among those that may be seen`);
  assert.deepEqual(await found(['PIER-1', 'PIER-9']), {
    ...{ total: 0, unknown, nothing: 'Nothing is found: no task that may be seen fits all that is asked' },
    tasks: [],
  });
});

test.each([
  ['more than fifty at once', { limit: 51 }],
  ['none at once', { limit: 0 }],
  ['part of a task', { limit: 1.5 }],
  ['fewer than none passed over', { skip: -1 }],
  ['words of nothing but spaces', { words: '  ' }],
  ['words longer than a question', { words: 'k'.repeat(201) }],
  ['a filter of no value', { labels: [] }],
  ['a filter there is not', { priority: ['high'] }],
])('AC2: an ask for %s is refused', async (_what, ask) => {
  const [isError, text] = await (await finding())('find_tasks', ask);
  assert.deepEqual([isError, String(text).startsWith('Input validation error')], [true, true]);
});

test('AC1: an agent asks by words as long as a question', async () => {
  const words = 'k'.repeat(200);
  const nothing = `Nothing is found: no task that may be seen holds «${words}»`;
  assert.deepEqual(await answerOf(await finding(), 'find_tasks', { words }), { total: 0, nothing, tasks: [] });
});

test('AC1: an agent let in to read alone finds tasks too', async () => {
  const call = callerOf(await tasking({ role: 'manager' }, 'read'));
  const [isError] = await call('find_tasks', { words: 'checkout' });
  assert.equal(isError, false);
});

test('AC1, AC2, AC3: a client is told how tasks are found, in what order, and how the next ones are asked for', async () => {
  const names = 'each by its id or its name (read_statuses_and_types)';
  assert.deepEqual(await told('find_tasks'), [
    'Finds tasks by words, by what they are, or by both, a tracker’s too as far as Vikha reads them, and answers with a short line for each; read_task gives one whole. Every word must be in the task, in any case and as a part of a longer word too: in its title, labels, criteria, description or comments; a key finds its task. Those closest to the words come first, then the higher priority by the order of the workspace’s own, then the older. Any value of one filter will do, all the filters given must hold, and with none every task is found. total says how many there are; next, when there are more, what to ask beside the same for the next ones; once you changed any of them, ask from skip 0 again, or one is passed over. A line says the status and the type as the workspace calls them and leaves out what the task does not have; waitsOn names the tasks not finished that hold it up. unknown says what was named and is not known, nothing why no task is found.',
    {
      words: 'Words that must all be in the task, or its key',
      projects: 'Projects, each by its id, its name, its code or a former name',
      statuses: `Only tasks in these statuses, ${names}`,
      types: `Only tasks of these types, ${names}`,
      priorities: `Only tasks of these priorities, ${names}`,
      labels: 'Only tasks with any of these labels',
      epics: 'Only tasks under these milestones, each by its key or its title',
      people: 'Only tasks these people do, each by the id or the name (read_people)',
      waitsOnNothing:
        'true: only those not finished that wait on no task and in no status that means waiting or blocked',
      limit: 'How many tasks to answer with, fifty at most',
      skip: 'How many of those found to pass over, as next says',
    },
    [],
  ]);
});
