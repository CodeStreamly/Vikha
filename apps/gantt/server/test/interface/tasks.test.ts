// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha over HTTP (#28): made, changed and commented on by who may edit tasks, each answered as the
 * plan opened next shows it; each refusal with its status, its field and its kind, and nothing kept.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), «dev-1» of the plan; «Harbor» and «Pier» are kept in Vikha, everything else is
 * the fixtures' tracker's.
 */
import assert from 'node:assert/strict';
import type { Access, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeAdding, makeAsked, makeMaker } from '../ownProjects.ts';
import { makeAskedOnce, makeTaskAdding, makeTaskChanging, PLAN_ALONE, TASKS_ALONE } from '../ownTasks.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** A manager who sees every project. */
const ALL: Partial<WorkspaceMember> = { role: 'manager' };

/** One who sees «Harbor» alone. */
const HARBOR: Partial<WorkspaceMember> = { role: 'manager', access: { projects: ['harbor'] } };

/** Dana's client over a workspace that keeps «Harbor» and «Pier», with the services it is served by. */
async function tasking(dana: Partial<WorkspaceMember> = ALL): Promise<DanasClient> {
  const { plan, projects, tasks } = await services(folder(), new KeptReports());
  for (const name of ['Harbor', 'Pier']) await projects.add(makeMaker(), makeAsked({ name }), makeAdding());
  return danasClient('propose', { dana, swapped: { plan, projects, tasks } });
}

/** What Dana is answered to this body at this path under the tasks. */
async function sent({ fetch }: DanasClient, path: string, body: object): Promise<[number, unknown]> {
  const answer = await fetch(fromDana(posted(`/api/tasks${path}`, body)));
  return read(answer);
}

/** A task of an answer or of a plan, by what these tests ask of it. */
const TASK = z.looseObject({ key: z.string() });

/** The task Dana is answered with, 200 said. */
async function saved(dana: DanasClient, path: string, body: object): Promise<z.infer<typeof TASK>> {
  const [status, answer] = await sent(dana, path, body);
  assert.deepEqual([status, answer], [200, answer]);
  return z.object({ task: TASK }).parse(answer).task;
}

/** The task of this key in the plan Dana opens; undefined when it is not there. */
async function opened(dana: DanasClient, key: string): Promise<z.infer<typeof TASK> | undefined> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const { plan } = z.object({ plan: z.object({ items: z.array(TASK) }) }).parse(answer);
  return plan.items.find((item) => item.key === key);
}

test('AC1, AC2: a milestone, a task and a sub-task are made one after another and are on the plan opened next', async () => {
  const dana = await tasking();
  const over = await saved(dana, '', makeTaskAdding({ kind: 'epic', title: 'Launch' }));
  const task = await saved(dana, '', makeTaskAdding({ parent: over.key, ai: true, due: '2026-12-20' }));
  const sub = await saved(
    dana,
    '',
    makeTaskAdding({ kind: 'subtask', parent: task.key, estimate: 8, state: 'progress' }),
  );
  assert.deepEqual([over.key, task.key, sub.key], ['ACME-1', 'ACME-2', 'ACME-3']);
  assert.deepEqual([task['epic'], task['ai'], task['due']], ['ACME-1', true, '2026-12-20']);
  assert.deepEqual([sub['estimate'], sub['estimateAt'], sub['remaining']], [8, '2026-12-03', 8]);
  assert.deepEqual([await opened(dana, 'ACME-1'), await opened(dana, 'ACME-3')], [over, sub]);
});

test('AC3: a change is answered with its line, by the person the server knows', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const changed = await saved(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }, 'agreed'));
  const saying = { by: 'dev-1', at: '2026-12-03T20:15', comment: 'agreed' };
  const line = { field: 'title', from: 'Checkout', to: 'Pay', ...saying };
  assert.deepEqual([changed['title'], changed['history']], ['Pay', [line]]);
});

test('AC1, AC3: a task and a change asked for again are answered 200 as they are, with nothing kept twice', async () => {
  const dana = await tasking();
  const once = makeAskedOnce();
  const [first, second] = [await saved(dana, '', once), await saved(dana, '', once)];
  assert.deepEqual(second, first);
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  const [changed, again] = [await saved(dana, '/ACME-1', change), await saved(dana, '/ACME-1', change)];
  assert.deepEqual([again, await opened(dana, 'ACME-2')], [changed, undefined]);
});

test('AC4: a comment and an answer to it are kept with their author and their time, in one thread', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  await saved(dana, `/${key}/comments`, { text: ' Ready? ' });
  const { comments } = await saved(dana, `/${key}/comments`, { text: 'Yes', to: 'said-1' });
  const said = { by: 'dev-1', at: '2026-12-03T20:15' };
  assert.deepEqual(comments, [
    { id: 'said-1', text: 'Ready?', ...said },
    { id: 'said-2', text: 'Yes', to: 'said-1', ...said },
  ]);
});

test('AC5: a task cancelled is closed that day with its history, and reopened is open again', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const off = await saved(dana, `/${key}`, makeTaskChanging({ state: 'todo' }, { state: 'canceled' }));
  const on = await saved(dana, `/${key}`, makeTaskChanging({ state: 'canceled' }, { state: 'todo' }));
  assert.deepEqual([off['status'], off['cat'], off['closed']], ['Canceled', 'done', '2026-12-03']);
  assert.deepEqual([on['status'], on['cat'], on['closed']], ['To Do', 'todo', null]);
  assert.equal(z.array(z.unknown()).parse(on['history']).length, 2);
});

