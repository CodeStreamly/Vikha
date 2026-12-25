// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A browser keeps a bounded set of sign-ins over HTTP: past it the oldest leaves with the answer and its session ends,
 * never one in use, and a sign-in made meanwhile is never lost with the one before it.
 *
 * @remarks
 * Called without a socket, as the router answers. Account `n` signed in at the second `n` with the session `access-n` and
 * entered the workspace `own-n`; every one is Dana's to the sign-in server, in memory. The clock stands at
 * 1 800 000 000. `Ola` enters by name, and opens Acme (`workspace-1`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { browserOn } from '../switcherApp.ts';
import { keptCookie, makeEntered, makeKeptSignIn, makeMembership, type Browser } from '../switching.ts';

/** The sign-in server where each session is live, and every access token it was asked about, in order. */
class AskedIdentities extends MemoryIdentities {
  readonly asked: string[] = [];
  /** The access tokens that ran out. */
  readonly ranOut = new Set<string>();

  /** Whose token this is: Dana's, until it ran out or is ended. */
  override person(access: string): Promise<SignedIn | null> {
    this.asked.push(access);
    return Promise.resolve(this.ranOut.has(access) || this.ended.includes(access) ? null : makeSignedIn());
  }
}

/** The account that signed in at this second, its session's token this long when given. */
function makeAccount(at: number, slot = slotFor('account', `person-${String(at)}`), length = 0): KeptSignIn {
  const session = makeSession({ access: `access-${String(at)}`.padEnd(length, 'x'), refresh: 'refresh-0' });
  const way = { kind: 'account', session, email: makeEmail() } as const;
  return makeKeptSignIn({ slot, at, way, entered: [makeEntered({ id: `own-${String(at)}` })] });
}

/** The accounts that signed in at each second from the first to the last. */
function makeAccounts(first: number, last: number): KeptSignIn[] {
  return Array.from({ length: last - first + 1 }, (_, place) => makeAccount(first + place));
}

/** A browser that keeps these sign-ins, with this workspace open, and the sign-in server behind the copy. */
async function browserKeeping(
  kept: readonly KeptSignIn[],
  open = 'none',
): Promise<{ readonly browser: Browser; readonly identities: AskedIdentities }> {
  const identities = new AskedIdentities();
  const signIn = new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
  const cookies = Object.fromEntries(kept.map((one) => keptCookie(one)));
  const others = { [makeEmail()]: [makeMembership({ id: 'own-1', name: 'Acme Studio International' })] };
  return { browser: await browserOn({ signIn }, { ...cookies, vikha_workspace: open }, { others }), identities };
}

/** The request to enter by the name Ola. */
const ENTER_OLA = { method: 'POST', path: '/api/who', body: { name: 'Ola' } } as const;

/** The request for who is signed in. */
const SESSION = { path: '/api/session' } as const;

/** The switcher's list. */
const LIST = { path: '/api/workspaces' } as const;

/** The seconds of the kept sign-ins' cookies an answer set or dropped, in order. */
function secondsOf(cookies: readonly string[]): string[] {
  return cookies.filter((name) => name.startsWith('vikha_in_')).map((name) => name.split('_')[3] ?? 'none');
}

test('a ninth sign-in sends the oldest out of the browser, its session ended', async () => {
  const { browser, identities } = await browserKeeping(makeAccounts(1, 8), 'own-8');
  const [status, , set] = await browser(ENTER_OLA);
  assert.deepEqual([status, secondsOf(set), identities.ended], [200, ['1800000000', '1'], ['access-1']]);
});

test('the sign-in the person is in is never the one to go, however old: the next oldest is', async () => {
  const { browser, identities } = await browserKeeping(makeAccounts(1, 8), 'own-1');
  await browser(ENTER_OLA);
  assert.deepEqual(identities.ended, ['access-2']);
});

test('a browser with more than the bound is brought within it by its next request, with no more checked than the bound', async () => {
  const { browser, identities } = await browserKeeping(makeAccounts(1, 11), 'own-11');
  const [, , set] = await browser(LIST);
  const checked = identities.asked.toSorted((one, other) => one.localeCompare(other, 'en', { numeric: true }));
  const [, , after] = await browser(LIST);
  assert.deepEqual(
    [secondsOf(set), identities.ended, checked, after],
    [
      ['1', '2', '3'],
      ['access-1', 'access-2', 'access-3'],
      Array.from({ length: 11 }, (_, place) => `access-${String(place + 1)}`),
      [],
    ],
  );
});

test('no more than eight leave with one answer, and the rest with the next', async () => {
  const { browser } = await browserKeeping(makeAccounts(1, 18), 'own-18');
  const [, , first] = await browser(SESSION);
  const [, , second] = await browser(SESSION);
  assert.deepEqual(
    [secondsOf(first), secondsOf(second)],
    [
      ['1', '2', '3', '4', '5', '6', '7', '8'],
      ['9', '10'],
    ],
  );
});

test('a request goes through the oldest sign-in of a browser past the bound while its workspace is the open one', async () => {
  const { browser, identities } = await browserKeeping(makeAccounts(1, 9), 'own-1');
  const [status] = await browser(SESSION);
  assert.deepEqual([status, identities.asked[0], identities.ended], [200, 'access-1', ['access-2']]);
});

test('with no workspace open, the sign-in the request goes through stays too: the first by its slot', async () => {
  const first = makeAccount(1, 'a0000000000000000000a');
  const { browser, identities } = await browserKeeping([first, ...makeAccounts(2, 9)]);
  await browser(SESSION);
  assert.deepEqual([identities.asked[0], identities.ended], ['access-1', ['access-2']]);
});

test('a second still to come buys no longer stay: that sign-in is the first to go', async () => {
  const { browser, identities } = await browserKeeping([...makeAccounts(1, 8), makeAccount(1_800_000_001)], 'own-8');
  await browser(SESSION);
  assert.deepEqual(identities.ended, ['access-1800000001']);
});

test('sessions as large as the sign-in server gives go past the bound at the fourth, before a proxy refuses the header', async () => {
  const large = [1, 2, 3, 4].map((at) => makeAccount(at, slotFor('account', String(at)), 1400));
  const { browser } = await browserKeeping(large, 'own-4');
  const [, , set] = await browser(SESSION);
  assert.deepEqual(secondsOf(set), ['1']);
});

test('a switch that takes the cookies past their room lets another sign-in go, not the older one switched to', async () => {
  const [one, ...later] = [1, 2, 3].map((at) => makeAccount(at, slotFor('account', String(at)), 1610));
  const first = makeKeptSignIn({ ...one, entered: [makeEntered({ id: 'quill-1' }), makeEntered({ id: 'own-1' })] });
  const { browser, identities } = await browserKeeping([first, ...later], 'own-3');
  const [, , before] = await browser(SESSION);
  const [status, , set] = await browser({ method: 'PUT', path: '/api/session', body: { workspace: 'own-1' } });
  assert.deepEqual([before, status, secondsOf(set), identities.ended.length], [[], 200, ['1', '2'], 1]);
});

test('of two sign-ins with one account the last serves the browser, and the one before leaves and is ended', async () => {
  const slot = slotFor('account', 'person-1');
  const { browser, identities } = await browserKeeping([makeAccount(1, slot), makeAccount(2, slot)]);
  const [status, , set] = await browser(SESSION);
  assert.deepEqual(
    [status, identities.asked[0], secondsOf(set), identities.ended],
    [200, 'access-2', ['1'], ['access-1']],
  );
});

test('signing out of an account kept twice leaves neither: the one before does not sign the browser in again', async () => {
  const slot = slotFor('account', 'person-1');
  const { browser, identities } = await browserKeeping([makeAccount(1, slot), makeAccount(2, slot)]);
  await browser({ method: 'POST', path: '/api/sign-out' });
  const [status] = await browser(SESSION);
  assert.deepEqual([identities.ended, status], [['access-2', 'access-1'], 401]);
});

test('an account signed in again while its sign-in before goes past the bound keeps the one just made', async () => {
  const dana = makeAccount(0, slotFor('account', 'person-1'));
  const { browser, identities } = await browserKeeping([dana, ...makeAccounts(2, 8)], 'own-8');
  await browser({ path: '/auth/start/google' });
  await Promise.all([browser({ path: '/auth/back?code=code-1' }), browser(ENTER_OLA)]);
  const ended = new Set(identities.ended);
  identities.asked.length = 0;
  await browser(LIST);
  assert.deepEqual([[...ended], identities.asked.includes('access-1')], [['access-0'], true]);
});

test('a sign-in whose renewed session takes the cookies past their room leaves with that answer, the new session ended', async () => {
  const kept = [1, 2, 3].map((at) => makeAccount(at, slotFor('account', String(at)), 1610));
  const { browser, identities } = await browserKeeping(kept, 'own-3');
  identities.ranOut.add('access-1'.padEnd(1610, 'x'));
  const renewed = makeSession({ access: 'access-new'.padEnd(2400, 'x'), refresh: 'refresh-new' });
  identities.renewals.set('refresh-0', renewed);
  const [status, , set] = await browser({ path: '/api/invitations' });
  assert.deepEqual([status, new Set(secondsOf(set)), identities.ended], [200, new Set(['1']), [renewed.access]]);
  assert.deepEqual((await browser({ path: '/api/invitations' }))[2], []);
});
