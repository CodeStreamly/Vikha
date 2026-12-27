// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha over MCP (#28): an agent makes, changes, comments on and reads one for its person, by what
 * people call things, signed as an agent's; each refusal in its own words, with nothing kept.
 *
 * @remarks
 * Dana is «dev-1» of the plan; «Harbor» and «Pier» are kept in Vikha, everything else is the fixtures' tracker's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { KEY } from '../agent.ts';
import { makeAskedOnce } from '../ownTasks.ts';
import { tasking } from '../tasking.ts';
import { AGREED, makeSigned } from '../taskingAgent.ts';
import { callerOf, type Calling } from '../workingAgent.ts';

/** A tool's answer with a task. */
const ANSWER = z.object({ task: z.looseObject({ key: z.string() }) });

/** How the line of a change, or a comment, of Dana's agent is signed. */
const SIGNED = { by: 'dev-1', at: '2026-12-03T20:15', agent: 'Agent' };

/** The task the tool answers with, nothing refused. */
async function saved(call: Calling, name: string, args: object): Promise<z.infer<typeof ANSWER>['task']> {
  const [isError, answer] = await call(name, { ...makeSigned(name), ...args });
  assert.deepEqual([isError, answer], [false, answer]);
  return ANSWER.parse(answer).task;
}

/** Dana's agent over «Harbor» with a milestone, a task under it and a sub-task under that. */
async function harbor(): Promise<Calling> {
  const call = callerOf(await tasking());
  await saved(call, 'create_task', { title: 'Launch', project: 'Harbor', type: 'epic' });
  await saved(call, 'create_task', { title: 'Cart', project: 'Harbor', parent: 'ACME-1' });
  await saved(call, 'create_task', { title: 'Form', project: 'Harbor', parent: 'ACME-2' });
  return call;
}

test('AC2: a title and a project are enough: the task is to be started, and a sub-task when it is under a task', async () => {
  const call = await harbor();
  const [over, task, sub] = [
    await saved(call, 'read_task', { task: 'ACME-1' }),
    await saved(call, 'read_task', { task: 'ACME-2' }),
    await saved(call, 'read_task', { task: 'ACME-3' }),
  ];
  assert.deepEqual(
    [over, task, sub].map(({ title, type, status, parent }) => [title, type, status, parent]),
    [
      ['Launch', 'epic', 'To Do', null],
      ['Cart', 'task', 'To Do', 'ACME-1'],
      ['Form', 'subtask', 'To Do', 'ACME-2'],
    ],
  );
  assert.deepEqual([over['project'], task['history'], task['comments']], ['harbor', [], []]);
});

test('AC2: every field said is kept, a type and a status by the names people use', async () => {
  const call = await harbor();
  const said = { description: 'Both cards', criteria: ['A card is charged'], due: '2026-12-20', assignee: 'dev-1' };
  const named = { project: 'harbor', type: 'Bug', status: ' in review ', blocks: ['acme-2'] };
  const made = await saved(call, 'create_task', { title: 'Pay', ...said, ...named });
  assert.partialDeepStrictEqual(made, { ...said, kind: 'bug', state: 'review', status: 'In Review' });
  assert.deepEqual([made['blocks'], await saved(call, 'read_task', { task: 'acme-4' })], [['ACME-2'], made]);
});

test('AC2: one asked for twice under one id is made once', async () => {
  const call = callerOf(await tasking());
  const once = { title: 'Cart', project: 'Harbor', id: makeAskedOnce().id };
  const [first, again] = [await saved(call, 'create_task', once), await saved(call, 'create_task', once)];
  const [next, after] = [
    await saved(call, 'create_task', { title: 'Cart', project: 'Harbor' }),
    await saved(call, 'create_task', { title: 'Cart', project: 'Harbor' }),
  ];
  assert.deepEqual([first.key, again, next.key, after.key], ['ACME-1', first, 'ACME-2', 'ACME-3']);
});

test('AC3: a change names only its fields, and its lines say from what, to what, why and through whom', async () => {
  const call = await harbor();
  const changed = await saved(call, 'change_task', {
    task: 'acme-2',
    status: 'Done',
    title: 'Pay',
    comment: 'shipped',
  });
  const signed = { ...SIGNED, comment: 'shipped' };
  assert.deepEqual(changed['history'], [
    { field: 'title', from: 'Cart', to: 'Pay', ...signed },
    { field: 'status', from: 'To Do', to: 'Done', fromMeans: 'todo', toMeans: 'done', ...signed },
  ]);
  assert.deepEqual([changed['parent'], changed['closed']], ['ACME-1', '2026-12-03']);
  assert.deepEqual(await saved(call, 'change_task', { task: 'ACME-2', status: 'Done', title: 'Pay' }), changed);
});

test('AC3: the type and the place are changed by their names, and null takes a task from under its milestone', async () => {
  const call = await harbor();
  const bug = await saved(call, 'change_task', { task: 'ACME-2', type: 'Bug' });
  const alone = await saved(call, 'change_task', { task: 'ACME-2', parent: null });
  const moved = await saved(call, 'change_task', { task: 'ACME-2', project: 'PIER' });
  assert.deepEqual([bug['kind'], bug['parent']], ['bug', 'ACME-1']);
  assert.deepEqual([alone['kind'], alone['parent'], moved['project']], ['bug', null, 'pier']);
});

