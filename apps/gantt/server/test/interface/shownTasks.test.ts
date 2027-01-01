// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A status, a type or a priority removed over HTTP with an answer for each task the person was shown: the tasks moved in
 * one step with the list, each refusal in its order with nothing kept, and a body that carries ten thousand keys (#821).
 *
 * @remarks
 * Dana signs in (`test/ranking.ts`); «Harbor» and «Pier» are kept in Vikha.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, USUAL_WORK, type TasksShown } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { read, toCopy } from '../authorizing.ts';
import { fromDana, type DanasClient } from '../grantPeople.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { makeChoice, makePriorityGiven, makePriorityRemoved } from '../priorities.ts';
import { gives, makeGiveBody, ranked, rankedTasks, ranks, SETTING, wordless } from '../ranking.ts';
import { saved, tasking } from '../tasking.ts';
import { makeStatusRemoved, makeTypeAdded, makeTypeRemoved, statusCalled, typeCalled } from '../work.ts';

/** `high` as every workspace starts with it. */
const HIGH = USUAL_PRIORITIES.priorities.find(({ id }) => id === 'high') ?? assert.fail('no «high»');

/** Where the tasks of a plan stand. */
const STOOD = z.object({
  plan: z.object({
    work: z.object({ statuses: z.array(z.object({ id: z.string() })) }),
    items: z.array(z.object({ key: z.string(), kind: z.string().optional(), state: z.string().optional() })),
  }),
});

/** Each task kept in Vikha of the plan Dana opens with its type and status, and the statuses there are. */
async function stood(dana: DanasClient): Promise<{ readonly tasks: unknown; readonly statuses: readonly string[] }> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const { items, work } = STOOD.parse(answer).plan;
  const own = items.filter(({ state }) => state !== undefined);
  return {
    tasks: Object.fromEntries(own.map(({ key, kind, state }) => [key, [kind, state]])),
    statuses: work.statuses.map(({ id }) => id),
  };
}

/** `review` removed, its tasks going to `progress` unless said otherwise. */
const reviewGone = (shown: TasksShown | object = {}, to: string | null = 'progress'): object => ({
  ...makeStatusRemoved(statusCalled(USUAL_WORK, 'review'), to),
  ...shown,
});

/** Dana over a task just made and two in review. */
async function reviewing(): Promise<DanasClient> {
  const dana = await tasking(SETTING);
  for (const state of ['todo', 'review', 'review']) await saved(dana, '', makeTaskAdding({ state }));
  return dana;
}

test('#821 AC2 AC5: a status is removed with its tasks, each where it was told to go', async () => {
  const dana = await reviewing();
  const [status] = await ranks(dana, reviewGone({ each: { 'HARB-3': { to: 'done' } }, seen: ['HARB-3', 'HARB-2'] }));
  const { tasks, statuses } = await stood(dana);
  assert.deepEqual([status, statuses.includes('review')], [200, false]);
  assert.deepEqual(tasks, { 'HARB-1': ['task', 'todo'], 'HARB-2': ['task', 'progress'], 'HARB-3': ['task', 'done'] });
});

test('#821 AC4: a type is removed with a status picked for the task its new type has none for', async () => {
  const dana = await tasking(SETTING);
  await ranks(dana, makeTypeAdded({ statuses: ['todo', 'progress', 'done'] }));
  for (const state of ['blocked', 'blocked']) await saved(dana, '', makeTaskAdding({ kind: 'bug', state }));
  const shown = { each: { 'HARB-2': { to: 'new-1', state: 'done' } }, seen: ['HARB-1', 'HARB-2'] };
  const [status] = await ranks(dana, { ...makeTypeRemoved(typeCalled(USUAL_WORK, 'bug'), 'new-1'), ...shown });
  assert.equal(status, 200);
  assert.deepEqual((await stood(dana)).tasks, { 'HARB-1': ['new-1', 'progress'], 'HARB-2': ['new-1', 'done'] });
});

test('#821 AC2 AC5: a priority is removed with its tasks, each with a line of what it had', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'high', 'high');
  const each = { 'HARB-2': { to: 'low' } };
  const [status] = await ranks(
    dana,
    makePriorityRemoved({ was: HIGH, to: 'normal', each, seen: ['HARB-1', 'HARB-2'] }),
  );
  const { tasks, history } = await ranked(dana);
  assert.deepEqual([status, tasks], [200, { 'HARB-1': 'normal', 'HARB-2': 'low' }]);
  assert.partialDeepStrictEqual(history, {
    'HARB-1': [{ field: 'priority', from: 'high', to: 'normal' }],
    'HARB-2': [{ field: 'priority', from: 'high', to: 'low' }],
  });
});

