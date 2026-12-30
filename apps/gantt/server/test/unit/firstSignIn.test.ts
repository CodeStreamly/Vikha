// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in to an empty copy: the first person in, by an offered way and a vouched-for email, comes in, and
 * owns the workspace they then make (#386).
 *
 * @remarks
 * Anyone else is refused as before. The first member into a workspace with no owner becomes it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { makeEmail } from '../factories.ts';
import { openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeAnswer, makeProof, makeSignedIn, MemoryIdentities, unheard } from '../signingIn.ts';

/** Pat's account: nobody in the seed, signed in through Google with a vouched-for email. */
function makePatAccount(over: Parameters<typeof makeSignedIn>[0] = {}): ReturnType<typeof makeSignedIn> {
  return makeSignedIn({ id: 'person-7', email: 'pat@acme.example', name: 'Pat Lee', ...over });
}

/** This account signs in with `code-1` into this copy: whether it got in, and the copy's workspace's name after. */
async function signedInto(memory: MemoryCopy, account = makePatAccount()): Promise<readonly [boolean, unknown]> {
  const service = new SignInService(new MemoryIdentities(account), new CountingSecrets(), memory.door);
  const finished = await service.finish(makeAnswer(), makeProof());
  return [finished.ok, memory.store.kept?.name ?? null];
}

test("the first person into an empty copy gets in, and owns the demo they make, in its PM's seat", async () => {
  const memory = await openCopy();
  const service = new SignInService(new MemoryIdentities(makePatAccount()), new CountingSecrets(), memory.door);
  const finished = await service.finish(makeAnswer(), makeProof());
  const isNew = memory.copy.isEmpty();
  await memory.copy.welcome(makePatAccount());
  assert.deepEqual(
    [finished.ok, isNew, await service.viewer(makePatAccount())],
    [true, true, { name: 'Pat Lee', email: 'pat@acme.example', picture: null, member: 'pm-1', role: 'owner' }],
  );
});

test('an account the provider does not vouch for does not get into an empty copy', async () => {
  assert.deepEqual(await signedInto(await openCopy(), makePatAccount({ emailVerified: false })), [false, null]);
});

test('an account made with a password does not get into an empty copy', async () => {
  assert.deepEqual(await signedInto(await openCopy(), makePatAccount({ ways: ['email'] })), [false, null]);
});

test('into a copy that holds a workspace, someone off its team still does not get in', async () => {
  assert.deepEqual(await signedInto(await openKeptCopy()), [false, 'Acme']);
});

test('the first member to sign in to a workspace nobody owns becomes its owner; the next is a member', async () => {
  const memory = await openKeptCopy();
  const dana = new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.door);
  await dana.finish(makeAnswer(), makeProof());
  const pat = makeSignedIn({ email: 'other@acme.example' });
  assert.deepEqual(
    [memory.store.kept?.settings.owner, (await dana.viewer(makeSignedIn())).role, (await dana.viewer(pat)).role],
    ['dana@acme.example', 'owner', 'member'],
  );
});

test('a member already signed in becomes the owner of a workspace nobody owns on their next request', async () => {
  const memory = await openKeptCopy();
  const identities = new MemoryIdentities();
  identities.live.set('access-5', makeSignedIn());
  const service = new SignInService(identities, new CountingSecrets(), memory.door);
  const known = await service.standing({ access: 'access-5' }, unheard);
  assert.deepEqual([known?.isIn, memory.store.kept?.settings.owner], [true, 'dana@acme.example']);
});

test('an account whose email the provider does not vouch for has no role but member', async () => {
  const memory = await openCopy();
  await signedInto(memory);
  const service = new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.door);
  assert.equal((await service.viewer(makePatAccount({ emailVerified: false }))).role, 'member');
});

test("a person in another of the copy's workspaces only gets in, and never becomes the owner of the copy's first", async () => {
  const memory = await openKeptCopy();
  memory.belonging.theirs.set(makeEmail('pat'), ['lumen-1']);
  const service = new SignInService(new MemoryIdentities(makePatAccount()), new CountingSecrets(), memory.door);
  const finished = await service.finish(makeAnswer(), makeProof());
  assert.deepEqual(
    [finished.ok && finished.person.email, memory.store.kept?.settings.owner ?? null],
    [makePatAccount().email, null],
  );
});

test("a session of someone in another of the copy's workspaces is kept on every request, and ends once they belong nowhere", async () => {
  const memory = await openKeptCopy();
  memory.belonging.theirs.set(makeEmail('pat'), ['lumen-1']);
  const identities = new MemoryIdentities(makePatAccount());
  identities.live.set('access-9', makePatAccount());
  const service = new SignInService(identities, new CountingSecrets(), memory.door);
  const kept = await service.standing({ access: 'access-9' }, unheard);
  memory.belonging.theirs.delete(makeEmail('pat'));
  assert.deepEqual([kept?.isIn, (await service.standing({ access: 'access-9' }, unheard))?.isIn], [true, false]);
});

test('in a copy that holds no workspace the person is on no chart', async () => {
  const service = new SignInService(new MemoryIdentities(), new CountingSecrets(), (await openCopy()).door);
  const { member, role } = await service.viewer(makeSignedIn());
  assert.deepEqual([member, role], [null, 'member']);
});
