// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An account in no workspace whose access token ran out (#713): the session renewed is kept whichever request renews
 * it, at the copy's own address and at a workspace's, where the copy's workspaces have host names and where they have
 * none.
 *
 * @remarks
 * Called without a socket over the copy in memory of `test/waiting.ts`, whose sign-in server renews a refresh token
 * once, as the real one does.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { signInsIn } from '../../src/interface/signInCookies.ts';
import { said } from '../hostBrowser.ts';
import { makeSession, makeSignedIn } from '../signingIn.ts';
import { heldAs, holding, makeOmar, NET, waitingCopy } from '../waiting.ts';

/** The address of Acme, Dana's. */
const ACME = 'https://acme.vikha.acme.example';

/** The copy these tests ask. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** The copy's browser holding Omar's sign-in, live, with nothing entered. */
function omarHeld(copy: Copy): void {
  holding(copy, NET, [heldAs(copy, makeOmar(), { entered: [] })]);
}

/** Omar's access token run out in this copy's browser, its refresh token good for one renewal. */
function omarRanOut({ identities }: Copy): void {
  identities.live.delete('access-person-2');
  identities.renewals.set('refresh-person-2', makeSession({ access: 'access-2', refresh: 'refresh-2' }));
}

/** What the session says at the copy's own address once Omar's session ran out and this was the first request after. */
async function reasonAfter(copy: Copy, asked: string): Promise<string | undefined> {
  omarRanOut(copy);
  await copy.browser.ask(asked);
  return said(await copy.browser.ask(`${NET}/api/session`)).reason;
}

/** The same where the copy's workspaces have host names and where they have none, this route asked first. */
async function reasonsAfter(path: string): Promise<(string | undefined)[]> {
  const [named, alone] = [await waitingCopy(), await waitingCopy({ on: 'alone' })];
  omarHeld(named);
  omarHeld(alone);
  return [await reasonAfter(named, `${NET}${path}`), await reasonAfter(alone, `${NET}${path}`)];
}

test('an account in none keeps its sign-in when the list of workspaces is what renews its session', async () => {
  assert.deepEqual(await reasonsAfter('/api/workspaces'), ['no-workspace', 'no-workspace']);
});

test('an account in none keeps its sign-in when a route that refuses it is what renews its session', async () => {
  assert.deepEqual(await reasonsAfter('/api/plan'), ['no-workspace', 'no-workspace']);
});

test('an account in none keeps its sign-in when a workspace’s address is where its session is renewed', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  await copy.browser.ask(`${NET}/api/workspaces`);
  assert.equal(await reasonAfter(copy, `${ACME}/api/plan`), 'no-workspace');
});

test('an account in none keeps its sign-in when the one asked after it is who a workspace’s address answers', async () => {
  const copy = await waitingCopy();
  const [first, second] = [
    { slot: `a${'0'.repeat(20)}`, entered: [] },
    { slot: `a${'f'.repeat(20)}`, entered: [] },
  ];
  holding(copy, NET, [heldAs(copy, makeOmar(), first), heldAs(copy, makeSignedIn(), second)]);
  await copy.browser.ask(`${NET}/api/workspaces`);
  omarRanOut(copy);
  const { status, body } = await copy.browser.ask(`${ACME}/api/session`);
  assert.deepEqual([status, said({ body }).person?.name], [200, 'Dana']);
  const kept = copy.browser.set.filter((line) => line.startsWith(`vikha_on_${first.slot}`)).at(-1) ?? '';
  const [omar] = signInsIn(kept.replace('vikha_on_', 'vikha_in_'));
  assert.partialDeepStrictEqual(omar?.way, { session: { access: 'access-2', refresh: 'refresh-2' } });
});

test('an account in none whose session nothing renews any more is nobody after the same requests', async () => {
  const copy = await waitingCopy();
  omarHeld(copy);
  copy.identities.live.clear();
  copy.identities.renewals.clear();
  await copy.browser.ask(`${NET}/api/workspaces`);
  const refused = await copy.browser.ask(`${NET}/api/plan`);
  assert.deepEqual([refused.status, (await copy.browser.ask(`${NET}/api/session`)).status], [401, 401]);
});
