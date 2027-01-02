// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between tasks as an agent reads, makes and takes them away: in words, with their ids, by the tools it has.
 *
 * @remarks
 * «Harbor» of `harborAgent`: the first is a milestone, the second a task under it, the third a sub-task of that; the
 * fourth stands beside them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { AGREED, answerOf, harborAgent, shortOf } from '../taskingAgent.ts';
import { HARBOR, tasking } from '../tasking.ts';
import type { DanasClient } from '../grantPeople.ts';
import type { Calling } from '../workingAgent.ts';

/** Dana's agent over «Harbor», with a fourth task there and one in «Pier» made too. */
async function harbor(): Promise<readonly [Calling, DanasClient]> {
  const dana = await tasking();
  const call = await harborAgent(dana);
  for (const project of ['Harbor', 'Pier']) await answerOf(call, 'create_task', { title: `Of ${project}`, project });
  return [call, dana];
}

/** The task saved waits for the end of this one. */
const after = (to: string): object => ({ kind: 'startAfterEnd', from: 'self', to });

/** What `read_task` says of the links of this task. */
async function linksOf(call: Calling, task: string): Promise<unknown> {
  return z.object({ links: z.unknown() }).parse(await answerOf(call, 'read_task', { task })).links;
}

test('AC5: a task made with a link is told with it in short, by its id and in words', async () => {
  const [call] = await harbor();
  const made = await shortOf(call, 'create_task', {
    title: 'Pay',
    project: 'Harbor',
    links: { add: [after('harb-4')] },
  });
  assert.deepEqual(made, {
    task: { key: 'HARB-5', title: 'Pay', status: 'To Do', parent: null },
    linked: { made: [{ id: 'link-1', link: 'HARB-5 waits for the end of HARB-4' }], removed: [] },
  });
});

test('AC5: a link is taken away by its id, in short told by it, and whole with the tasks it moved', async () => {
  const [call] = await harbor();
  await answerOf(call, 'change_task', { task: 'HARB-2', links: { add: [after('HARB-4')] } });
  const gone = await shortOf(call, 'change_task', { task: 'HARB-4', links: { remove: ['link-1'] } });
  const now = { key: 'HARB-4', title: 'Of Harbor', status: 'To Do', changed: {} };
  assert.deepEqual(gone, { task: now, linked: { made: [], removed: ['link-1'] } });
  const whole = await answerOf(call, 'change_task', { task: 'HARB-2', links: { add: [after('HARB-4')] } });
  const { linked } = z
    .object({ linked: z.object({ made: z.array(z.looseObject({})), moved: z.array(z.object({ key: z.string() })) }) })
    .parse(whole);
  assert.deepEqual(
    [linked.made.map(({ id, from, to }) => [id, from, to]), linked.moved.map(({ key }) => key)],
    [[['link-2', 'HARB-2', 'HARB-4']], ['HARB-4']],
  );
});

test('AC5: a task read tells each link from its side, whether it holds, and no key of a task closed to the person', async () => {
  const [call, dana] = await harbor();
  const add = [after('HARB-4'), { kind: 'cameFrom', from: 'PIER-1', to: 'self' }];
  await answerOf(call, 'change_task', { task: 'HARB-2', links: { add } });
  const holding = { id: 'link-1', kind: 'holds the start of', key: 'HARB-2', title: 'Cart' };
  assert.deepEqual(await linksOf(call, 'HARB-4'), [{ ...holding, holds: true }]);
  await answerOf(call, 'change_task', { task: 'HARB-4', status: 'Done' });
  assert.deepEqual(await linksOf(call, 'HARB-4'), [{ ...holding, holds: false }]);
  await dana.setDana(HARBOR);
  assert.deepEqual(await linksOf(call, 'HARB-2'), [
    { id: 'link-1', kind: 'waits for the end of', key: 'HARB-4', title: 'Of Harbor', holds: false },
    { id: 'link-2', kind: 'gave rise to', key: null, title: null },
  ]);
});

test('AC5: a task read by its parts tells its links too', async () => {
  const [call] = await harbor();
  await answerOf(call, 'change_task', { task: 'HARB-2', links: { add: [after('HARB-4')] } });
  const read = z.looseObject({}).parse(await answerOf(call, 'read_task', { task: 'HARB-2', parts: ['comments'] }));
  assert.deepEqual(Object.keys(read), ['task', 'links', 'leftOut']);
});

test.each([
  [
    'on a milestone as one that stands between tasks alone',
    [after('HARB-1')],
    'links.add[0]: Links stand between tasks: HARB-1 is a milestone or ongoing work',
  ],
  [
    'that closes a circle with who would wait for whom',
    [after('HARB-4'), { kind: 'endAfterEnd', from: 'HARB-4', to: 'self' }],
    'links.add[1]: These two tasks are linked already: link-1',
  ],
  [
    'of a kind there is none of',
    [{ ...after('HARB-4'), kind: 'ours' }],
    'links.add[0]: One of the two tasks, the link',
  ],
])('AC6: a link %s is refused in words, and nothing of the save is kept', async (_what, add, why) => {
  const [call] = await harbor();
  const [isError, told] = await call('change_task', { task: 'HARB-2', title: 'Pay', links: { add }, ...AGREED });
  assert.deepEqual([isError, String(told).startsWith(why)], [true, true]);
  const { title, links } = z
    .object({ task: z.object({ title: z.string() }), links: z.array(z.unknown()) })
    .transform(({ task, ...rest }) => ({ ...rest, title: task.title }))
    .parse(await answerOf(call, 'read_task', { task: 'HARB-2' }));
  assert.deepEqual([title, links], ['Cart', []]);
});

test('AC5: the eight kinds of a link are told with both their names and when to choose each', async () => {
  const [call] = await harbor();
  const { links } = z
    .object({ links: z.array(z.object({ id: z.string(), from: z.string(), to: z.string(), note: z.string() })) })
    .parse(await answerOf(call, 'read_statuses_and_types', {}));
  assert.deepEqual(
    links.map(({ id }) => id),
    ['startAfterEnd', 'startAfterStart', 'endAfterEnd', 'endAfterStart', 'cameFrom', 'checks', 'related', 'repeats'],
  );
  assert.deepEqual(links[0], {
    ...{ id: 'startAfterEnd', from: 'waits for the end of', to: 'holds the start of' },
    note: 'It can be started once the other task is finished. Fits most often.',
  });
});
