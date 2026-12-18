// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in to an empty copy: the first person in, by an offered way and a vouched-for email, owns its new demo.
 *
 * @remarks
 * Anyone else is refused as before. The first member into a workspace with no owner becomes it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets } from '../access.ts';
import { openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeSignedIn, MemoryIdentities } from '../signingIn.ts';

/** Pat's account: nobody in the seed, signed in through Google with a vouched-for email. */
function makePatAccount(over: Parameters<typeof makeSignedIn>[0] = {}): ReturnType<typeof makeSignedIn> {
  return makeSignedIn({ id: 'person-7', email: 'pat@acme.example', name: 'Pat Lee', ...over });
}

/** This account signs in with `code-1` into this copy: whether it got in, and the copy's workspace's name after. */
async function signedInto(memory: MemoryCopy, account = makePatAccount()): Promise<readonly [boolean, unknown]> {
  const service = new SignInService(new MemoryIdentities(account), new CountingSecrets(), memory.copy);
  const finished = await service.finish('code-1', 'secret-1');
  return [finished.ok, memory.store.kept?.name ?? null];
}

test('the first person into an empty copy gets in and is the owner of its new demo', async () => {
  const memory = await openCopy();
  const service = new SignInService(new MemoryIdentities(makePatAccount()), new CountingSecrets(), memory.copy);
  const isEmptyBefore = service.isEmpty();
  const finished = await service.finish('code-1', 'secret-1');
  assert.deepEqual(
    [isEmptyBefore, finished.ok, service.isEmpty(), await service.viewer(makePatAccount())],
    [
      true,
      true,
      false,
      { name: 'Pat Lee', email: 'pat@acme.example', picture: null, member: 'person-7', role: 'owner' },
    ],
  );
});

test('an account the provider does not vouch for makes no demo and does not get in', async () => {
  assert.deepEqual(await signedInto(await openCopy(), makePatAccount({ emailVerified: false })), [false, null]);
});

test('an account made with a password makes no demo and does not get in', async () => {
  assert.deepEqual(await signedInto(await openCopy(), makePatAccount({ ways: ['email'] })), [false, null]);
});

test('into a copy that holds a workspace, someone off its team still does not get in', async () => {
  assert.deepEqual(await signedInto(await openKeptCopy()), [false, 'Acme']);
});

test('the first member to sign in to a workspace nobody owns becomes its owner; the next is a member', async () => {
  const memory = await openKeptCopy();
  const dana = new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.copy);
  await dana.finish('code-1', 'secret-1');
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
  const service = new SignInService(identities, new CountingSecrets(), memory.copy);
  const known = await service.who({ access: 'access-5' });
  assert.deepEqual(
    [known?.person.email, memory.store.kept?.settings.owner],
    ['dana@acme.example', 'dana@acme.example'],
  );
});

test('an account whose email the provider does not vouch for has no role but member', async () => {
  const memory = await openCopy();
  await signedInto(memory);
  const service = new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.copy);
  assert.equal((await service.viewer(makePatAccount({ emailVerified: false }))).role, 'member');
});
