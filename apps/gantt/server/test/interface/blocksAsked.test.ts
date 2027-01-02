// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The keys a save names as blocked, the way in of before links, kept by the rules of a link made by hand.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), «dev-1» of the plan; «Harbor» is kept in Vikha and numbers its tasks by HARB.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { posted } from '../authorizing.ts';
import { fromDana, type DanasClient } from '../grantPeople.ts';
import { makeProjectChange } from '../projects.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { linking, linksOpened, opened, saved, sent, tasking } from '../tasking.ts';

/** Dana with this many tasks of «Harbor», no two of them linked. */
async function withTasks(count: number): ReturnType<typeof tasking> {
  const dana = await tasking();
  for (const title of Array.from({ length: count }, (_, at) => `Task ${String(at + 1)}`))
    await saved(dana, '', makeTaskAdding({ title }));
  return dana;
}

/** The task of this key saved with these keys it blocks in place of those it did: the status, and the answer. */
async function blocking(dana: DanasClient, key: string, blocks: string[]): ReturnType<typeof sent> {
  const was = { blocks: (await opened(dana, key))?.['blocks'] };
  return sent(dana, `/${key}`, { was, task: { blocks }, comment: null });
}

test('AC6: keys that would make two tasks wait for each other are refused with the circle they close', async () => {
  const dana = await withTasks(3);
  await blocking(dana, 'HARB-1', ['HARB-2']);
  await blocking(dana, 'HARB-2', ['HARB-3']);
  const [status, answer] = await blocking(dana, 'HARB-3', ['HARB-1']);
  const error = 'This would close a circle: HARB-1 waits for HARB-3, HARB-3 for HARB-2, HARB-2 for HARB-1';
  assert.deepEqual([status, answer], [422, { error, kind: 'circle', keys: ['HARB-1', 'HARB-3', 'HARB-2'] }]);
  assert.deepEqual((await opened(dana, 'HARB-3'))?.['blocks'], []);
});

test('AC6: a key that would make the pair wait the other way too is refused with the link there is', async () => {
  const dana = await withTasks(2);
  await blocking(dana, 'HARB-1', ['HARB-2']);
  const [status, answer] = await blocking(dana, 'HARB-2', ['HARB-1']);
  const [link] = await linksOpened(dana);
  const error = 'These two tasks are linked already: link-1';
  assert.deepEqual([status, answer, link?.['id']], [409, { error, kind: 'twice', link }, 'link-1']);
});

test('two keys of one task, its present and a former one, make one link, and a key of the task itself is refused', async () => {
  const dana = await withTasks(2);
  const body = { project: { code: 'PORT' }, seen: 1, change: makeProjectChange() };
  await dana.fetch(fromDana(posted('/api/projects/harbor', body)));
  await blocking(dana, 'PORT-1', ['PORT-2', 'HARB-2']);
  const [status, answer] = await blocking(dana, 'PORT-1', ['HARB-1']);
  assert.deepEqual((await opened(dana, 'PORT-1'))?.['blocks'], ['PORT-2']);
  assert.deepEqual([status, answer], [422, { error: 'A task is not linked with itself', kind: 'self' }]);
});

test('the same keys in another order change nothing and write no line', async () => {
  const dana = await withTasks(3);
  await blocking(dana, 'HARB-1', ['HARB-2', 'HARB-3']);
  const before = await opened(dana, 'HARB-1');
  const [status] = await blocking(dana, 'HARB-1', ['HARB-3', 'HARB-2']);
  assert.deepEqual([status, await opened(dana, 'HARB-1')], [200, before]);
});

test('keys said and then none leave a link of another kind between the two as it is', async () => {
  const dana = await withTasks(2);
  const link = { kind: 'related', from: 'HARB-2', to: 'HARB-1' };
  await linking(dana, '', { link, comment: null });
  await blocking(dana, 'HARB-1', ['HARB-2']);
  const both = (await linksOpened(dana)).map(({ kind }) => kind);
  await blocking(dana, 'HARB-1', []);
  const left = (await linksOpened(dana)).map(({ kind }) => kind);
  assert.deepEqual([both, left], [['related', 'startAfterEnd'], ['related']]);
});

test('keys changed since they were read are refused, unless what is asked is what there is by now', async () => {
  const dana = await withTasks(3);
  await blocking(dana, 'HARB-1', ['HARB-2']);
  const [was, comment] = [{ blocks: [] }, null];
  const [refused] = await sent(dana, '/HARB-1', { was, task: { blocks: ['HARB-3'] }, comment });
  const [same] = await sent(dana, '/HARB-1', { was, task: { blocks: ['HARB-2'] }, comment });
  assert.deepEqual([refused, same, (await opened(dana, 'HARB-1'))?.['blocks']], [409, 200, ['HARB-2']]);
});

test('keys taken away since they were read are refused, and none of those asked is kept', async () => {
  const dana = await withTasks(3);
  const was = { blocks: ['HARB-2'] };
  const [status] = await sent(dana, '/HARB-1', { was, task: { blocks: ['HARB-3'] }, comment: null });
  assert.deepEqual([status, (await opened(dana, 'HARB-1'))?.['blocks']], [409, []]);
});

test('a title saved beside keys that are refused is not kept either', async () => {
  const dana = await withTasks(2);
  await blocking(dana, 'HARB-1', ['HARB-2']);
  const was = { title: 'Task 2', blocks: [] };
  await sent(dana, '/HARB-2', { was, task: { title: 'Pay', blocks: ['HARB-1'] }, comment: null });
  assert.equal((await opened(dana, 'HARB-2'))?.['title'], 'Task 2');
});

test.each([
  ['a link made', { add: [{ kind: 'startAfterEnd', from: 'HARB-3', to: 'self' }], remove: [] }, ['HARB-2', 'HARB-3']],
  ['a link taken away', { add: [], remove: ['link-1'] }, []],
])('keys said as they were beside %s by the same save change nothing of their own', async (_, links, blocks) => {
  const dana = await withTasks(3);
  await blocking(dana, 'HARB-1', ['HARB-2']);
  const as = { blocks: ['HARB-2'] };
  const [status] = await sent(dana, '/HARB-1', { was: as, task: as, links, comment: null });
  assert.deepEqual([status, (await opened(dana, 'HARB-1'))?.['blocks']], [200, blocks]);
});

test('a key said anew and its link made by the same save are one link', async () => {
  const dana = await withTasks(2);
  const links = { add: [{ kind: 'startAfterEnd', from: 'HARB-2', to: 'self' }], remove: [] };
  const change = { was: { blocks: [] }, task: { blocks: ['HARB-2'] }, links, comment: null };
  assert.equal((await sent(dana, '/HARB-1', change))[0], 200);
  assert.equal((await linksOpened(dana)).length, 1);
});
