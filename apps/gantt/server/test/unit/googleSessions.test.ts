// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sessions a copy with its own Google client keeps: known by the digest of their token, thirty days long, extended
 * by use, ended at once, and closed to a company no longer admitted.
 *
 * @remarks
 * Google is in memory (`test/ownSignIn.ts`); nothing is sent anywhere. The clock stands at 15 Jan 2027.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { GoogleIdentities } from '../../src/infrastructure/google/identities.ts';
import {
  FIRST,
  makeClaims,
  makeCopyClient,
  makeGoogle,
  makeOwnParts,
  makeSessionPerson,
  MemoryProvider,
  NOW,
  stopTheClock,
} from '../ownSignIn.ts';
import { anyone, makeAnswer, makeProof } from '../signingIn.ts';

stopTheClock();

test('the session is kept by the digest of its token for thirty days, under the id Google gives, and names its person', async () => {
  const { google, sessions } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(
    [[...sessions.kept], await google.person('secret-1'), await google.person('secret-2')],
    [
      [['sha:secret-1', { person: makeSessionPerson(), endsAt: 1_802_592_000 }]],
      { ...makeSessionPerson(), emailVerified: true, ways: ['google'] },
      null,
    ],
  );
});

test('an account with no name, photo or company is named by its email', async () => {
  const claims = makeClaims({ email: 'dana@gmail.com', name: undefined, picture: undefined, hd: undefined });
  const { google } = makeGoogle(new MemoryProvider(claims), {
    client: makeCopyClient({ audience: { kind: 'anyone' } }),
  });
  await google.exchange(makeAnswer(), makeProof(), anyone);
  assert.deepEqual(await google.person('secret-1'), {
    ...makeSessionPerson({ email: 'dana@gmail.com', name: 'dana@gmail.com', picture: null, domain: null }),
    ...{ emailVerified: true, ways: ['google'] },
  });
});

test('a session used within a day is left as it is; after a day it is asked to renew, and runs thirty days from then', async () => {
  const { google, sessions, moment } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  moment.at = NOW + 86_400;
  const sameDay = await google.person('secret-1');
  moment.at = NOW + 86_401;
  const nextDay = await google.person('secret-1');
  const renewed = await google.renew('secret-1');
  assert.deepEqual(
    [sameDay?.id, nextDay, renewed, sessions.kept.get('sha:secret-1')?.endsAt, (await google.person('secret-1'))?.id],
    ['sub-dana', null, FIRST.session, 1_802_678_401, 'sub-dana'],
  );
});

test('a session not used for thirty days neither names anyone nor renews', async () => {
  const { google, moment } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  moment.at = NOW + 2_592_000;
  assert.deepEqual([await google.person('secret-1'), await google.renew('secret-1')], [null, null]);
});

test('a session ended is gone at once: its token names nobody and nothing renews it', async () => {
  const { google, sessions } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  await google.end('secret-1');
  assert.deepEqual(
    [await google.person('secret-1'), await google.renew('secret-1'), sessions.kept.size],
    [null, null, 0],
  );
});

test('a session of a company the client no longer admits names nobody', async () => {
  const { google, sessions } = makeGoogle();
  await google.exchange(makeAnswer(), makeProof(), anyone);
  const parts = makeOwnParts({ sessions });
  const lumen = makeCopyClient({ audience: { kind: 'company', domain: 'lumen.example' } });
  assert.equal(await new GoogleIdentities(lumen, parts).person('secret-1'), null);
});
