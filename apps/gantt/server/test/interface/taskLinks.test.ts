// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes of the links between tasks: one made, taken away and put back, each answered with both its tasks; and each
 * refusal by its kind, one made over what the person does not see telling nothing of it.
 *
 * @remarks
 * Dana signs in, «dev-1» of the plan; «Harbor» and «Pier» are kept in Vikha, the website in the tracker.
 */
import assert from 'node:assert/strict';
import type { LinkEnds } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import type { DanasClient } from '../grantPeople.ts';
import { makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { HARBOR, linking, linksOpened, opened, saved, tasking } from '../tasking.ts';

/** The first of these waits for the end of the second. */
const waits = (from: string, to: string): LinkEnds => ({ kind: 'startAfterEnd', from, to });

/** Dana with three tasks of «Harbor», one of «Pier», and these links made one after another. */
async function withLinks(links: readonly LinkEnds[] = [], over: object = {}): Promise<DanasClient> {
  const dana = await tasking();
  for (const project of ['harbor', 'harbor', 'harbor', 'pier']) await saved(dana, '', makeTaskAdding({ project }));
  for (const link of links) assert.equal((await linking(dana, '', { link, comment: null }))[0], 200);
  await dana.setDana({ role: 'manager', ...over });
  return dana;
}

/** An answer about a link, by what these tests ask of it. */
const ANSWER = z.object({
  link: z.looseObject({ id: z.string() }),
  moved: z.array(z.object({ key: z.string(), history: z.array(z.looseObject({ field: z.string() })) })),
});

/** What the answer's tasks last had written in their histories: whose, the other task before and after, and why. */
const linesOf = (answer: unknown): unknown[] =>
  ANSWER.parse(answer).moved.map(({ key, history }) => {
    const line = history.at(-1);
    return [key, line?.['from'], line?.['to'], line?.['comment']];
  });

test('AC1: a link made is answered with both its tasks, each with the line of it, and stands on the plan', async () => {
  const dana = await withLinks();
  const [status, answer] = await linking(dana, '', { link: waits('HARB-1', 'HARB-2'), comment: 'Agreed' });
  const link = { id: 'link-1', ...waits('HARB-1', 'HARB-2'), by: 'dev-1', at: '2026-12-03T20:15' };
  assert.deepEqual([status, ANSWER.parse(answer).link], [200, link]);
  assert.deepEqual(linesOf(answer), [
    ['HARB-1', null, 'HARB-2', 'Agreed'],
    ['HARB-2', null, 'HARB-1', 'Agreed'],
  ]);
  assert.deepEqual([await linksOpened(dana), (await opened(dana, 'HARB-2'))?.['blocks']], [[link], ['HARB-1']]);
});

test('AC1: a link is taken away and put back under its id, each told in both histories, and again changes nothing', async () => {
  const dana = await withLinks([waits('HARB-1', 'HARB-2')]);
  const [made] = await linksOpened(dana);
  const removing = { action: 'link.remove', comment: 'Not needed' };
  const [, removed] = await linking(dana, '/link-1', removing);
  assert.deepEqual([ANSWER.parse(removed).link, await linksOpened(dana)], [made, []]);
  assert.deepEqual(linesOf(removed), [
    ['HARB-1', 'HARB-2', null, 'Not needed'],
    ['HARB-2', 'HARB-1', null, 'Not needed'],
  ]);
  assert.deepEqual(await linking(dana, '/link-1', removing), [200, { link: made, moved: [] }]);
  const [, back] = await linking(dana, '/link-1', { action: 'link.restore', comment: null });
  assert.deepEqual([ANSWER.parse(back).link, await linksOpened(dana)], [made, [made]]);
  assert.equal((await opened(dana, 'HARB-1'))?.['history'] instanceof Array, true);
});

test('AC7: a link whose task became a milestone is taken away and put back as it was', async () => {
  const dana = await withLinks([waits('HARB-1', 'HARB-2')]);
  const links = await linksOpened(dana);
  await saved(dana, '/HARB-2', makeTaskChanging({ kind: 'task' }, { kind: 'epic' }));
  assert.equal((await linking(dana, '/link-1', { action: 'link.remove', comment: null }))[0], 200);
  assert.deepEqual(await linksOpened(dana), []);
  assert.equal((await linking(dana, '/link-1', { action: 'link.restore', comment: null }))[0], 200);
  assert.deepEqual(await linksOpened(dana), links);
});

test.each<[string, LinkEnds, number, object]>([
  ['gone', waits('HARB-1', 'HARB-9'), 404, {}],
  ['gone', { ...waits('HARB-1', 'HARB-3'), kind: 'ours' }, 404, {}],
  ['tracker', waits('AC-3', 'HARB-1'), 422, {}],
  ['self', waits('HARB-1', 'HARB-1'), 422, {}],
  ['circle', waits('PIER-1', 'HARB-1'), 422, { keys: ['PIER-1', 'HARB-1', 'HARB-2'] }],
])('AC6: a link refused as %s, %j, is answered so', async (kind, link, status, told) => {
  const dana = await withLinks([waits('HARB-1', 'HARB-2'), waits('HARB-2', 'PIER-1')]);
  const [answered, refusal] = await linking(dana, '', { link, comment: null });
  const { error, ...rest } = z.looseObject({ error: z.string() }).parse(refusal);
  assert.deepEqual([answered, error === '', rest], [status, false, { kind, ...told }]);
});

test('AC6: two linked already are answered with the link there is, whichever way it is asked again', async () => {
  const dana = await withLinks([waits('HARB-1', 'HARB-2')]);
  const [link] = await linksOpened(dana);
  const [status, answer] = await linking(dana, '', { link: waits('HARB-2', 'HARB-1'), comment: null });
  const error = 'These two tasks are linked already: link-1';
  assert.deepEqual([status, answer], [409, { error, kind: 'twice', link }]);
});

test('AC6: a circle through a task closed to the person is refused with that one as null', async () => {
  const dana = await withLinks([waits('HARB-1', 'PIER-1'), waits('PIER-1', 'HARB-2')], HARBOR);
  const [status, answer] = await linking(dana, '', { link: waits('HARB-2', 'HARB-1'), comment: null });
  assert.partialDeepStrictEqual([status, answer], [422, { kind: 'circle', keys: ['HARB-2', 'HARB-1', null] }]);
  assert.equal(JSON.stringify(answer).includes('PIER'), false);
});

test('AC6: a link of a task closed to the person is not theirs to take away', async () => {
  const dana = await withLinks([waits('HARB-1', 'PIER-1')], HARBOR);
  const [status, answer] = await linking(dana, '/link-1', { action: 'link.remove', comment: null });
  assert.partialDeepStrictEqual([status, answer], [403, { kind: 'forbidden' }]);
  assert.equal((await linksOpened(dana)).length, 1);
});

test('AC6: one who only looks links nothing and takes nothing away', async () => {
  const reader = { role: 'client', access: { projects: ['harbor'] } };
  const dana = await withLinks([waits('HARB-1', 'HARB-2')], reader);
  const made = await linking(dana, '', { link: waits('HARB-3', 'HARB-2'), comment: null });
  const removed = await linking(dana, '/link-1', { action: 'link.remove', comment: null });
  assert.deepEqual([made[0], removed[0]], [403, 403]);
});

test.each<[string, object]>([
  ['', { link: waits('HARB-1', 'HARB-2') }],
  ['', { link: { ...waits('HARB-1', 'HARB-2'), by: 'pm-1' }, comment: null }],
  ['/link-1', { action: 'link.edit', comment: null }],
  ['/link-1', { action: 'link.remove', comment: null, by: 'pm-1' }],
])('a body at «%s» of another shape, %j, is not taken', async (path, body) => {
  const dana = await withLinks([waits('HARB-1', 'HARB-3')]);
  const [status] = await linking(dana, path, body);
  assert.deepEqual([status, (await linksOpened(dana)).length], [400, 1]);
});
