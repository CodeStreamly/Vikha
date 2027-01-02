// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person known by a name while a workspace of theirs is entered by its owner's account alone (#768): in none of it,
 * their row kept, everyone else as before; and the name another process gives back, taken by the workspace held.
 *
 * @remarks
 * The copy is `test/entering.ts`'s: Acme, the first, has Ola's account and Omar in it by his name; Quillbrook is Dana's
 * by her name alone.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { giveBackInStore, openEntered, type EnteredCopy } from '../entering.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The addresses of Ola's name and Omar's, and the one of Ola's account. */
const [OLA, OMAR, ACCOUNT] = [nameEmail('Ola'), nameEmail('Omar'), makeEmail('ola')];

/** The address an older version gave a local copy's one person. */
function makeOlderAddress(): string {
  return 'owner@vikha.localhost';
}

/** A line of the workspace's history. */
const LINE = { by: 'Ola', comment: '', summary: 'renamed' };

/** Acme renamed Lumen Works, as a save from its window does. */
function renamed({ named }: EnteredCopy): Promise<unknown> {
  return named.first.copy.edit((held) => ({ ...held, name: 'Lumen Works' }), LINE);
}

/** The same rows of Omar's in Quillbrook too. */
async function omarInBoth({ named }: EnteredCopy): Promise<void> {
  const member = workspaceMember({ email: OMAR, person: null, role: 'member' });
  await named.first.members.keep('quill-1', { member, by: makeEmail('dana'), note: '' });
}

test('AC2: of such a workspace no name is a member, the owner’s included, and the account is; the list of people stays', async () => {
  const { named, now } = await openEntered();
  const team = named.teamOf(named.first.copy);
  const roles = (): Promise<unknown[]> =>
    Promise.all([OLA, OMAR, ACCOUNT].map(async (email) => (await team.memberOf(email))?.role ?? null));
  const listed = (await team.members()).map(({ email }) => email);
  const shut = await roles();
  now.audience = null;
  assert.deepEqual(
    [shut, await roles()],
    [
      [null, null, 'owner'],
      ['owner', 'member', 'owner'],
    ],
  );
  assert.deepEqual([listed.includes(OLA), listed.includes(OMAR)], [true, true]);
});

test('an agent a person let in while entered by a name goes on with their access', async () => {
  const { named } = await openEntered();
  assert.equal((await named.teamOf(named.first.copy).grantedAs(OMAR))?.role, 'member');
});

test('in such a workspace a name has no rights as it signs in, and has them for the agent it let in', async () => {
  const { named } = await openEntered();
  const team = named.teamOf(named.first.copy);
  const [entering, granting] = [await team.rightsNow(OMAR), await team.rightsNow(OMAR, undefined, 'grantedAs')];
  assert.deepEqual([entering, granting?.seen], [null, 'all']);
});

test('AC2: a name is served from another workspace of its own, never from the one it asks for that no name opens', async () => {
  const copy = await openEntered();
  await omarInBoth(copy);
  const { workspaces } = copy.named;
  const served = async (email: string, asked: string | null): Promise<string | undefined> =>
    (await workspaces.forPerson(email, asked)).held()?.id;
  assert.deepEqual(
    [await served(OMAR, 'workspace-1'), await served(OMAR, null), await served(ACCOUNT, 'workspace-1')],
    ['quill-1', 'quill-1', 'workspace-1'],
  );
  assert.deepEqual([await workspaces.allOf(OMAR), await workspaces.allOf(ACCOUNT)], [['quill-1'], ['workspace-1']]);
});

test('a name is shut out while every workspace of its own is such; one in none is not, nor is an account', async () => {
  const copy = await openEntered();
  const { workspaces } = copy.named;
  const shut = (): Promise<boolean[]> =>
    Promise.all([OLA, OMAR, nameEmail('Dana'), nameEmail('Quill'), ACCOUNT].map((email) => workspaces.isShut(email)));
  const before = await shut();
  await omarInBoth(copy);
  assert.deepEqual(
    [before, await shut(), await workspaces.belongs(OLA), await workspaces.belongs(OMAR)],
    [[true, true, false, false, false], [true, false, false, false, false], false, true],
  );
});

