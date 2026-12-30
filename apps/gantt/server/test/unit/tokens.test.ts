// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A code becomes tokens once, with the verifier that answers its challenge; a refresh token becomes new tokens, again
 * too within thirty seconds; a code sent a second time, or a refresh token sent after them once its tokens are used,
 * ends the connection; an access token works for its resource until it expires or is revoked.
 *
 * @remarks
 * The counting secrets make the first code `secret-1`, then the access token `secret-2` and the refresh token
 * `secret-3`, then `secret-4` and `secret-5` after a refresh; the grant is `client-2` (the second id given).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { allowed, makeAccess, makeCodePlace, makeVerified, refreshing, refusedAs } from '../access.ts';
import {
  makeAuthorizationAsk,
  makeGrant,
  makeGrantPerson,
  makeRegistration,
  makeTokenAsk,
  RESOURCE,
} from '../factories.ts';

/** A token its client has not used yet, which a code brought. */
const UNUSED = { from: null, usedAt: null, isRevoked: false };

test('the code and its verifier become an access token for an hour and a refresh token, with the rights as scope', async () => {
  const { tokens } = await allowed([makeCodePlace({ rights: 'propose' })]);
  assert.deepEqual(await tokens.exchange(makeTokenAsk()), {
    access: 'secret-2',
    refresh: 'secret-3',
    expiresIn: 3600,
    scope: 'read propose',
  });
});

test('the grant and its tokens are kept as digests, the access token for an hour and the refresh one for 30 days', async () => {
  const { tokens, store } = await allowed();
  await tokens.exchange(makeTokenAsk());
  assert.deepEqual(
    [[...store.grants.values()], [...store.tokens.values()]],
    [
      [{ ...makeGrant(), ...{ isRevoked: false, lastUsedAt: null } }],
      [
        { digest: 'sha:secret-2', grants: ['client-2'], kind: 'access', expiresAt: 1_800_003_600, ...UNUSED },
        { digest: 'sha:secret-3', grants: ['client-2'], kind: 'refresh', expiresAt: 1_802_592_000, ...UNUSED },
      ],
    ],
  );
});

test.each([
  [{ clientId: 'client-9' }, ['invalid_client', 'This client is not registered with the copy']],
  [{ clientId: undefined }, ['invalid_client', 'This client is not registered with the copy']],
  [{ code: 'secret-9' }, ['invalid_grant', 'The code is unknown']],
  [{ code: undefined }, ['invalid_grant', 'The code is unknown']],
  [
    { redirectUri: 'http://localhost:4100/other' },
    ['invalid_grant', 'The redirect URI is not the one the code was issued for'],
  ],
  [{ verifier: `${'d'.repeat(43)}-verifier` }, ['invalid_grant', 'The PKCE verifier does not match']],
  [{ verifier: 'c'.repeat(43).replace('c', '+') }, ['invalid_grant', 'The PKCE verifier does not match']],
  [{ verifier: undefined }, ['invalid_grant', 'The PKCE verifier does not match']],
  [{ resource: 'https://other.acme.example/mcp' }, ['invalid_target', 'Another resource']],
])('an exchange with %j is refused and starts no grant', async (over, refusal) => {
  const { tokens, store } = await allowed();
  assert.deepEqual([await refusedAs(tokens.exchange(makeTokenAsk(over))), store.grants.size], [refusal, 0]);
});

test('a code is refused to another registered client', async () => {
  const { access, tokens } = await allowed();
  await access.register(makeRegistration());
  assert.deepEqual(await refusedAs(tokens.exchange(makeTokenAsk({ clientId: 'client-3' }))), [
    'invalid_grant',
    'The code is unknown',
  ]);
});

test('a code works until its fifth minute ends, and not a second later', async () => {
  const late = await allowed();
  late.moment.at += 300;
  const inTime = await allowed();
  inTime.moment.at += 299;
  assert.deepEqual(
    [await refusedAs(late.tokens.exchange(makeTokenAsk())), (await inTime.tokens.exchange(makeTokenAsk())).access],
    [['invalid_grant', 'The code has expired'], 'secret-2'],
  );
});

