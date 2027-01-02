// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change over MCP told in short and yet in full: every field a read of the task says otherwise after it is among those
 * its answer says changed, and no other is.
 *
 * @remarks
 * A status, a type and a priority are one field each, by whatever names a read says them. What a read tells of the past, the
 * history and the keys a task had, is no field of it.
 */
import assert from 'node:assert/strict';
import { canonical } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { KEY } from '../agent.ts';
import { tasking } from '../tasking.ts';
import { AGREED, answerOf, harborAgent, makeFullTask, shortOf, wholeTask } from '../taskingAgent.ts';
import { callerOf, type Calling } from '../workingAgent.ts';

/** What a read says beside the fields of a task: its status, its type and its priority once more, what is past and its links. */
const BESIDE = [
  'cat',
  'column',
  'state',
  'statusName',
  'kind',
  'kindName',
  'priorityName',
  'history',
  'formerKeys',
  'blocks',
];

/** What a change is answered with, as far as these tests read it. */
const CHANGED = z.object({
  task: z.object({ key: z.string(), changed: z.record(z.string(), z.unknown()) }),
});

/** What has this task wait for the end of the one saved. */
const waiting = (from: string): object => ({ add: [{ kind: 'startAfterEnd', from, to: 'self' }] });

/**
 * «Harbor» of a second milestone with a task under it too, a task under the first one that says all it can, and a
 * sub-task the full one waits for; a second status means blocked, and «Pier» works with `high`, called «Must»,
 * and `low` alone.
 */
async function harborOfTwo(): Promise<Calling> {
  const dana = await tasking();
  const call = await harborAgent(dana);
  const owner = callerOf(dana, KEY);
  await owner('add_status', { name: 'Stuck', means: 'blocked', ...AGREED });
  await owner('change_priority', { priority: 'high', name: 'Must', ...AGREED });
  await owner('choose_priorities', { project: 'Pier', priorities: ['high', 'low'], first: 'low', ...AGREED });
  await answerOf(call, 'create_task', { title: 'Opening', project: 'Harbor', type: 'epic' });
  await answerOf(call, 'create_task', { title: 'Berth', project: 'Harbor', parent: 'HARB-4' });
  await answerOf(call, 'create_task', { ...makeFullTask(), parent: 'HARB-1' });
  await answerOf(call, 'create_task', { title: 'Rope', project: 'Harbor', parent: 'HARB-2', links: waiting('HARB-6') });
  return call;
}

/** What is said of a task, field by field. */
type Fields = Readonly<Record<string, unknown>>;

/** What an answer says of a task's fields alone, its status, its type and its priority by the workspace's own name where they have one. */
function fieldsOf(said: Fields): Map<string, unknown> {
  const { statusName, kindName, priorityName } = said;
  const names = new Map([
    ['status', statusName],
    ['type', kindName],
    ['priority', priorityName],
  ]);
  const told = Object.entries(said).filter(([field]) => !BESIDE.includes(field));
  return new Map(told.map(([field, value]) => [field, names.get(field) ?? value]));
}

/** What this change of the task is said to change, and what a read of it says otherwise after it: null for nothing. */
async function toldAndRead(call: Calling, task: string, said: object): Promise<readonly [Fields, Fields]> {
  const before = fieldsOf(await wholeTask(call, task));
  const { key, changed } = CHANGED.parse(await shortOf(call, 'change_task', { task, ...said })).task;
  const after = fieldsOf(await wholeTask(call, key));
  const all = [...new Set([...before.keys(), ...after.keys()])];
  const read = all.map((field) => [field, before.get(field) ?? null, after.get(field) ?? null] as const);
  const otherwise = read.filter(([, was, is]) => canonical(was) !== canonical(is)).map(([field, , is]) => [field, is]);
  return [Object.fromEntries(fieldsOf(changed)), Object.fromEntries(otherwise)];
}

test.each<[string, string, readonly object[]]>([
  [
    'blocked, freed and blocked again, in one status and another',
    'HARB-2',
    [
      ...[{ status: 'Blocked', blockedNote: 'Bank' }, { status: 'In Review' }],
      ...[{ status: 'Blocked' }, { status: 'Stuck' }, { status: 'Done' }],
    ],
  ],
  [
    'of hours canceled before its start, begun, and canceled at work',
    'HARB-3',
    [{ estimate: 8 }, { status: 'Canceled' }, { status: 'In Progress' }, { remaining: 3 }, { status: 'Canceled' }],
  ],
  ['of hours canceled and taken back', 'HARB-3', [{ estimate: 8, status: 'Canceled' }, { status: 'To Do' }]],
  ['sent under a task of another milestone', 'HARB-3', [{ parent: 'HARB-5' }, { parent: 'HARB-2' }]],
  ['sent under another milestone and under none', 'HARB-2', [{ parent: 'HARB-4' }, { parent: null }]],
  [
    'sent to another project with what it blocks and what blocks it',
    'HARB-2',
    [{ parent: null, links: waiting('HARB-6') }, { project: 'Pier' }],
  ],
  [
    'sent to another project from one it blocks',
    'HARB-2',
    [{ parent: null, links: waiting('HARB-5') }, { project: 'Pier' }],
  ],
  [
    'linked and sent to another project at once',
    'HARB-2',
    [{ parent: null, project: 'Pier', links: waiting('HARB-6') }],
  ],
  [
    'of days said of its work, and given back to Vikha',
    'HARB-2',
    [
      ...[{ status: 'Done' }, { closed: '2026-12-02' }, { began: '2026-12-01' }, { began: null, closed: null }],
      ...[
        { status: 'In Progress', began: '2026-12-02' },
        { status: 'Done', closed: '2026-12-02' },
      ],
    ],
  ],
  [
    'given another priority, the one of a new task, and sent where neither is worked with',
    'HARB-2',
    [{ priority: 'low' }, { priority: 'Must' }, { priority: null }, { parent: null, project: 'Pier' }],
  ],
  ['made a milestone', 'HARB-6', [{ type: 'epic', parent: null }]],
  ['taken back for the agents and off them', 'HARB-6', [{ agents: null }, { agents: false }]],
  ['saying again what it said', 'HARB-6', [{ title: 'Book', priority: 'high' }]],
])('AC2: a task %s has every field a read says otherwise told, and no other', async (_what, task, changes) => {
  const call = await harborOfTwo();
  const [told, read]: [Fields[], Fields[]] = [[], []];
  for (const said of changes) {
    const [answered, otherwise] = await toldAndRead(call, task, said);
    told.push(answered);
    read.push(otherwise);
  }
  assert.deepEqual(told, read);
});
