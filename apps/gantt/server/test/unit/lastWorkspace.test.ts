// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the workspace open is the copy's last one (#464), as the switcher's rows say it to the owner, who may delete
 * it, and to nobody else, and as its delete says it once it is gone.
 *
 * @remarks
 * The copy is in memory (`test/naming.ts`): Acme its first, and Studio made beside it by Pat, its owner, with Omar a
 * manager in it.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import type { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { makeKeptWorkspace, makeNewcomer } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy } from '../naming.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeAskedWorkspace, makeHeldSignIn } from '../switching.ts';

/** The copy with Acme and Studio, Studio's id, and where the copy keeps them. */
async function openWithStudio() {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  const { workspaces, first } = await openNamedCopy(store);
  const { id: studio } = await workspaces.make(makeNewcomer(), makeAskedWorkspace());
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager' });
  await first.members.keep(studio, { member: omar, by: makeEmail('pat'), note: '' });
  return { workspaces, store, studio };
}

/** What each row of this person's Studio says of being the last, with this workspace open; `unsaid` when it says nothing. */
async function saidTo(name: string, at: { workspaces: CopyWorkspaces; studio: string }, open: string | null) {
  const email = makeEmail(name);
  const entered = [{ id: at.studio, name: 'Studio' }];
  const signIn = makeHeldSignIn({ person: makeSignedIn({ email }), email, entered });
  const rows = await new WorkspaceSwitcher(at.workspaces).rows([signIn], open);
  return rows.map((row) => ('last' in row ? row.last : 'unsaid'));
}

test('the owner of one of two workspaces is told it is not the last, and that it is once the other is deleted', async () => {
  const copy = await openWithStudio();
  const beside = await saidTo('pat', copy, copy.studio);
  await copy.store.wipe('workspace-1');
  assert.deepEqual([beside, await saidTo('pat', copy, copy.studio)], [[false], [true]]);
});

test('the last workspace is no longer the last once another is made beside it', async () => {
  const copy = await openWithStudio();
  await copy.store.wipe('workspace-1');
  const alone = await saidTo('pat', copy, copy.studio);
  await copy.workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Lumen Works' }));
  assert.deepEqual([alone, (await saidTo('pat', copy, copy.studio))[0]], [[true], false]);
});

test('a delete says whether the workspace was the copy’s last', async () => {
  const { workspaces, studio } = await openWithStudio();
  const [acme, pats] = [workspaces.first(), await workspaces.of(studio)];
  const said = [await acme.remove({ by: 'copy key', name: 'Acme' })];
  said.push((await pats?.remove({ by: { email: makeEmail('pat') }, name: 'Studio' })) ?? false);
  assert.deepEqual(said, [false, true]);
});

test('a delete that cannot tell whether it is the last one deletes nothing', async () => {
  const { workspaces, store } = await openWithStudio();
  store.isOnly = () => Promise.reject(new Error('Down'));
  await assert.rejects(workspaces.first().remove({ by: 'copy key', name: 'Acme' }), { message: 'Down' });
  assert.equal(store.kept?.id, 'workspace-1');
});

test('whoever may not delete the workspace is told nothing of the copy’s others, nor is the owner of one not open', async () => {
  const copy = await openWithStudio();
  await copy.store.wipe('workspace-1');
  assert.deepEqual(
    [await saidTo('omar', copy, copy.studio), await saidTo('pat', copy, null)],
    [['unsaid'], ['unsaid']],
  );
});
