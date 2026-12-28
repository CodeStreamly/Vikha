// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A connection renewed whose client never got the answer (a computer that fell asleep, a network that dropped): it goes
 * on with the refresh token it holds, and what was issued on the way opens nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { allowed, refreshing, refusedAs } from '../access.ts';
import { makeTokenAsk, RESOURCE } from '../factories.ts';

/** Why a refresh token that renews nothing any more is refused. */
const USED = ['invalid_grant', 'The refresh token was used or revoked'];

/** The Acme Agent connected, with its first refresh token turned over once and the answer lost. */
async function makeLost() {
  const made = await allowed();
  const { refresh } = await made.tokens.exchange(makeTokenAsk());
  return { ...made, refresh, lost: await made.tokens.refresh(refreshing(refresh)) };
}

test('a client that lost the answer renews with the same refresh token half an hour and a night later', async () => {
  const { tokens, moment, refresh } = await makeLost();
  moment.at += 1800;
  await tokens.refresh(refreshing(refresh));
  moment.at += 28_800;
  const { access } = await tokens.refresh(refreshing(refresh));
  assert.equal((await tokens.verify(access, RESOURCE))?.grants.length, 1);
});

test('tokens that never reached their client stop at the next renewal, and one of them sent ends the connection', async () => {
  const { tokens, moment, refresh, lost } = await makeLost();
  moment.at += 30;
  const { access } = await tokens.refresh(refreshing(refresh));
  const told = [
    await tokens.verify(lost.access, RESOURCE),
    (await tokens.verify(access, RESOURCE))?.grants.length,
    await refusedAs(tokens.refresh(refreshing(lost.refresh))),
    await tokens.verify(access, RESOURCE),
  ];
  assert.deepEqual(told, [null, 1, USED, null]);
});

test('a refresh token whose tokens were used renews nothing, whether they called or were turned over', async () => {
  const [called, turned] = [await makeLost(), await makeLost()];
  await called.tokens.verify(called.lost.access, RESOURCE);
  await turned.tokens.refresh(refreshing(turned.lost.refresh));
  const told = await Promise.all(
    [called, turned].map(({ tokens, moment, refresh }) => {
      moment.at += 30;
      return refusedAs(tokens.refresh(refreshing(refresh)));
    }),
  );
  assert.deepEqual(told, [USED, USED]);
});

test('of two windows that renewed at once, the one that called later goes on as well', async () => {
  const { tokens, moment, refresh, lost } = await makeLost();
  const other = await tokens.refresh(refreshing(refresh));
  await tokens.verify(lost.access, RESOURCE);
  moment.at += 1800;
  const opened = [await tokens.verify(other.access, RESOURCE), await tokens.verify(lost.access, RESOURCE)];
  assert.deepEqual(
    opened.map((one) => one?.grants.length),
    [1, 1],
  );
});

test('two windows that wake together after a lost answer both go on, though the first has called already', async () => {
  const { tokens, moment, refresh } = await makeLost();
  moment.at += 28_800;
  const one = await tokens.refresh(refreshing(refresh));
  const two = await tokens.refresh(refreshing(refresh));
  await tokens.verify(one.access, RESOURCE);
  moment.at += 29;
  const three = await tokens.refresh(refreshing(refresh));
  const opened = await Promise.all([one, two, three].map(({ access }) => tokens.verify(access, RESOURCE)));
  moment.at += 1;
  assert.deepEqual(
    [opened.map((each) => each?.grants.length), await refusedAs(tokens.refresh(refreshing(refresh)))],
    [[1, 1, 1], USED],
  );
});

test('a token is told to be used once, by its first call for this resource', async () => {
  const { tokens, store, lost } = await makeLost();
  const told: string[] = [];
  const arriving = store.arrived.bind(store);
  store.arrived = (digest, at) => {
    told.push(`${digest} ${String(at)}`);
    return arriving(digest, at);
  };
  await tokens.verify(lost.access, 'https://other.acme.example/mcp');
  await tokens.verify(lost.access, RESOURCE);
  await tokens.verify(lost.access, RESOURCE);
  assert.deepEqual(told, ['sha:secret-4 1800000000']);
});