test('an account’s workspaces are listed without opening any; the copy’s first, asked for, is left to the rights guard', async () => {
  const { named } = await openEntered();
  const nadia = makeEmail('nadia');
  const { store } = named.first;
  const settings = makeWorkspaceSettings({ owner: nadia });
  store.beside.push({
    ...makeKeptWorkspace({ name: 'Lumen Works', settings }),
    ...{ id: 'lumen-1', address: 'lumen' },
  });
  const byId = store.byId.bind(store);
  store.byId = () => Promise.reject(new Error('a workspace was read'));
  const listed = await named.workspaces.allOf(nadia);
  store.byId = byId;
  const served = await named.workspaces.forPerson(nadia, 'workspace-1');
  assert.deepEqual([listed, served.held()?.id], [['lumen-1'], 'workspace-1']);
});

test('AC2: a name is shut out by the address it is kept with, an older one too, and by its own when it is kept no more', async () => {
  const { named } = await openEntered();
  const entry = named.entryIn(named.first.copy);
  named.names.kept.clear();
  const isShutLost = await entry.isShut('Ola');
  const older = makeOlderAddress();
  await named.first.copy.edit((held) => ({ ...held, settings: { ...held.settings, owner: older } }), LINE);
  await named.names.keep('ola', { name: 'Ola', email: older });
  assert.deepEqual([isShutLost, await entry.isShut('Ola')], [true, true]);
});

test('AC3: a name shut out is nobody and unlisted, yet kept when another workspace of its own is deleted', async () => {
  const { named, now } = await openEntered();
  const entry = named.entryIn(named.first.copy);
  await entry.forget(OLA);
  const shut = [await entry.standing('Ola'), await entry.viewer('Ola'), await entry.isShut('ola'), await entry.known()];
  now.audience = null;
  assert.deepEqual(
    [shut, await entry.known()],
    [
      [null, null, true, ['Dana']],
      ['Ola', 'Dana', 'Omar'],
    ],
  );
});

test('AC3: a name kept in no workspace stays listed, and one never entered is not shut out', async () => {
  const { named } = await openEntered();
  const entry = named.entryIn(named.first.copy);
  await entry.enter('Priya');
  assert.deepEqual([await entry.known(), await entry.isShut('Nadia')], [['Dana', 'Priya'], false]);
});

test('AC6: a change saved after the name was given back in another process keeps it', async () => {
  const copy = await openEntered();
  giveBackInStore(copy, 'Priya');
  await renamed(copy);
  const { store } = copy.named.first;
  assert.deepEqual([store.kept?.name, store.kept?.settings.ownerName], ['Lumen Works', nameEmail('Priya')]);
});

test('the owner’s name is asked for with nothing else of the workspace read', async () => {
  const copy = await openEntered();
  giveBackInStore(copy, 'Priya');
  const { copy: acme, store } = copy.named.first;
  store.byId = () => Promise.reject(new Error('a workspace was read'));
  store.asKept = () => Promise.reject(new Error('a workspace was read'));
  assert.equal((await acme.nameRead())?.settings.ownerName, nameEmail('Priya'));
});

test('a change held while the name is being read stays, and the name read before it is not put over it', async () => {
  const copy = await openEntered();
  const { copy: acme, store } = copy.named.first;
  const { kept } = store;
  const read = Promise.withResolvers<typeof kept>();
  const owned = store.owned.bind(store);
  store.owned = () => read.promise;
  const reading = acme.nameRead();
  store.owned = owned;
  await renamed(copy);
  read.resolve(kept);
  assert.deepEqual([(await reading)?.name, acme.held()?.name], ['Lumen Works', 'Lumen Works']);
});

test('a copy that holds no workspace has no name to read, and is entered by the names', async () => {
  const { named } = await openEntered();
  await named.first.copy.remove({ by: { email: ACCOUNT }, name: 'Acme' });
  const isAlone = await named.teamOf(named.first.copy).isByAccountAlone();
  assert.deepEqual([await named.first.copy.nameRead(), isAlone], [null, false]);
});