test('#821 AC4 AC6 AC7: a removal wrong in every way is refused by the first of them, and nothing is kept', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'high', 'high');
  const moves = [{ from: 'normal', to: 'low', n: 0 }];
  await gives(dana, 'harbor', makePriorityGiven({ priorities: makeChoice(), moves }));
  const wrong = { was: { ...HIGH, note: 'Old' }, to: 'low', each: { 'HARB-1': { to: 'normal' } }, seen: ['HARB-1'] };
  const answers = [
    await ranks(dana, makePriorityRemoved(wrong)),
    await ranks(dana, makePriorityRemoved({ ...wrong, was: HIGH })),
    await ranks(dana, makePriorityRemoved({ ...wrong, was: HIGH, seen: ['HARB-2', 'HARB-1'] })),
  ];
  assert.deepEqual(answers.map(wordless), [
    [409, { conflict: true, now: HIGH }],
    [409, { kind: 'changed' }],
    [422, { kind: 'lacks', keys: ['HARB-1'] }],
  ]);
  assert.deepEqual((await ranked(dana))['tasks'], { 'HARB-1': 'high', 'HARB-2': 'high' });
});

test('#821 AC7: one who does not see every project is told only that, whatever else is wrong', async () => {
  const dana = await tasking({ role: 'manager', access: { projects: ['harbor'], areas: { settings: 'edit' } } });
  const was = { ...statusCalled(USUAL_WORK, 'review'), name: 'Old' };
  const answers = [
    await ranks(dana, { ...makeStatusRemoved(was, 'gone'), seen: ['PIER-1'] }),
    await ranks(dana, makePriorityRemoved({ was: HIGH, to: 'gone', seen: ['PIER-1'] })),
  ];
  assert.deepEqual(answers.map(wordless), [
    [403, { kind: 'elsewhere' }],
    [403, { kind: 'elsewhere' }],
  ]);
});

test('#821 AC4: the tasks a project gives no place to are named all at once, whichever move they are of', async () => {
  const dana = await tasking(SETTING);
  await rankedTasks(dana, 'normal', 'low', 'low');
  const moves = [
    { ...{ from: 'normal', to: 'high', n: 1 }, each: { 'HARB-1': { to: 'low' } }, seen: ['HARB-1'] },
    { ...{ from: 'low', to: 'high', n: 2 }, each: { 'HARB-3': { to: 'normal' } }, seen: ['HARB-2', 'HARB-3'] },
  ];
  const asked = makePriorityGiven({ priorities: makeChoice({ ids: ['high'], first: 'high' }), moves });
  assert.deepEqual(wordless(await gives(dana, 'harbor', asked)), [422, { kind: 'lacks', keys: ['HARB-1', 'HARB-3'] }]);
  const { choice, tasks } = await ranked(dana);
  assert.deepEqual([choice, tasks], [undefined, { 'HARB-1': 'normal', 'HARB-2': 'low', 'HARB-3': 'low' }]);
});

test('#821 AC6: answers over other tasks than were shown are refused as changed, and nothing is kept', async () => {
  const dana = await reviewing();
  const answers = [
    await ranks(dana, reviewGone({ seen: ['HARB-2'] })),
    await ranks(dana, reviewGone({ each: { 'HARB-2': { to: 'gone' } }, seen: ['HARB-2', 'HARB-3'] })),
  ];
  assert.deepEqual(answers.map(wordless), [
    [409, { kind: 'changed' }],
    [409, { kind: 'changed' }],
  ]);
  assert.equal((await stood(dana)).statuses.includes('review'), true);
});

test('#821: answers that cannot be of one list of tasks are a malformed request', async () => {
  const dana = await reviewing();
  const each = { 'HARB-2': { to: 'done' } };
  const twice = ['normal', 'low'].map((from) => ({ from, to: 'high', n: 1, seen: ['HARB-1'] }));
  const priorities = makeChoice({ ids: ['high'], first: 'high' });
  const answers = [
    await ranks(dana, reviewGone({ each })),
    await ranks(dana, reviewGone({ each, seen: ['HARB-3'] })),
    await ranks(dana, reviewGone({ seen: ['HARB-2', 'HARB-2'] })),
    await ranks(dana, reviewGone({ each: { 'HARB-2': { to: 'done', state: 'done' } }, seen: ['HARB-2'] })),
    await ranks(dana, { ...reviewGone(), mark: '2-0' }),
    await ranks(dana, makePriorityRemoved({ was: HIGH, each })),
    await gives(dana, 'harbor', makePriorityGiven({ priorities, moves: twice })),
  ];
  assert.deepEqual(
    answers.map(([status]) => status),
    answers.map(() => 400),
  );
});

test('#821: ten thousand keys with their answers fit into one save, and a larger body is refused', async () => {
  const dana = await reviewing();
  const seen = Array.from({ length: 10_000 }, (_, at) => `HARB-${String(at + 100_000)}`);
  const id = 'a'.repeat(36);
  const each = Object.fromEntries(seen.map((key) => [key, { to: id }]));
  const moves = [{ ...{ from: 'normal', to: 'high', n: 0 }, each, seen }];
  const asked = makePriorityGiven({ priorities: makeChoice({ ids: ['high'], first: 'high' }), moves });
  const more = 'x'.repeat(2 * 1024 * 1024);
  const answers = [await ranks(dana, reviewGone({ each, seen })), await gives(dana, 'harbor', asked)];
  assert.deepEqual(
    answers.map(([status]) => status),
    [409, 409],
  );
  const refused = [400, { error: 'a JSON body of at most 2048 KB is expected' }];
  assert.deepEqual(await ranks(dana, { ...reviewGone({ each, seen }), more }), refused);
  assert.deepEqual(await gives(dana, 'harbor', { ...makeGiveBody(asked), more }), refused);
});
