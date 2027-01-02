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
import type { MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { makeAskedOnce, makeTaskAdding, makeTaskChanging, PLAN_ALONE, TASKS_ALONE } from '../ownTasks.ts';
import { HARBOR, makeBlocking, opened, saved, sent, TASK, tasking } from '../tasking.ts';

test('AC1, AC2: a milestone, a task and a sub-task are made one after another and are on the plan opened next', async () => {
  const dana = await tasking();
  const over = await saved(dana, '', makeTaskAdding({ kind: 'epic', title: 'Launch' }));
  const task = await saved(dana, '', makeTaskAdding({ parent: over.key, ai: true, due: '2026-12-20' }));
  const sub = await saved(
    dana,
    '',
    makeTaskAdding({ kind: 'subtask', parent: task.key, estimate: 8, state: 'progress' }),
  );
  assert.deepEqual([over.key, task.key, sub.key], ['HARB-1', 'HARB-2', 'HARB-3']);
  assert.deepEqual([task['epic'], task['ai'], task['due']], ['HARB-1', true, '2026-12-20']);
  assert.deepEqual([sub['estimate'], sub['estimateAt'], sub['remaining']], [8, '2026-12-03', 8]);
  assert.deepEqual([await opened(dana, 'HARB-1'), await opened(dana, 'HARB-3')], [over, sub]);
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
  const asked = makeAskedOnce();
  const once = { ...asked, task: { ...asked.task, title: ' Checkout ' } };
  const [first, second] = [await saved(dana, '', once), await saved(dana, '', once)];
  assert.deepEqual([first['title'], second], ['Checkout', first]);
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  const [changed, again] = [await saved(dana, '/HARB-1', change), await saved(dana, '/HARB-1', change)];
  assert.deepEqual([again, await opened(dana, 'HARB-2')], [changed, undefined]);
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

test('AC6: an id given to a task called otherwise, or to one no more seen, makes nothing and names no task', async () => {
  const dana = await tasking();
  const once = makeAskedOnce();
  await saved(dana, '', once);
  const other = await sent(dana, '', { ...once, task: { ...once.task, title: 'Cart' } });
  await dana.setDana({ role: 'manager', access: { projects: ['pier'] } });
  const unseen = await sent(dana, '', { ...once, task: { ...once.task, project: 'pier' } });
  const refused = [422, { error: 'This id was already given to another task: ask with a new one' }];
  assert.deepEqual([other, unseen], [refused, refused]);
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
  assert.equal(await opened(dana, 'HARB-1'), undefined);
  assert.equal((await saved(dana, '', makeTaskAdding())).key, 'HARB-1');
});

test('AC6: a change over one somebody else made is answered 409 with the task as it is now', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const now = await saved(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  const [status, answer] = await sent(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Cart' }));
  const { kind, task } = z.object({ kind: z.string(), task: TASK }).parse(answer);
  assert.deepEqual([status, kind, task], [409, 'changed', now]);
});

test('AC6: one who may change neither the tasks nor the plan is answered 403 to a new task and to one of somebody else', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  await dana.setDana({ role: 'manager', access: { areas: { tasks: 'view', chart: 'view' } } });
  const [added, changed, said] = [
    await sent(dana, '', makeTaskAdding()),
    await sent(dana, `/${key}`, makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' })),
    await sent(dana, `/${key}/comments`, { text: 'Hi' }),
  ];
  assert.deepEqual([added[0], changed[0], said[0]], [403, 403, 403]);
});

test.each<[string, MemberAccess, string, string]>([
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
    ['/HARB-1', { task: {}, was: {}, comment: null }],
    ['/HARB-1/comments', { text: ' ' }],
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
  const comment = await sent(dana, '/HARB-404/comments', { text: 'Hi' });
  const change = await sent(dana, '/HARB-404', makeTaskChanging({ title: 'A' }, { title: 'B' }));
  const [gone, move] = [
    'no task or project HARB-404 on the chart',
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

test('AC6: a tracker’s task waits for none kept here, and one there is none of is none to link', async () => {
  const dana = await tasking();
  const [refused, told] = await sent(dana, '', makeBlocking(['AC-3']));
  assert.partialDeepStrictEqual([refused, told], [422, { kind: 'tracker' }]);
  const [status, answer] = await sent(dana, '', makeBlocking(['AC-404']));
  assert.deepEqual(
    [status, answer],
    [404, { error: 'One of the two tasks, the link or its kind is not here', kind: 'gone' }],
  );
});
