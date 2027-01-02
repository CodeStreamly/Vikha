// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The owner's agent says that it has a file of everything whole: the day of the last backup is that file's from then on,
 * and no day is kept on the word of anybody else or for a file that was never given.
 *
 * @remarks
 * Dana owns the copy and her agent asks (`test/savingCopies.ts`), at 15 January 2027, 08:00 UTC.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail } from '../factories.ts';
import { linkIn, openedBy, ownersAgent, savingAgent } from '../savingCopies.ts';

/** The moment of every file the tests are given. */
const AT = '2027-01-15T08:00:00.000Z';

/** What is said of a moment no file was given at. */
const NEVER = 'No file of everything was given with this moment in the last day: ask for a new link and save it again';

test('AC5: once the agent says that it has the file whole, its moment is the last backup’s', async () => {
  const { save, saved, log } = await ownersAgent();
  const told = (await saved({ of: 'everything' })).headers.get('X-Vikha-Backup') ?? '';
  const { at } = z.object({ at: z.string() }).parse(JSON.parse(told));
  const before = log.at;
  assert.deepEqual(
    [await save({ of: 'everything', saved: at }), before, log.at],
    [[false, { lastBackup: AT }], null, AT],
  );
});

test('AC5: saying so makes no new link and leaves no line of its own', async () => {
  const { save, saved, links } = await ownersAgent();
  await saved({ of: 'everything' });
  await save({ of: 'everything', saved: AT });
  assert.deepEqual([links.links.size, links.lines.length], [0, 1]);
});

test('AC5: a later backup stays the last when an earlier file is said to be saved', async () => {
  const { save, saved, log } = await ownersAgent();
  await saved({ of: 'everything' });
  log.at = '2027-01-15T09:00:00.000Z';
  assert.deepEqual(await save({ of: 'everything', saved: AT }), [false, { lastBackup: '2027-01-15T09:00:00.000Z' }]);
});

test('AC5: a moment no file of everything was given at is refused, one still to come too, and no day is kept', async () => {
  const { client, save, saved, log } = await ownersAgent();
  const link = linkIn(await save({ of: 'everything' }));
  const unopened = await save({ of: 'everything', saved: AT });
  await openedBy(client.fetch, link);
  await saved({ of: 'workspace' });
  const others = ['2027-01-15T07:59:59.000Z', '2027-01-15T08:00:01.000Z', '2028-01-15T08:00:00.000Z'];
  const answers: unknown[] = [unopened];
  for (const moment of others) answers.push(await save({ of: 'everything', saved: moment }));
  assert.deepEqual([answers, log.at], [Array<unknown>(4).fill([true, NEVER]), null]);
});

test.each([
  ['a second short of a day', 86_399, [false, { lastBackup: AT }]],
  ['a day', 86_400, [true, NEVER]],
] as const)('AC5: a file is remembered for a day: said to be saved after %s', async (_, seconds, answer) => {
  const { save, saved, moment } = await ownersAgent();
  await saved({ of: 'everything' });
  moment.at += seconds;
  await save({ of: 'everything' });
  assert.deepEqual(await save({ of: 'everything', saved: AT }), answer);
});

test('AC5: the file of a workspace is no backup, whatever its moment', async () => {
  const { save, saved, log } = await ownersAgent();
  await saved({ of: 'workspace' });
  assert.deepEqual([await save({ of: 'everything', saved: AT }), log.at], [[true, NEVER], null]);
});

test('AC5: a file whose asker lost the copy before it was given is none to say so of', async () => {
  const { client, save, files, log } = await ownersAgent();
  const made = Promise.withResolvers<undefined>();
  files.ready = made.promise.then(() => undefined);
  const answer = openedBy(client.fetch, linkIn(await save({ of: 'everything' })));
  await files.asked;
  await client.store.setRights('client-2', 'read');
  made.resolve(undefined);
  const { status } = await answer;
  await client.store.setRights('client-2', 'propose');
  assert.deepEqual([status, await save({ of: 'everything', saved: AT }), log.at], [404, [true, NEVER], null]);
});

test('AC5: one who owns the copy no more, or whose client may only read by then, keeps no day', async () => {
  const { client, save, saved, log } = await ownersAgent();
  await saved({ of: 'everything' });
  await client.store.setRights('client-2', 'read');
  const reading = await save({ of: 'everything', saved: AT });
  await client.store.setRights('client-2', 'propose');
  Object.assign(client.workspaces.kept?.settings ?? {}, { owner: makeEmail('nadia') });
  assert.deepEqual(
    [reading, await save({ of: 'everything', saved: AT }), log.at],
    [
      [
        true,
        'This client may only read: the person who connected it can let it record changes in Settings → Connections',
      ],
      [true, 'Only the owner of this copy saves all of its data'],
      null,
    ],
  );
});

test('AC5: a workspace’s or a project’s file is never said to be saved', async () => {
  const { save, links } = await savingAgent();
  const others = [{ of: 'workspace' }, { of: 'project', project: 'site' }, { of: 'everything', project: 'site' }];
  const answers: unknown[] = [];
  for (const other of others) answers.push(await save({ ...other, saved: AT }));
  const refused = [true, 'Only a file of everything is said to be saved, by its moment'];
  assert.deepEqual([answers, links.links.size], [[refused, refused, refused], 0]);
});

test('AC5: a moment that is none is refused, and no day is kept', async () => {
  const { save, log } = await ownersAgent();
  const [isRefused] = await save({ of: 'everything', saved: 'this morning' });
  assert.deepEqual([isRefused, log.at], [true, null]);
});
