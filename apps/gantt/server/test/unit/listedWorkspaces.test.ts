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
import type { ListedWorkspace } from '../../src/application/workspacePorts.ts';
import { makeKeptWorkspace, makeNewcomer, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { makeAskedWorkspace } from '../switching.ts';

/** The copy's workspaces with Studio made by Pat, Omar in it and Zora invited; Studio's id; and the days kept. */
async function openWithStudio(): Promise<{
  readonly workspaces: CopyWorkspaces;
  readonly studio: string;
  readonly days: ReadonlyMap<string, string>;
  readonly first: MemoryCopy;
}> {
  const { workspaces, first, visits } = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  const { id } = await workspaces.make(makeNewcomer(), makeAskedWorkspace());
  const by = makeEmail('pat');
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager' });
  const zora = workspaceMember({ email: makeEmail('zora'), person: null, role: 'member', state: 'invited' });
  await first.members.keep(id, { member: omar, by, note: '' });
  await first.members.keep(id, { member: zora, by, note: '' });
  return { workspaces, studio: id, days: visits.kept, first };
}

/** Atelier, another workspace of Pat's with nobody else in it: its id. */
async function atelierIn(workspaces: CopyWorkspaces): Promise<string> {
  return (await workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Atelier' }))).id;
}

/** The one workspace asked about as the person's list shows it; null when it is left out. */
async function listedFor(workspaces: CopyWorkspaces, id: string, email: string): Promise<ListedWorkspace | null> {
  const [listed = null] = await workspaces.listedFor([id], email);
  return listed;
}

test('AC1: a workspace is listed for its member with the people active in it, and no day until they come in', async () => {
  const { workspaces, studio } = await openWithStudio();
  assert.deepEqual(await listedFor(workspaces, studio, makeEmail('omar')), {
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
    (await listedFor(workspaces, studio, makeEmail('omar')))?.lastIn,
    (await listedFor(workspaces, studio, makeEmail('OMAR')))?.lastIn,
    (await listedFor(workspaces, studio, makeEmail('pat')))?.lastIn,
  ];
  assert.deepEqual(days, ['2026-12-04', '2026-12-04', null]);
});

test('coming into a workspace the copy lacks keeps no day', async () => {
  const { workspaces, days } = await openWithStudio();
  await workspaces.cameIn('gone-1', makeEmail('omar'));
  assert.deepEqual([...days], []);
});

test('a workspace another server changed meanwhile is listed as it is kept now, the others asked nothing more', async () => {
  const { workspaces, studio, first } = await openWithStudio();
  const ids = [studio, await atelierIn(workspaces), 'workspace-1'];
  const pat = workspaceMember({ email: makeEmail('pat'), person: null, role: 'member' });
  await first.members.keep('workspace-1', { member: pat, by: makeEmail('nadia'), note: '' });
  await workspaces.listedFor(ids, makeEmail('pat'));
  first.store.isTelling = false;
  await first.store.change(studio, (kept) => ({ workspace: { ...kept, name: 'Lumen Works' }, entry: null }));
  first.moment.at += 5;
  const before = first.store.questions;
  const names = (await workspaces.listedFor(ids, makeEmail('pat'))).map(({ name }) => name);
  assert.deepEqual([names, first.store.questions - before], [['Lumen Works', 'Atelier', 'Acme'], 1]);
});

test('the workspaces are listed in the order they are asked for, one the person is not in left out', async () => {
  const { workspaces, studio } = await openWithStudio();
  const atelier = await atelierIn(workspaces);
  const asked = [studio, 'gone-1', atelier];
  const listed = [
    await workspaces.listedFor(asked, makeEmail('pat')),
    await workspaces.listedFor(asked.toReversed(), makeEmail('pat')),
    await workspaces.listedFor(asked, makeEmail('omar')),
  ];
  assert.deepEqual(
    listed.map((rows) => rows.map(({ id }) => id)),
    [[studio, atelier], [atelier, studio], [studio]],
  );
});

test('a stranger and one only invited are listed nothing, nor is anybody a workspace the copy lacks', async () => {
  const { workspaces, studio } = await openWithStudio();
  const listed = [
    await listedFor(workspaces, studio, makeEmail('nadia')),
    await listedFor(workspaces, studio, makeEmail('zora')),
    await listedFor(workspaces, 'gone-1', makeEmail('omar')),
  ];
  assert.deepEqual(listed, [null, null, null]);
});
