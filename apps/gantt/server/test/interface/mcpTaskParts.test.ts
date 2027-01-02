// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha read by an agent in parts: those it names, with how much there is of the rest, or the whole of it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { tasking } from '../tasking.ts';
import { answerOf, harborAgent, makeFullTask, wholeTask } from '../taskingAgent.ts';
import { callerOf, type Calling } from '../workingAgent.ts';

/** What a read in parts answers: the task, its links and how many entries each part left out has. */
const IN_PARTS = z.strictObject({ task: z.looseObject({}), links: z.array(z.unknown()), leftOut: z.looseObject({}) });

/** «Harbor» with a fourth task of a description, two criteria, three comments and one line of history. */
async function harborTold(): Promise<Calling> {
  const call = await harborAgent(await tasking());
  await answerOf(call, 'create_task', makeFullTask());
  for (const text of ['Ready?', 'Yes', 'Go']) await answerOf(call, 'comment_task', { task: 'HARB-4', text });
  await answerOf(call, 'change_task', { task: 'HARB-4', due: '2026-12-20' });
  return call;
}

/** What the agent reads of the task when it names these parts. */
async function partsRead(call: Calling, task: string, parts: readonly string[]): Promise<z.infer<typeof IN_PARTS>> {
  return IN_PARTS.parse(await answerOf(call, 'read_task', { task, parts }));
}

test.each<[string, string[], string[], object]>([
  ['the criteria', ['criteria'], ['description', 'comments', 'history'], { description: 1, comments: 3, history: 1 }],
  ['the comments', ['comments'], ['description', 'criteria', 'history'], { description: 1, criteria: 2, history: 1 }],
  ['two of them', ['history', 'description'], ['criteria', 'comments'], { criteria: 2, comments: 3 }],
  ['all four', ['description', 'criteria', 'comments', 'history'], [], {}],
])('AC5: a task read for %s has its own fields and those, and how much there is of the rest', async (...row) => {
  const [, parts, without, leftOut] = row;
  const call = await harborTold();
  const whole = Object.entries(await wholeTask(call, 'HARB-4'));
  const own = Object.fromEntries(whole.filter(([field]) => !without.includes(field)));
  assert.deepEqual(await partsRead(call, 'harb-4', parts), { task: own, links: [], leftOut });
});

test('AC5: a part with nothing in it is left out as of no entries', async () => {
  const call = await harborAgent(await tasking());
  const { leftOut } = await partsRead(call, 'HARB-1', ['comments']);
  assert.deepEqual(leftOut, { description: 0, criteria: 0, history: 0 });
});

test('AC5: of a task of a tracker nothing is said of the parts Vikha does not read there', async () => {
  const call = callerOf(await tasking());
  const { task, leftOut } = await partsRead(call, 'AC-2', ['comments']);
  assert.deepEqual([task['key'], 'comments' in task, leftOut], ['AC-2', false, { history: 1 }]);
});

test('AC5: a task read with no part named is told whole, and a part there is none of is refused', async () => {
  const call = await harborTold();
  const whole = await answerOf(call, 'read_task', { task: 'HARB-4' });
  const { task } = z.strictObject({ task: z.looseObject({}), links: z.array(z.unknown()) }).parse(whole);
  assert.partialDeepStrictEqual(task, {
    ...{ description: 'Both cards', criteria: ['A card is charged', 'So is a second'] },
    ...{ comments: [{ text: 'Ready?' }, { text: 'Yes' }, { text: 'Go' }], history: [{ field: 'due' }] },
  });
  assert.deepEqual(await answerOf(call, 'read_task', { task: 'HARB-4', parts: [] }), whole);
  const [isError, why] = await call('read_task', { task: 'HARB-4', parts: ['title'] });
  assert.deepEqual([isError, String(why).startsWith('Input validation error')], [true, true]);
});