test('AC6: a field that may not be so is answered 422 with its name and its kind, and nothing is kept', async () => {
  const dana = await tasking();
  const [status, answer] = await sent(dana, '', makeTaskAdding({ title: ' ' }));
  assert.deepEqual([status, answer], [422, { error: 'It is required', field: 'title', kind: 'empty' }]);
  assert.equal(await opened(dana, 'ACME-1'), undefined);
  assert.equal((await saved(dana, '', makeTaskAdding())).key, 'ACME-1');
});

test('AC6: a change over one somebody else made is answered 409 with the task as it is now', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const now = await saved(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  const [status, answer] = await sent(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Cart' }));
  const { kind, task } = z.object({ kind: z.string(), task: TASK }).parse(answer);
  assert.deepEqual([status, kind, task], [409, 'changed', now]);
});

test.each(['', '/ACME-1', '/ACME-1/comments'])(
  'AC6: one who may edit neither the tasks nor the chart is answered 403 at %j',
  async (path) => {
    const dana = await tasking({ role: 'manager', access: { areas: { tasks: 'view', chart: 'view' } } });
    const [status] = await sent(dana, path, makeTaskAdding());
    assert.equal(status, 403);
  },
);

test.each<[string, Access, string, string]>([
  ['the chart and not the tasks', PLAN_ALONE, 'epic', 'task'],
  ['the tasks and not the chart', TASKS_ALONE, 'task', 'epic'],
])('one who may edit %s makes, changes and comments on what is theirs alone', async (_name, access, theirs, not) => {
  const dana = await tasking();
  const [own, other] = [
    await saved(dana, '', makeTaskAdding({ kind: theirs })),
    await saved(dana, '', makeTaskAdding({ kind: not })),
  ];
  await dana.setDana({ role: 'member', access });
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  const statusOf = async (path: string, body: object): Promise<number> => (await sent(dana, path, body))[0];
  assert.deepEqual(
    [
      await statusOf('', makeTaskAdding({ kind: theirs })),
      await statusOf(`/${own.key}`, change),
      await statusOf(`/${own.key}/comments`, { text: 'Hi' }),
      await statusOf('', makeTaskAdding({ kind: not })),
      await statusOf(`/${other.key}`, change),
      await statusOf(`/${other.key}/comments`, { text: 'Hi' }),
    ],
    [200, 200, 200, 403, 403, 403],
  );
  assert.deepEqual(await opened(dana, other.key), other);
});

test('one who may not change the milestones is told so', async () => {
  const dana = await tasking({ role: 'member' });
  const answer = await sent(dana, '', makeTaskAdding({ kind: 'epic' }));
  assert.deepEqual(answer, [403, { error: 'You may not change the milestones of this workspace' }]);
});

test('AC6: a body of another shape is answered 400', async () => {
  const dana = await tasking();
  const paths = [
    ['', {}],
    ['/ACME-1', { task: {}, was: {}, comment: null }],
    ['/ACME-1/comments', { text: ' ' }],
  ] as const;
  const answers = await Promise.all(paths.map(([path, body]) => sent(dana, path, body)));
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 400, 400],
  );
});

test('AC6: a task and a project one does not see are answered 404 as ones there are none of', async () => {
  const dana = await tasking(HARBOR);
  const { key } = await saved(dana, '', makeTaskAdding());
  const elsewhere = await sent(dana, '', makeTaskAdding({ project: 'pier' }));
  const comment = await sent(dana, '/ACME-404/comments', { text: 'Hi' });
  const change = await sent(dana, '/ACME-404', makeTaskChanging({ title: 'A' }, { title: 'B' }));
  const [gone, move] = [
    'no task or project ACME-404 on the chart',
    await sent(dana, `/${key}`, makeTaskChanging({ project: 'harbor' }, { project: 'pier' })),
  ];
  assert.deepEqual(
    [elsewhere, comment, change, move],
    [
      [404, { error: 'no task or project pier on the chart' }],
      [404, { error: gone }],
      [404, { error: gone }],
      [404, { error: 'no task or project pier on the chart' }],
    ],
  );
});

test('AC6: a tracker’s task is neither changed nor commented on here', async () => {
  const dana = await tasking();
  const refused = { error: 'The tasks of that project are kept elsewhere', field: 'project', kind: 'project' };
  assert.deepEqual(await sent(dana, '/AC-2', makeTaskChanging({ title: 'A' }, { title: 'B' })), [422, refused]);
  assert.deepEqual(await sent(dana, '/AC-2/comments', { text: 'Hi' }), [422, refused]);
});

test('AC3: a task may block a tracker’s that is on the chart, and none there is none of', async () => {
  const dana = await tasking();
  const blocking = await saved(dana, '', makeTaskAdding({ blocks: ['AC-2'] }));
  assert.deepEqual(blocking['blocks'], ['AC-2']);
  const [status, answer] = await sent(dana, '', makeTaskAdding({ blocks: ['AC-404'] }));
  assert.deepEqual([status, answer], [404, { error: 'no task or project AC-404 on the chart' }]);
});