test('AC4: a comment and an answer to it are signed as the agent’s for its person, in one thread', async () => {
  const call = await harbor();
  const asked = { id: 'said-1', text: 'Ready?', ...SIGNED };
  const answer = { id: 'said-2', text: 'Yes', to: 'said-1', ...SIGNED };
  const first = await saved(call, 'comment_task', { task: 'acme-2', text: ' Ready? ' });
  const second = await saved(call, 'comment_task', { task: 'ACME-2', text: 'Yes', to: 'said-1' });
  assert.deepEqual([first['comments'], second['comments']], [[asked], [asked, answer]]);
});

test('AC5: a task cancelled keeps its history, and is opened again', async () => {
  const call = await harbor();
  const off = await saved(call, 'change_task', { task: 'ACME-2', status: 'canceled' });
  assert.deepEqual([off['cat'], off['closed']], ['done', '2026-12-03']);
  const { cat, closed, history } = await saved(call, 'change_task', { task: 'ACME-2', status: 'todo' });
  assert.deepEqual([cat, closed], ['todo', null]);
  assert.partialDeepStrictEqual(history, [{ to: 'Canceled' }, { from: 'Canceled', to: 'To Do' }]);
});

test.each<[string, string, object, string]>([
  ['a type by the word the agent has for it', 'change_task', { task: 'ACME-2', type: 'epic' }, 'type: '],
  [
    'a status by the word the agent has for it',
    'create_task',
    { title: 'Q', project: 'Harbor', status: 'x' },
    'No status',
  ],
  ['a field by the name of the form', 'change_task', { task: 'ACME-2', title: ' ' }, 'title: It is required'],
  [
    'a person not on the plan with where their ids are',
    'change_task',
    { task: 'ACME-2', assignee: 'zed' },
    'assignee: Nobody on the plan has this id: read_people gives them',
  ],
  ['a change of nothing', 'change_task', { task: 'ACME-2' }, 'Name at least one field to change'],
  [
    'a task there is none of',
    'read_task',
    { task: 'ACME-9' },
    'No task or project «ACME-9» among those that may be seen',
  ],
  [
    'a parent there is none of',
    'change_task',
    { task: 'ACME-2', parent: 'ZZ-9' },
    'No task or project «ZZ-9» among those that may be seen',
  ],
  [
    'a task of the tracker',
    'change_task',
    { task: 'AC-2', title: 'Q' },
    'project: The tasks of that project are kept elsewhere',
  ],
  ['a comment on a task of the tracker', 'comment_task', { task: 'AC-2', text: 'Q' }, 'project: The tasks of'],
  [
    'a field a making does not have',
    'create_task',
    { title: 'Pay', project: 'Harbor', kind: 'epic' },
    'Input validation error: Invalid arguments for tool create_task: Unrecognized key: "kind"',
  ],
  [
    'a field a change does not have',
    'change_task',
    { task: 'ACME-2', title: 'Pay', state: 'done' },
    'Input validation error: Invalid arguments for tool change_task: Unrecognized key: "state"',
  ],
  [
    'a reason beside a comment',
    'comment_task',
    { task: 'ACME-2', text: 'Ready?', comment: 'agreed' },
    'Input validation error: Invalid arguments for tool comment_task: Unrecognized key: "comment"',
  ],
])('AC6: %s is told, and nothing is kept', async (_name, tool, args, words) => {
  const call = await harbor();
  const before = await call('read_task', { task: 'ACME-2' });
  const [isError, answer] = await call(tool, { ...makeSigned(tool), ...args });
  assert.deepEqual([isError, z.string().parse(answer).slice(0, words.length)], [true, words]);
  assert.deepEqual(await call('read_task', { task: 'ACME-2' }), before);
  assert.equal((await call('read_task', { task: 'ACME-4' }))[0], true);
});

test('AC2: an id given to a task called otherwise makes nothing, and says to ask with another', async () => {
  const call = callerOf(await tasking());
  const once = { title: 'Cart', project: 'Harbor', id: makeAskedOnce().id, ...AGREED };
  await call('create_task', once);
  const answer = await call('create_task', { ...once, title: 'Pay' });
  assert.deepEqual(answer, [true, 'This id was already given to another task: ask with a new one']);
});

test('AC6: a status the type does not go through is told by the word the agent has for it', async () => {
  const dana = await tasking();
  const type = { name: 'Research', level: 'task', statuses: ['todo', 'done'], ...AGREED };
  await callerOf(dana, KEY)('add_type', type);
  const asked = { title: 'Ask', project: 'Harbor', type: 'research', ...AGREED };
  const made = async (status: string) => callerOf(dana)('create_task', { ...asked, status });
  assert.deepEqual(await made('In Review'), [true, 'status: Tasks of this type do not go through this status']);
  assert.partialDeepStrictEqual(await made('Done'), [false, { task: { kindName: 'Research', status: 'Done' } }]);
});

test('AC6: an owner not on the plan is told as an assignee is', async () => {
  const [, answer] = await (await harbor())('change_task', { task: 'ACME-1', owner: 'zed', ...AGREED });
  assert.equal(answer, 'owner: Nobody on the plan has this id: read_people gives them');
});
