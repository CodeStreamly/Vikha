// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in as the page is told: what their account gives, and who they are in the team, found by an
 * email the provider vouches for and by no other; only the team gets in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';
import { CountingSecrets } from '../access.ts';
import { MemoryIdentities, makeSignedIn, makeStrangerEmail } from '../signingIn.ts';
import { FIXTURES } from '../support.ts';

/** A sign-in server that exchanges the code and then names nobody for the token it gave. */
class NamelessIdentities extends MemoryIdentities {
  /** Nobody, whatever the token. */
  override person(): Promise<SignedIn | null> {
    return Promise.resolve(null);
  }
}

/** Sign-in over the fixtures' team, where Dana's address is dev-1's. */
const service = (identities = new MemoryIdentities()) =>
  new SignInService(identities, new CountingSecrets(), new TomlTeamFile(`${FIXTURES}config.toml`));

test("a verified email finds the person in the team, and the account's name and photo go with it", async () => {
  const viewer = await service().viewer(
    makeSignedIn({ name: 'Dana Reyes', picture: 'https://photos.acme.example/d.png' }),
  );
  assert.deepEqual(viewer, {
    name: 'Dana Reyes',
    email: 'dana@acme.example',
    picture: 'https://photos.acme.example/d.png',
    member: 'dev-1',
  });
});

test('an email the provider does not vouch for finds nobody in the team', async () => {
  assert.equal((await service().viewer(makeSignedIn({ emailVerified: false }))).member, null);
});

test("an account whose email is not on the copy's team is refused at the door and its session is ended", async () => {
  const identities = new MemoryIdentities(makeSignedIn({ email: makeStrangerEmail() }));
  const finished = await service(identities).finish('code-1', 'secret-1');
  assert.deepEqual(
    [finished, identities.ended],
    [
      { ok: false, reason: "omar@elsewhere.example is not on this copy's team; ask its owner to add you" },
      ['access-1'],
    ],
  );
});

test('an account the provider does not vouch for is refused even with a team email', async () => {
  const identities = new MemoryIdentities(makeSignedIn({ emailVerified: false }));
  const finished = await service(identities).finish('code-1', 'secret-1');
  assert.deepEqual([finished.ok, identities.ended], [false, ['access-1']]);
});

test('a team member signs in, and a session of someone off the team opens nothing', async () => {
  const member = await service().finish('code-1', 'secret-1');
  const stranger = new MemoryIdentities();
  stranger.live.set('access-9', makeSignedIn({ email: makeStrangerEmail() }));
  assert.deepEqual([member.ok, await service(stranger).who({ access: 'access-9' })], [true, null]);
});

test('an account the provider cannot name after the exchange is refused without a name and its session is ended', async () => {
  const identities = new NamelessIdentities();
  const finished = await service(identities).finish('code-1', 'secret-1');
  assert.deepEqual(
    [finished, identities.ended],
    [{ ok: false, reason: "This account is not on this copy's team; ask its owner to add you" }, ['access-1']],
  );
});
