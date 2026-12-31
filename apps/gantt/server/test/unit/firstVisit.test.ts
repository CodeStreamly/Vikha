// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit (#386): whoever is new to a copy is let in with no workspace, and nothing is made until they ask for
 * one; an empty copy's first is made as its maker asks, and by one person only.
 *
 * @remarks
 * The copy is in memory (`test/naming.ts`, `test/copying.ts`), empty unless a test holds Acme in it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { openNamedCopy, type NamedMemoryCopy } from '../naming.ts';
import { makeAnswer, makeProof, makeSignedIn, MemoryIdentities, unheard } from '../signingIn.ts';
import { makeAskedWorkspace } from '../switching.ts';

/** Every workspace the copy holds, its first one first: the name, the address, the owner and what it started from. */
function heldIn({ first }: NamedMemoryCopy): unknown[] {
  const held = [first.store.kept, ...first.store.beside].filter((one) => one !== null);
  return held.map(({ name, address, settings }) => [name, address, settings.owner, settings.origin]);
}

test('AC1: a name new to the copy is kept and is in no workspace, and none is made for it', async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  const ola = await entry.enter('Ola Berg');
  const standing = await entry.standing('ola berg');
  assert.deepEqual(
    [ola.email, standing?.isIn, standing?.person.name, await entry.known(), heldIn(named)],
    [nameEmail('Ola Berg'), false, 'Ola Berg', ['Ola Berg'], []],
  );
});

test('AC1: a name new to a copy that holds an owned workspace is in none either, and none is made for it', async () => {
  const named = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  await named.first.copy.enter(makeEmail());
  const entry = named.entryIn(named.first.copy);
  await entry.enter('Ola');
  assert.deepEqual(
    [(await entry.standing('Ola'))?.isIn, named.first.store.kept?.settings.owner, named.first.store.beside],
    [false, makeEmail(), []],
  );
});

test('AC1: a name the copy does not keep is nobody, never one in no workspace', async () => {
  const named = await openNamedCopy();
  assert.equal(await named.entryIn(named.first.copy).standing('Ola'), null);
});

test('AC1: a name in a workspace stands in it as itself', async () => {
  const named = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  const entry = named.entryIn(named.first.copy);
  await entry.enter('Ola');
  const standing = await entry.standing('Ola');
  assert.deepEqual([standing?.isIn, standing?.person], [true, await entry.signedIn('Ola')]);
});

test('AC1: an account new to a copy on its own machine is let in, and nothing is made for it', async () => {
  const named = await openNamedCopy();
  const refusal = await named.entryIn(named.first.copy).entrance().enters(makeSignedIn());
  assert.deepEqual([refusal, heldIn(named)], [null, []]);
});

test('AC1: an account new to its own machine still owns the workspace nobody owns', async () => {
  const named = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  await named.entryIn(named.first.copy).entrance().enters(makeSignedIn());
  assert.equal(named.first.store.kept?.settings.owner, makeEmail());
});

test('AC1: the first person into an empty copy on a server is let in, and nothing is made for them', async () => {
  const memory = await openCopy();
  const identities = new MemoryIdentities(makeSignedIn());
  const service = new SignInService(identities, new CountingSecrets(), memory.door);
  const finished = await service.finish(makeAnswer(), makeProof());
  assert.deepEqual(
    [finished.ok, memory.store.kept, (await service.standing({ access: 'access-1' }, unheard))?.isIn, identities.ended],
    [true, null, false, []],
  );
});

test('AC1: an empty copy’s first workspace is made at the last step, by the name and the address asked for', async () => {
  const [empty, example] = [await openNamedCopy(), await openNamedCopy()];
  const asked = { name: 'Lumen Works', address: 'lumen' };
  await empty.workspaces.make(makeNewcomer(), makeAskedWorkspace(asked));
  await example.workspaces.make(makeNewcomer(), makeAskedWorkspace({ ...asked, start: 'example' }));
  assert.deepEqual(
    [heldIn(empty), empty.workspaces.first().held()?.name, heldIn(example), example.workspaces.first().held()?.name],
    [
      [['Lumen Works', 'lumen', 'pat@acme.example', 'made']],
      'Lumen Works',
      [['Lumen Works', 'lumen', 'pat@acme.example', 'demo']],
      'Lumen Works',
    ],
  );
});

test('AC1: the copy’s first is made for one person only: another who asks for it at once gets none', async () => {
  const named = await openNamedCopy();
  const { workspaces } = named;
  const [pat, omar] = [makeNewcomer(), makeNewcomer({ id: 'person-8', email: makeEmail('omar') })];
  const made = await Promise.all([
    workspaces.makeFirst(pat, makeAskedWorkspace()),
    workspaces.makeFirst(omar, makeAskedWorkspace({ name: 'Lumen Works', start: 'example' })),
  ]);
  assert.deepEqual(
    [made.map((one) => one?.name ?? null), heldIn(named)],
    [['Studio', null], [['Studio', 'studio', 'pat@acme.example', 'made']]],
  );
});

test('AC1: a copy that holds a workspace beside its deleted first has no first left to make', async () => {
  const named = await openNamedCopy();
  await named.workspaces.make(makeNewcomer(), makeAskedWorkspace());
  await named.workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Lumen Works' }));
  await named.first.copy.remove({ by: { email: makeEmail('pat') }, name: 'Studio' });
  const [before, isNone] = [named.first.copy.parts(), await named.workspaces.holdsNone()];
  const made = await named.workspaces.makeFirst(makeNewcomer(), makeAskedWorkspace({ name: 'Quillbrook' }));
  assert.deepEqual([isNone, made, named.first.copy.parts() === before], [false, null, true]);
});