test.each([
  [0, 'at once'],
  [300, 'after the code expired'],
])('a code sent again %i seconds later (%s) is refused as used, and its grant revoked', async (later) => {
  const { tokens, moment } = await allowed();
  const first = await tokens.exchange(makeTokenAsk());
  moment.at += later;
  const again = await refusedAs(tokens.exchange(makeTokenAsk()));
  assert.deepEqual(
    [again, await tokens.verify(first.access, RESOURCE)],
    [['invalid_grant', 'The code was used already'], null],
  );
});

test('a code redeemed by a racing exchange between the check and the keeping is refused and its grant revoked', async () => {
  const { tokens, store } = await allowed();
  const racing = store.redeem.bind(store);
  store.redeem = async (code, at, issued) => {
    await racing(code, at, []);
    return racing(code, at, issued);
  };
  const refusal = await refusedAs(tokens.exchange(makeTokenAsk()));
  assert.deepEqual(
    [refusal, store.grants.get('client-2')?.isRevoked],
    [['invalid_grant', 'The code was used already'], true],
  );
});

/** A connection renewed once, its new token used, and the token before sent again half a minute later: refused. */
async function sentAgainLate() {
  const { tokens, store, moment } = await allowed();
  const first = await tokens.exchange(makeTokenAsk());
  const next = await tokens.refresh(refreshing(first.refresh));
  await tokens.verify(next.access, RESOURCE);
  moment.at += 30;
  return { tokens, store, next, used: await refusedAs(tokens.refresh(refreshing(first.refresh))) };
}

test('a refresh token becomes new tokens of the same grant and, these once used, stops in thirty seconds', async () => {
  const { store, next, used } = await sentAgainLate();
  assert.deepEqual(
    [next, store.tokens.get('sha:secret-5')?.grants, used],
    [
      { access: 'secret-4', refresh: 'secret-5', expiresIn: 3600, scope: 'read' },
      ['client-2'],
      ['invalid_grant', 'The refresh token was used or revoked'],
    ],
  );
});

test('a refresh token sent again at once, or by a client that lost the answer, renews the connection each time', async () => {
  const { tokens, store, moment } = await allowed();
  const { refresh } = await tokens.exchange(makeTokenAsk());
  const both = await Promise.all([tokens.refresh(refreshing(refresh)), tokens.refresh(refreshing(refresh))]);
  moment.at += 29;
  const given = [...both, await tokens.refresh(refreshing(refresh))];
  const opened = await Promise.all(given.map(({ access }) => tokens.verify(access, RESOURCE)));
  assert.deepEqual(
    [given.map((one) => one.refresh), opened.map((one) => one?.grants.length), store.tokens.size],
    [['secret-5', 'secret-7', 'secret-9'], [1, 1, 1], 8],
  );
});

test('the thirty seconds go from the renewal that began them, not from the last one within them', async () => {
  const { tokens, moment } = await allowed();
  const { refresh } = await tokens.exchange(makeTokenAsk());
  await tokens.refresh(refreshing(refresh));
  moment.at += 20;
  const { access } = await tokens.refresh(refreshing(refresh));
  await tokens.verify(access, RESOURCE);
  moment.at += 10;
  const [error] = await refusedAs(tokens.refresh(refreshing(refresh)));
  assert.deepEqual([error, await tokens.verify(access, RESOURCE)], ['invalid_grant', null]);
});

test('a refresh token turned over a moment ago renews nothing once the client was disconnected', async () => {
  const { tokens, store } = await allowed();
  const { refresh } = await tokens.exchange(makeTokenAsk());
  await tokens.refresh(refreshing(refresh));
  await store.disconnect('client-2');
  assert.deepEqual(await refusedAs(tokens.refresh(refreshing(refresh))), [
    'invalid_grant',
    'The refresh token was used or revoked',
  ]);
});

test('a used refresh token sent again after them revokes the grant, so the newer tokens stop working too', async () => {
  const { tokens, next } = await sentAgainLate();
  assert.deepEqual(
    [await tokens.verify(next.access, RESOURCE), await refusedAs(tokens.refresh(refreshing(next.refresh)))],
    [null, ['invalid_grant', 'The refresh token was used or revoked']],
  );
});

