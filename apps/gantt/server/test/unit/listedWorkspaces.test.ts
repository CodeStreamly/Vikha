// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace as a person's list shows it (#388): how many people are active in it, and the day the person last came
 * into it, kept as they come in.
 *
 * @remarks
 * The copy is in memory (`test/naming.ts`): Acme its first, and Studio made beside it by Pat, its owner, with Omar a
 * manager in it and Zora invited and not in yet. Studio keeps a time zone of its own, where the copy over memory says
 * it is 2026-12-04.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import type { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import { makeKeptWorkspace, makeNewcomer } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { makeAskedWorkspace } from '../switching.ts';

/** The copy's workspaces with Studio made by Pat, Omar in it and Zora invited; Studio's id; and the days kept. */
async function openWithStudio(): Promise<{
  readonly workspaces: CopyWorkspaces;
  readonly studio: string;
  readonly days: ReadonlyMap<string, string>;
}> {
  const { workspaces, first, visits } = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  const { id } = await workspaces.make(makeNewcomer(), makeAskedWorkspace());
  const by = makeEmail('pat');
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager' });
  const zora = workspaceMember({ email: makeEmail('zora'), person: null, role: 'member', state: 'invited' });
  await first.members.keep(id, { member: omar, by, note: '' });
  await first.members.keep(id, { member: zora, by, note: '' });
  return { workspaces, studio: id, days: visits.kept };
}

test('AC1: a workspace is listed for its member with the people active in it, and no day until they come in', async () => {
  const { workspaces, studio } = await openWithStudio();
  assert.deepEqual(await workspaces.listedFor(studio, makeEmail('omar')), {
    id: studio,
    name: 'Studio',
    address: 'studio',
    logo: null,
    role: 'manager',
    members: 2,
    lastIn: null,
  });
});

test('AC1: the day a person came in is the workspace’s own today, theirs alone, whatever the case of their address', async () => {
  const { workspaces, studio } = await openWithStudio();
  await workspaces.cameIn(studio, makeEmail('Omar'));
  const days = [
    (await workspaces.listedFor(studio, makeEmail('omar')))?.lastIn,
    (await workspaces.listedFor(studio, makeEmail('OMAR')))?.lastIn,
    (await workspaces.listedFor(studio, makeEmail('pat')))?.lastIn,
  ];
  assert.deepEqual(days, ['2026-12-04', '2026-12-04', null]);
});

test('coming into a workspace the copy lacks keeps no day', async () => {
  const { workspaces, days } = await openWithStudio();
  await workspaces.cameIn('gone-1', makeEmail('omar'));
  assert.deepEqual([...days], []);
});

test('a stranger and one only invited are listed nothing, nor is anybody a workspace the copy lacks', async () => {
  const { workspaces, studio } = await openWithStudio();
  const listed = [
    await workspaces.listedFor(studio, makeEmail('nadia')),
    await workspaces.listedFor(studio, makeEmail('zora')),
    await workspaces.listedFor('gone-1', makeEmail('omar')),
  ];
  assert.deepEqual(listed, [null, null, null]);
});
