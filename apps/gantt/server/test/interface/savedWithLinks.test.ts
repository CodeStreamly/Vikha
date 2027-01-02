// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task saved together with its links: whole or not at all, what was done with them told beside it, and the one refused
 * named by its place in the form.
 *
 * @remarks
 * Dana signs in, «dev-1» of the plan; «Harbor» is kept in Vikha and numbers its tasks by HARB.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { DanasClient } from '../grantPeople.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { HARBOR, linksOpened, makeBlocking, opened, saved, sent, tasking } from '../tasking.ts';

/** Dana with three tasks of «Harbor», the first waiting for the end of the second. */
async function withLink(): Promise<DanasClient> {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding());
  await saved(dana, '', makeBlocking(['HARB-1']));
  await saved(dana, '', makeTaskAdding());
  return dana;
}

/** The task saved is the one to wait for the end of this one. */
const after = (to: string): object => ({ kind: 'startAfterEnd', from: 'self', to });

/** What an answer says was done with links, by the ids and the keys alone. */
const LINKED = z
  .object({
    linked: z.object({
      made: z.array(z.object({ id: z.string(), from: z.string(), to: z.string() })),
      removed: z.array(z.string()),
      moved: z.array(z.object({ key: z.string() })),
    }),
  })
  .transform(({ linked: { made, removed, moved } }) => ({
    made: made.map(({ id, from, to }) => [id, from, to]),
    removed,
    moved: moved.map(({ key }) => key),
  }));

/** The ends of the links in the plan Dana opens. */
const endsOpened = async (dana: DanasClient): Promise<unknown[]> =>
  (await linksOpened(dana)).map(({ from, to }) => [from, to]);

test('AC2: a task is made with its links, itself named «self», and the other tasks are told with their lines', async () => {
  const dana = await withLink();
  const links = { add: [after('HARB-2'), { kind: 'related', from: 'HARB-3', to: 'self' }], remove: [] };
  const [status, answer] = await sent(dana, '', { ...makeTaskAdding({ title: 'Pay' }), links });
  assert.deepEqual(
    [status, LINKED.parse(answer)],
    [
      200,
      {
        made: [
          ['link-2', 'HARB-4', 'HARB-2'],
          ['link-3', 'HARB-3', 'HARB-4'],
        ],
        ...{ removed: [], moved: ['HARB-2', 'HARB-3'] },
      },
    ],
  );
});

test('AC2: a change of links alone names no field, takes away before it makes, and one of nothing is not taken', async () => {
  const dana = await withLink();
  const nothing = makeTaskChanging({}, {});
  const turned = { add: [{ kind: 'startAfterEnd', from: 'HARB-2', to: 'self' }], remove: ['link-1'] };
  const [status, answer] = await sent(dana, '/HARB-1', { ...nothing, links: turned });
  const told = { made: [['link-2', 'HARB-2', 'HARB-1']], removed: ['link-1'], moved: ['HARB-2'] };
  assert.deepEqual([status, LINKED.parse(answer)], [200, told]);
  assert.deepEqual(await endsOpened(dana), [['HARB-2', 'HARB-1']]);
  assert.equal((await sent(dana, '/HARB-1', nothing))[0], 400);
});

test('AC7: a field and a link changed by one save each have their line in the history, for the one reason', async () => {
  const dana = await withLink();
  const change = { ...makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }), comment: 'Agreed' };
  await sent(dana, '/HARB-3', { ...change, links: { add: [after('HARB-1')], remove: [] } });
  const { history } = z
    .object({ history: z.array(z.looseObject({ field: z.string() })) })
    .parse(await opened(dana, 'HARB-3'));
  const lines = history.map(({ field, ...line }) => [field, line['to'], line['comment']]);
  assert.deepEqual(lines, [
    ['title', 'Pay', 'Agreed'],
    ['link', 'HARB-1', 'Agreed'],
  ]);
});

test('AC6: one link refused refuses the whole save, with its place among those to make', async () => {
  const dana = await withLink();
  const links = { add: [after('HARB-3'), after('HARB-1')], remove: [] };
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  const [status, answer] = await sent(dana, '/HARB-2', { ...change, links });
  assert.partialDeepStrictEqual([status, answer], [409, { kind: 'twice', field: 'links', of: 1 }]);
  assert.deepEqual(
    [(await opened(dana, 'HARB-2'))?.['title'], await endsOpened(dana)],
    ['Checkout', [['HARB-1', 'HARB-2']]],
  );
});

test('AC6: a task whose link is refused is not made, and one to take away is named by its id', async () => {
  const dana = await withLink();
  const making = { ...makeTaskAdding(), links: { add: [after('HARB-9')], remove: [] } };
  const [made, why] = await sent(dana, '', making);
  const taking = { ...makeTaskChanging({}, {}), links: { add: [], remove: ['link-9'] } };
  const [taken, which] = await sent(dana, '/HARB-1', taking);
  assert.partialDeepStrictEqual([made, why], [404, { kind: 'gone', field: 'links', of: 0 }]);
  assert.partialDeepStrictEqual([taken, which], [404, { kind: 'gone', field: 'links', of: 'link-9' }]);
  assert.equal((await saved(dana, '', makeTaskAdding())).key, 'HARB-4');
});

test('a save that asks nothing of links says nothing of them, and one link gone already is told as taken away', async () => {
  const dana = await withLink();
  const [, plain] = await sent(dana, '/HARB-1', makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' }));
  assert.deepEqual(Object.keys(z.looseObject({}).parse(plain)), ['task']);
  const taking = { ...makeTaskChanging({}, {}), links: { add: [], remove: ['link-1'] } };
  const first = LINKED.parse((await sent(dana, '/HARB-1', taking))[1]);
  const again = LINKED.parse((await sent(dana, '/HARB-1', taking))[1]);
  assert.deepEqual(
    [first, again],
    [
      { made: [], removed: ['link-1'], moved: ['HARB-2'] },
      { made: [], removed: ['link-1'], moved: [] },
    ],
  );
});

test('AC6: the keys blocked and the links are kept by one save, each link once', async () => {
  const dana = await withLink();
  const was = { blocks: (await opened(dana, 'HARB-3'))?.['blocks'] };
  const links = { add: [after('HARB-2')], remove: [] };
  const [status] = await sent(dana, '/HARB-3', { was, task: { blocks: ['HARB-1'] }, comment: null, links });
  const ends = [
    ['HARB-1', 'HARB-2'],
    ['HARB-3', 'HARB-2'],
    ['HARB-1', 'HARB-3'],
  ];
  assert.deepEqual([status, (await endsOpened(dana)).toSorted()], [200, ends.toSorted()]);
});

test('AC7: the words of a save that made a link to a closed task are told with nothing else of that save', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding({ project: 'pier', title: 'Quayside' }));
  const [comment, links] = ['Waits for Quayside', { add: [after('PIER-1')], remove: [] }];
  await saved(dana, '', { ...makeTaskAdding(), comment, links });
  await saved(dana, '', makeTaskAdding());
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  await saved(dana, '/HARB-2', { ...change, comment, links });
  await dana.setDana(HARBOR);
  const told = JSON.stringify([await opened(dana, 'HARB-1'), await opened(dana, 'HARB-2')]);
  assert.deepEqual([told.includes('Pay'), told.includes('Quayside')], [true, false]);
});
