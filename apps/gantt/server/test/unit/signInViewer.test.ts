// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in as the page is told: what their account gives, and who they are in the team, found by an
 * email the provider vouches for and by no other; only the team gets in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { Exchanged, SignedIn } from '../../src/application/signInPorts.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeAnswer, makeProof, makeSignedIn, makeStrangerEmail, MemoryIdentities, unheard } from '../signingIn.ts';

/** A sign-in server that exchanges the code and then names nobody for the token it gave. */
class NamelessIdentities extends MemoryIdentities {
  /** Nobody, whatever the token. */
  override person(): Promise<SignedIn | null> {
    return Promise.resolve(null);
  }
}

/** Sign-in into a copy whose workspace has the fixtures' team, where Dana's address is dev-1's. */
async function service(identities = new MemoryIdentities()): Promise<SignInService> {
  return new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
}

/** Sign in with `code-1` at this server: what the copy answered, and the sessions it ended. */
async function finishedAt(identities: MemoryIdentities): Promise<readonly [Exchanged, readonly string[]]> {
  const finished = await (await service(identities)).finish(makeAnswer(), makeProof());
  return [finished, identities.ended];
}

test("a verified email finds the person in the team, and the account's name and photo go with it", async () => {
  const viewer = await (
    await service()
  ).viewer(makeSignedIn({ name: 'Dana Reyes', picture: 'https://photos.acme.example/d.png' }));
  assert.deepEqual(viewer, {
    name: 'Dana Reyes',
    email: 'dana@acme.example',
    picture: 'https://photos.acme.example/d.png',
    member: 'dev-1',
    role: 'member',
  });
});

test('an email the provider does not vouch for finds nobody in the team', async () => {
  assert.equal((await (await service()).viewer(makeSignedIn({ emailVerified: false }))).member, null);
});

test("an account whose email is not on the copy's team is refused at the door and its session is ended", async () => {
  assert.deepEqual(await finishedAt(new MemoryIdentities(makeSignedIn({ email: makeStrangerEmail() }))), [
    { ok: false, reason: 'omar@elsewhere.example may not sign in to this copy; ask its owner to add you' },
    ['access-1'],
  ]);
});

test('an account the provider does not vouch for is refused even with a team email', async () => {
  const [finished, ended] = await finishedAt(new MemoryIdentities(makeSignedIn({ emailVerified: false })));
  assert.deepEqual([finished.ok, ended], [false, ['access-1']]);
});

test('a team member signs in, and a session of someone off the team opens nothing', async () => {
  const member = await (await service()).finish(makeAnswer(), makeProof());
  const stranger = new MemoryIdentities();
  stranger.live.set('access-9', makeSignedIn({ email: makeStrangerEmail() }));
  assert.deepEqual(
    [member.ok, (await (await service(stranger)).standing({ access: 'access-9' }, unheard))?.isIn],
    [true, false],
  );
});

test('an account the provider cannot name after the exchange is refused without a name and its session is ended', async () => {
  assert.deepEqual(await finishedAt(new NamelessIdentities()), [
    { ok: false, reason: 'This account may not sign in to this copy; ask its owner to add you' },
    ['access-1'],
  ]);
});

test("an account made with a password and a team member's email is not that member", async () => {
  assert.deepEqual(await finishedAt(new MemoryIdentities(makeSignedIn({ ways: ['email'] }))), [
    { ok: false, reason: 'dana@acme.example may not sign in to this copy; ask its owner to add you' },
    ['access-1'],
  ]);
});

test('an account that also has a password gets in through the offered way it signed in with', async () => {
  const [finished, ended] = await finishedAt(new MemoryIdentities(makeSignedIn({ ways: ['email', 'google'] })));
  assert.deepEqual([finished.ok, ended], [true, []]);
});

test('a sign-in begins with three secrets: the verifier sent only as its challenge, the state and the nonce as they are', async () => {
  const identities = new MemoryIdentities();
  const begun = (await service(identities)).begin('google', 'https://vikha.local/auth/back');
  assert.deepEqual(
    [begun?.proof, identities.begun],
    [makeProof(), [{ challenge: 'secret-1', state: 'secret-2', nonce: 'secret-3' }]],
  );
});