test.each([
  [{ refreshToken: 'secret-2' }, ['invalid_grant', 'The refresh token is unknown']],
  [{ refreshToken: 'secret-9' }, ['invalid_grant', 'The refresh token is unknown']],
  [{ refreshToken: undefined }, ['invalid_grant', 'The refresh token is unknown']],
  [{ resource: 'https://other.acme.example/mcp' }, ['invalid_target', 'Another resource']],
  [{ clientId: 'client-9' }, ['invalid_client', 'This client is not registered with the copy']],
])('a refresh with %j is refused', async (over, refusal) => {
  const { tokens } = await allowed();
  await tokens.exchange(makeTokenAsk());
  assert.deepEqual(await refusedAs(tokens.refresh({ ...refreshing('secret-3'), ...over })), refusal);
});

test('a refresh token is refused to another registered client and once thirty days are over', async () => {
  const { access, tokens, moment } = await allowed();
  await tokens.exchange(makeTokenAsk());
  await access.register(makeRegistration());
  const other = await refusedAs(tokens.refresh({ ...refreshing('secret-3'), clientId: 'client-3' }));
  moment.at += 2_592_000;
  assert.deepEqual(
    [other, await refusedAs(tokens.refresh(refreshing('secret-3')))],
    [
      ['invalid_grant', 'The refresh token is unknown'],
      ['invalid_grant', 'The refresh token has expired'],
    ],
  );
});

test('a refresh whose connection ended while it was asked is refused', async () => {
  const { tokens, store } = await allowed();
  await tokens.exchange(makeTokenAsk());
  const rotating = store.rotate.bind(store);
  store.rotate = async (...asked) => {
    await store.end('client-2');
    return rotating(...asked);
  };
  const refusal = await refusedAs(tokens.refresh(refreshing('secret-3')));
  assert.deepEqual(
    [refusal, store.grants.get('client-2')?.isRevoked],
    [['invalid_grant', 'The refresh token was used or revoked'], true],
  );
});

test('an access token works for its resource until its hour is over; a refresh token, another resource or none do not', async () => {
  const { tokens, moment } = await allowed([makeCodePlace({ rights: 'propose' })]);
  await tokens.exchange(makeTokenAsk());
  const found = [
    await tokens.verify('secret-2', `${RESOURCE}/`),
    await tokens.verify('secret-3', RESOURCE),
    await tokens.verify('secret-2', 'https://other.acme.example/mcp'),
    await tokens.verify('secret-9', RESOURCE),
  ];
  moment.at += 3600;
  assert.deepEqual(
    [...found, await tokens.verify('secret-2', RESOURCE)],
    [makeVerified({ rights: 'propose', grants: [makeGrant({ rights: 'propose' })] }), null, null, null, null],
  );
});

test('the grant a code starts names the person who allowed the client', async () => {
  const made = makeAccess();
  await made.access.register(makeRegistration());
  const dana = makeGrantPerson();
  await made.access.allow(await made.access.check(makeAuthorizationAsk(), RESOURCE), [
    makeCodePlace({ rights: 'read', person: dana }),
  ]);
  await made.tokens.exchange(makeTokenAsk());
  assert.deepEqual((await made.tokens.verify('secret-2', RESOURCE))?.grants[0]?.person, dana);
});

test('an access token is still good by its digest until it expires or its grant is revoked; a refresh one never', async () => {
  const { tokens, store, moment } = await allowed();
  await tokens.exchange(makeTokenAsk());
  const good = await tokens.stillGood('sha:secret-2');
  const refresh = await tokens.stillGood('sha:secret-3');
  moment.at += 3599;
  const lastSecond = (await tokens.stillGood('sha:secret-2'))?.expiresAt;
  moment.at += 1;
  const expired = await tokens.stillGood('sha:secret-2');
  moment.at -= 1;
  await store.revokeGrant('client-2');
  assert.deepEqual(
    [good, refresh, lastSecond, expired, await tokens.stillGood('sha:secret-2')],
    [makeVerified(), null, 1_800_003_600, null, null],
  );
});
