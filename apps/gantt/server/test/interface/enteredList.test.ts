// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A sign-in's cookie stays within what a browser stores, however many workspaces are entered with it: the ones entered
 * first are forgotten, never the open one, and each forgotten one is still listed while its person belongs to it.
 *
 * @remarks
 * Called without a socket, as the router answers. A browser refuses a cookie of more than 4096 bytes and keeps nothing
 * of it, so the person would be signed out. Dana's session is live at the sign-in server, in memory; her workspaces are
 * numbered from 1, in the order she entered them.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { signInLine, signInsIn } from '../../src/interface/signInCookies.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { browserOn } from '../switcherApp.ts';
import { holding, NET, waitingCopy } from '../waiting.ts';
import { keptCookie, makeEntered, makeKeptSignIn, makeMembership } from '../switching.ts';

/** The id of her workspace at this place, as long as a real one. */
function idOf(place: number): string {
  return `own-${String(place)}-`.padEnd(36, '0');
}

/** Dana's account at the second 1, its access token this long, this many workspaces entered, `own-1` the first. */
function makeAccount(count: number, length: number, name = 'Acme'): KeptSignIn {
  const session = makeSession({ access: 'access-1'.padEnd(length, 'x'), refresh: 'refresh-1' });
  const way = { kind: 'account', session, email: makeEmail() } as const;
  const entered = Array.from({ length: count }, (_, at) => makeEntered({ id: idOf(at + 1), name }));
  return makeKeptSignIn({ slot: slotFor('account', 'person-1'), at: 1, way, entered });
}

/** The places of the workspaces this line keeps, as the browser sends them back. */
function placesIn(line: string): number[] {
  const [kept] = signInsIn(line.slice(0, line.indexOf(';')));
  return (kept?.entered ?? []).map(({ id }) => Number(id.split('-')[1]));
}

test('a sign-in whose cookie fits keeps every workspace entered with it', () => {
  assert.deepEqual(placesIn(signInLine(makeAccount(3, 1400), idOf(1))), [1, 2, 3]);
});

test('a cookie at the most a browser stores loses none, and one a step longer loses the first entered only', () => {
  const lines = [1692, 1693].map((length) => signInLine(makeAccount(20, length)));
  assert.deepEqual(
    lines.map((line) => [line.length, placesIn(line).length, placesIn(line)[0]]),
    [
      [4096, 20, 1],
      [4017, 19, 2],
    ],
  );
});

test('the open workspace is never the one forgotten, however early it was entered', () => {
  const places = placesIn(signInLine(makeAccount(40, 1400), idOf(1)));
  assert.deepEqual([places[0], places.at(-1), places.length < 40], [1, 40, true]);
});

test('of many short names no more are kept than the server reads back, the open one among them', () => {
  const places = placesIn(signInLine(makeAccount(60, 8, ''), idOf(2)));
  assert.deepEqual([places.length, places[0], places[1]], [50, 2, 12]);
});

test('with no room for any workspace the sign-in is kept with the open one alone', () => {
  assert.deepEqual(placesIn(signInLine(makeAccount(5, 3500), idOf(3))), [3]);
});

test('a session renewed with a longer token takes the room of the workspaces entered first, never of the open one', async () => {
  const copy = await waitingCopy({ on: 'alone', account: makeSignedIn() });
  holding(copy, NET, [makeAccount(5, 1400)], idOf(2));
  copy.identities.renewals.set('refresh-1', makeSession({ access: 'access-2'.padEnd(3500, 'x') }));
  await copy.browser.ask(`${NET}/api/workspaces`);
  assert.deepEqual(copy.browser.set.map(placesIn), [[2]]);
});

test('a switch past the room keeps the person signed in, and what was forgotten is still listed', async () => {
  const dana = makeAccount(30, 1400);
  const identities = new MemoryIdentities();
  const access = 'access-1'.padEnd(1400, 'x');
  identities.live.set(access, makeSignedIn());
  const signIn = new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
  const memberships = dana.entered.map(({ id, name }) => makeMembership({ id, name }));
  const [name, value] = keptCookie({ ...dana, entered: dana.entered.slice(0, 2) });
  const others = { [makeEmail()]: memberships };
  const browser = await browserOn({ signIn }, { [name]: value, vikha_workspace: idOf(1) }, { others });
  for (const { id } of dana.entered) await browser({ method: 'PUT', path: '/api/session', body: { workspace: id } });
  const [status] = await browser({ path: '/api/session' });
  const [, listed] = await browser({ path: '/api/workspaces' });
  const ids = dana.entered.filter(({ id }) => JSON.stringify(listed).includes(`"${id}"`));
  assert.deepEqual([status, ids.length], [200, 30]);
});
